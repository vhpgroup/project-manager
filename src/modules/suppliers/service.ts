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
} from "@/modules/customers/validation";

/**
 * Supplier management — mirrors the customer module (same field shape, same
 * validation schema) with supplier.* permissions.
 */

export type SupplierInput = CustomerInput;
export type SupplierContactInput = CustomerContactInput;

export interface SupplierListParams {
  search?: string;
  includeInactive?: boolean;
  page?: number;
  pageSize?: number;
}

export async function listSuppliers(
  ctx: AuthContext,
  params: SupplierListParams = {},
) {
  assertPermission(ctx, "supplier.read");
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

  const [total, suppliers] = await Promise.all([
    prisma.supplier.count({ where }),
    prisma.supplier.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { _count: { select: { purchaseOrders: true } } },
    }),
  ]);

  return { suppliers, total, page, pageSize };
}

export async function getSupplierById(ctx: AuthContext, supplierId: string) {
  assertPermission(ctx, "supplier.read");
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, organizationId: ctx.organizationId },
    include: {
      contacts: { orderBy: { fullName: "asc" } },
      _count: { select: { purchaseOrders: true } },
    },
  });
  if (!supplier) throw new NotFoundError("Nhà cung cấp", supplierId);
  return supplier;
}

export async function createSupplier(ctx: AuthContext, input: SupplierInput) {
  assertPermission(ctx, "supplier.write");
  const data = customerSchema.parse(input);

  const existing = await prisma.supplier.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: data.code,
      },
    },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError(`Mã nhà cung cấp "${data.code}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.create({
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
      action: "supplier.create",
      entityType: "Supplier",
      entityId: supplier.id,
      after: { code: supplier.code, name: supplier.name },
    });
    return supplier;
  });
}

export async function updateSupplier(
  ctx: AuthContext,
  supplierId: string,
  input: SupplierInput,
) {
  assertPermission(ctx, "supplier.write");
  const data = customerSchema.parse(input);

  const current = await prisma.supplier.findFirst({
    where: { id: supplierId, organizationId: ctx.organizationId },
  });
  if (!current) throw new NotFoundError("Nhà cung cấp", supplierId);

  if (data.code !== current.code) {
    const duplicate = await prisma.supplier.findUnique({
      where: {
        organizationId_code: {
          organizationId: ctx.organizationId,
          code: data.code,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Mã nhà cung cấp "${data.code}" đã tồn tại`);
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
    const updated = await tx.supplier.update({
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
      action: "supplier.update",
      entityType: "Supplier",
      entityId: current.id,
      before: diff.before,
      after: diff.after,
    });
    return updated;
  });
}

export async function setSupplierActive(
  ctx: AuthContext,
  supplierId: string,
  isActive: boolean,
) {
  assertPermission(ctx, "supplier.write");
  const current = await prisma.supplier.findFirst({
    where: { id: supplierId, organizationId: ctx.organizationId },
    select: { id: true, isActive: true },
  });
  if (!current) throw new NotFoundError("Nhà cung cấp", supplierId);

  await prisma.$transaction(async (tx) => {
    await tx.supplier.update({
      where: { id: current.id },
      data: { isActive },
    });
    await writeAuditLog(tx, ctx, {
      action: isActive ? "supplier.activate" : "supplier.deactivate",
      entityType: "Supplier",
      entityId: current.id,
      before: { isActive: current.isActive },
      after: { isActive },
    });
  });
}

export async function addSupplierContact(
  ctx: AuthContext,
  supplierId: string,
  input: SupplierContactInput,
) {
  assertPermission(ctx, "supplier.write");
  const data = customerContactSchema.parse(input);

  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!supplier) throw new NotFoundError("Nhà cung cấp", supplierId);

  return prisma.$transaction(async (tx) => {
    const contact = await tx.supplierContact.create({
      data: {
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
        fullName: data.fullName,
        position: emptyToNull(data.position),
        phone: emptyToNull(data.phone),
        email: emptyToNull(data.email),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "supplier.contact_add",
      entityType: "SupplierContact",
      entityId: contact.id,
      after: { supplierId: supplier.id, fullName: contact.fullName },
    });
    return contact;
  });
}

export async function deleteSupplierContact(
  ctx: AuthContext,
  contactId: string,
) {
  assertPermission(ctx, "supplier.write");
  const contact = await prisma.supplierContact.findFirst({
    where: { id: contactId, organizationId: ctx.organizationId },
  });
  if (!contact) throw new NotFoundError("Người liên hệ", contactId);

  await prisma.$transaction(async (tx) => {
    await tx.supplierContact.delete({ where: { id: contact.id } });
    await writeAuditLog(tx, ctx, {
      action: "supplier.contact_delete",
      entityType: "SupplierContact",
      entityId: contact.id,
      before: { supplierId: contact.supplierId, fullName: contact.fullName },
    });
  });
}
