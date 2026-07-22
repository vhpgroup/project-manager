import { prisma } from "@/lib/db";
import {
  ConflictError,
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { emptyToNull } from "@/modules/customers/validation";
import { parseDateInput } from "@/modules/tenders/validation";
import {
  guaranteeSchema,
  retentionSchema,
  type GuaranteeInput,
  type RetentionInput,
} from "./validation";

// ============================================================
// Retentions (khoản giữ lại — thường 5% chờ hết bảo hành)
// ============================================================

export async function listRetentions(ctx: AuthContext, tenderId?: string) {
  assertPermission(ctx, "payment.read");
  return prisma.retention.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(tenderId ? { tenderId } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      tender: { select: { id: true, code: true } },
      salesInvoice: { select: { id: true, invoiceNumber: true } },
    },
  });
}

export async function createRetention(
  ctx: AuthContext,
  tenderId: string,
  input: RetentionInput,
) {
  assertPermission(ctx, "payment.write");
  const data = retentionSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const salesInvoiceId = data.salesInvoiceId?.trim() || null;
  if (salesInvoiceId) {
    const invoice = await prisma.salesInvoice.findFirst({
      where: {
        id: salesInvoiceId,
        tenderId: tender.id,
        organizationId: ctx.organizationId,
      },
      select: { id: true },
    });
    if (!invoice) throw new ValidationError("Hóa đơn không thuộc gói thầu này");
  }

  return prisma.$transaction(async (tx) => {
    const retention = await tx.retention.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        salesInvoiceId,
        description: emptyToNull(data.description),
        amount: data.amount,
        expectedReleaseDate: parseDateInput(data.expectedReleaseDate),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.retention_create",
      entityType: "Retention",
      entityId: retention.id,
      after: {
        tenderCode: tender.code,
        amount: data.amount,
        salesInvoiceId,
      },
    });
    return retention;
  });
}

export async function releaseRetention(ctx: AuthContext, retentionId: string) {
  assertPermission(ctx, "payment.confirm");
  const retention = await prisma.retention.findFirst({
    where: { id: retentionId, organizationId: ctx.organizationId },
  });
  if (!retention) throw new NotFoundError("Khoản giữ lại", retentionId);
  if (retention.status !== "HELD") {
    throw new InvalidStateError("Chỉ khoản đang giữ mới giải tỏa được");
  }

  return prisma.$transaction(async (tx) => {
    const released = await tx.retention.update({
      where: { id: retention.id },
      data: { status: "RELEASED", releasedAt: new Date() },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.retention_release",
      entityType: "Retention",
      entityId: retention.id,
      before: { status: "HELD" },
      after: { status: "RELEASED", amount: retention.amount },
    });
    return released;
  });
}

export async function cancelRetention(
  ctx: AuthContext,
  retentionId: string,
  reason: string,
) {
  assertPermission(ctx, "payment.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const retention = await prisma.retention.findFirst({
    where: { id: retentionId, organizationId: ctx.organizationId },
  });
  if (!retention) throw new NotFoundError("Khoản giữ lại", retentionId);
  if (retention.status === "CANCELLED") {
    throw new InvalidStateError("Khoản giữ lại đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.retention.update({
      where: { id: retention.id },
      data: { status: "CANCELLED" },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.retention_cancel",
      entityType: "Retention",
      entityId: retention.id,
      before: { status: retention.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

// ============================================================
// Guarantees (bảo lãnh ngân hàng)
// ============================================================

export async function listGuarantees(ctx: AuthContext, tenderId?: string) {
  assertPermission(ctx, "payment.read");
  return prisma.guarantee.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(tenderId ? { tenderId } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: { tender: { select: { id: true, code: true } } },
  });
}

export async function createGuarantee(
  ctx: AuthContext,
  tenderId: string,
  input: GuaranteeInput,
) {
  assertPermission(ctx, "payment.write");
  const data = guaranteeSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const duplicate = await prisma.guarantee.findUnique({
    where: {
      organizationId_guaranteeNumber: {
        organizationId: ctx.organizationId,
        guaranteeNumber: data.guaranteeNumber,
      },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError(`Số bảo lãnh "${data.guaranteeNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const guarantee = await tx.guarantee.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        guaranteeType: data.guaranteeType,
        guaranteeNumber: data.guaranteeNumber,
        issuer: emptyToNull(data.issuer),
        amount: data.amount,
        issueDate: parseDateInput(data.issueDate),
        expiryDate: parseDateInput(data.expiryDate),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.guarantee_create",
      entityType: "Guarantee",
      entityId: guarantee.id,
      after: {
        tenderCode: tender.code,
        guaranteeNumber: data.guaranteeNumber,
        guaranteeType: data.guaranteeType,
        amount: data.amount,
      },
    });
    return guarantee;
  });
}

export async function setGuaranteeStatus(
  ctx: AuthContext,
  guaranteeId: string,
  status: "ACTIVE" | "RELEASED" | "CANCELLED",
) {
  assertPermission(ctx, "payment.confirm");
  const guarantee = await prisma.guarantee.findFirst({
    where: { id: guaranteeId, organizationId: ctx.organizationId },
  });
  if (!guarantee) throw new NotFoundError("Bảo lãnh", guaranteeId);
  if (guarantee.status === status) return guarantee;

  return prisma.$transaction(async (tx) => {
    const updated = await tx.guarantee.update({
      where: { id: guarantee.id },
      data: { status },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.guarantee_status",
      entityType: "Guarantee",
      entityId: guarantee.id,
      before: { status: guarantee.status },
      after: { status },
    });
    return updated;
  });
}
