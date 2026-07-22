import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { buildAuditDiff, writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import {
  customerContactSchema,
  customerSchema,
  emptyToNull,
  type CustomerContactInput,
  type CustomerInput,
} from "./validation";

export interface CustomerListParams {
  search?: string;
  includeInactive?: boolean;
  page?: number;
  pageSize?: number;
}

export async function listCustomers(
  ctx: AuthContext,
  params: CustomerListParams = {},
) {
  assertPermission(ctx, "customer.read");
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));

  const where = {
    organizationId: ctx.organizationId,
    ...(params.includeInactive ? {} : { isActive: true }),
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: "insensitive" as const } },
            { code: { contains: params.search, mode: "insensitive" as const } },
            {
              taxCode: {
                contains: params.search,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {}),
  };

  const [total, customers] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { _count: { select: { tenders: true } } },
    }),
  ]);

  return { customers, total, page, pageSize };
}

export async function getCustomerById(ctx: AuthContext, customerId: string) {
  assertPermission(ctx, "customer.read");
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, organizationId: ctx.organizationId },
    include: {
      contacts: { orderBy: { fullName: "asc" } },
      _count: { select: { tenders: true } },
    },
  });
  if (!customer) throw new NotFoundError("Khách hàng", customerId);
  return customer;
}

export async function createCustomer(ctx: AuthContext, input: CustomerInput) {
  assertPermission(ctx, "customer.write");
  const data = customerSchema.parse(input);

  const existing = await prisma.customer.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: data.code,
      },
    },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError(`Mã khách hàng "${data.code}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        organizationId: ctx.organizationId,
        code: data.code,
        name: data.name,
        taxCode: emptyToNull(data.taxCode),
        address: emptyToNull(data.address),
        phone: emptyToNull(data.phone),
        email: emptyToNull(data.email),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "customer.create",
      entityType: "Customer",
      entityId: customer.id,
      after: { code: customer.code, name: customer.name },
    });
    return customer;
  });
}

export async function updateCustomer(
  ctx: AuthContext,
  customerId: string,
  input: CustomerInput,
) {
  assertPermission(ctx, "customer.write");
  const data = customerSchema.parse(input);

  const current = await prisma.customer.findFirst({
    where: { id: customerId, organizationId: ctx.organizationId },
  });
  if (!current) throw new NotFoundError("Khách hàng", customerId);

  if (data.code !== current.code) {
    const duplicate = await prisma.customer.findUnique({
      where: {
        organizationId_code: {
          organizationId: ctx.organizationId,
          code: data.code,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Mã khách hàng "${data.code}" đã tồn tại`);
    }
  }

  const next = {
    code: data.code,
    name: data.name,
    taxCode: emptyToNull(data.taxCode),
    address: emptyToNull(data.address),
    phone: emptyToNull(data.phone),
    email: emptyToNull(data.email),
    notes: emptyToNull(data.notes),
  };

  return prisma.$transaction(async (tx) => {
    const updated = await tx.customer.update({
      where: { id: current.id },
      data: next,
    });
    const diff = buildAuditDiff(
      {
        code: current.code,
        name: current.name,
        taxCode: current.taxCode,
        address: current.address,
        phone: current.phone,
        email: current.email,
        notes: current.notes,
      },
      next,
    );
    await writeAuditLog(tx, ctx, {
      action: "customer.update",
      entityType: "Customer",
      entityId: current.id,
      before: diff.before,
      after: diff.after,
    });
    return updated;
  });
}

export async function setCustomerActive(
  ctx: AuthContext,
  customerId: string,
  isActive: boolean,
) {
  assertPermission(ctx, "customer.write");
  const current = await prisma.customer.findFirst({
    where: { id: customerId, organizationId: ctx.organizationId },
    select: { id: true, isActive: true },
  });
  if (!current) throw new NotFoundError("Khách hàng", customerId);

  await prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: current.id },
      data: { isActive },
    });
    await writeAuditLog(tx, ctx, {
      action: isActive ? "customer.activate" : "customer.deactivate",
      entityType: "Customer",
      entityId: current.id,
      before: { isActive: current.isActive },
      after: { isActive },
    });
  });
}

export async function addCustomerContact(
  ctx: AuthContext,
  customerId: string,
  input: CustomerContactInput,
) {
  assertPermission(ctx, "customer.write");
  const data = customerContactSchema.parse(input);

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!customer) throw new NotFoundError("Khách hàng", customerId);

  return prisma.$transaction(async (tx) => {
    const contact = await tx.customerContact.create({
      data: {
        organizationId: ctx.organizationId,
        customerId: customer.id,
        fullName: data.fullName,
        position: emptyToNull(data.position),
        phone: emptyToNull(data.phone),
        email: emptyToNull(data.email),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "customer.contact_add",
      entityType: "CustomerContact",
      entityId: contact.id,
      after: { customerId: customer.id, fullName: contact.fullName },
    });
    return contact;
  });
}

export async function deleteCustomerContact(
  ctx: AuthContext,
  contactId: string,
) {
  assertPermission(ctx, "customer.write");
  const contact = await prisma.customerContact.findFirst({
    where: { id: contactId, organizationId: ctx.organizationId },
  });
  if (!contact) throw new NotFoundError("Người liên hệ", contactId);

  await prisma.$transaction(async (tx) => {
    await tx.customerContact.delete({ where: { id: contact.id } });
    await writeAuditLog(tx, ctx, {
      action: "customer.contact_delete",
      entityType: "CustomerContact",
      entityId: contact.id,
      before: { customerId: contact.customerId, fullName: contact.fullName },
    });
  });
}
