import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, ZERO } from "@/lib/decimal";
import {
  ConflictError,
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { nextDocumentNumber } from "@/lib/document-number";
import { writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { emptyToNull } from "@/modules/customers/validation";
import { parseDateInput } from "@/modules/tenders/validation";
import { outstandingOfSalesInvoice } from "@/modules/invoicing/sales-service";
import { outstandingOfSupplierInvoice } from "@/modules/invoicing/supplier-service";
import {
  advanceSchema,
  applyAdvanceSchema,
  type AdvanceInput,
  type ApplyAdvanceInput,
} from "./validation";

/**
 * Advances (tạm ứng): cash moved BEFORE invoices exist — never required to
 * attach to one. Confirmed advances count as cash flow immediately; they may
 * later be applied to invoices, reducing the invoice outstanding.
 */

export async function listAdvances(
  ctx: AuthContext,
  params: { direction?: "CUSTOMER_ADVANCE" | "SUPPLIER_ADVANCE" } = {},
) {
  assertPermission(ctx, "payment.read");
  return prisma.advance.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(params.direction ? { direction: params.direction } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { id: true, name: true } },
      supplier: { select: { id: true, name: true } },
      tender: { select: { id: true, code: true } },
      allocations: {
        include: {
          salesInvoice: { select: { id: true, invoiceNumber: true } },
          supplierInvoice: { select: { id: true, invoiceNumber: true } },
        },
      },
    },
  });
}

export async function getAdvanceById(ctx: AuthContext, advanceId: string) {
  assertPermission(ctx, "payment.read");
  const advance = await prisma.advance.findFirst({
    where: { id: advanceId, organizationId: ctx.organizationId },
    include: {
      customer: { select: { id: true, name: true } },
      supplier: { select: { id: true, name: true } },
      tender: { select: { id: true, code: true } },
      allocations: {
        include: {
          salesInvoice: { select: { id: true, invoiceNumber: true } },
          supplierInvoice: { select: { id: true, invoiceNumber: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!advance) throw new NotFoundError("Tạm ứng", advanceId);
  return advance;
}

export function appliedAmountOf(advance: {
  allocations: { amount: unknown }[];
}): Decimal {
  return advance.allocations.reduce(
    (acc, allocation) => acc.plus(d(allocation.amount as never)),
    ZERO,
  );
}

export async function createAdvance(ctx: AuthContext, input: AdvanceInput) {
  assertPermission(ctx, "payment.write");
  const data = advanceSchema.parse(input);

  const customerId = data.customerId?.trim() || null;
  const supplierId = data.supplierId?.trim() || null;
  const tenderId = data.tenderId?.trim() || null;

  if (data.direction === "CUSTOMER_ADVANCE") {
    if (!customerId) throw new ValidationError("Tạm ứng từ khách hàng phải chọn khách hàng");
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, organizationId: ctx.organizationId },
      select: { id: true },
    });
    if (!customer) throw new ValidationError("Khách hàng không hợp lệ");
  } else {
    if (!supplierId) throw new ValidationError("Tạm ứng cho nhà cung cấp phải chọn nhà cung cấp");
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, organizationId: ctx.organizationId },
      select: { id: true },
    });
    if (!supplier) throw new ValidationError("Nhà cung cấp không hợp lệ");
  }
  if (tenderId) {
    const tender = await prisma.tender.findFirst({
      where: { id: tenderId, organizationId: ctx.organizationId },
      select: { id: true },
    });
    if (!tender) throw new ValidationError("Gói thầu không hợp lệ");
  }

  const advanceDate = parseDateInput(data.advanceDate);
  if (!advanceDate) throw new ValidationError("Ngày không hợp lệ");

  const providedAdvanceNumber = data.advanceNumber?.trim() || null;

  if (providedAdvanceNumber) {
    const duplicate = await prisma.advance.findUnique({
      where: {
        organizationId_advanceNumber: {
          organizationId: ctx.organizationId,
          advanceNumber: providedAdvanceNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số tạm ứng "${providedAdvanceNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const advanceNumber =
      providedAdvanceNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "AD", (start, end) =>
        tx.advance.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const advance = await tx.advance.create({
      data: {
        organizationId: ctx.organizationId,
        direction: data.direction,
        customerId: data.direction === "CUSTOMER_ADVANCE" ? customerId : null,
        supplierId: data.direction === "SUPPLIER_ADVANCE" ? supplierId : null,
        tenderId,
        advanceNumber,
        advanceDate,
        amount: data.amount,
        method: data.method,
        reference: emptyToNull(data.reference),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.advance_create",
      entityType: "Advance",
      entityId: advance.id,
      after: {
        advanceNumber,
        direction: data.direction,
        amount: data.amount,
      },
    });
    return advance;
  });
}

export async function confirmAdvance(ctx: AuthContext, advanceId: string) {
  assertPermission(ctx, "payment.confirm");

  const advance = await prisma.advance.findFirst({
    where: { id: advanceId, organizationId: ctx.organizationId },
    select: { id: true, status: true, amount: true },
  });
  if (!advance) throw new NotFoundError("Tạm ứng", advanceId);
  if (advance.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ tạm ứng ở trạng thái nháp mới xác nhận được");
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.advance.update({
      where: { id: advance.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.advance_confirm",
      entityType: "Advance",
      entityId: advance.id,
      before: { status: "DRAFT" },
      after: { status: "CONFIRMED", amount: advance.amount },
    });
    return confirmed;
  });
}

export async function cancelAdvance(
  ctx: AuthContext,
  advanceId: string,
  reason: string,
) {
  assertPermission(ctx, "payment.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const advance = await prisma.advance.findFirst({
    where: { id: advanceId, organizationId: ctx.organizationId },
    include: { _count: { select: { allocations: true } } },
  });
  if (!advance) throw new NotFoundError("Tạm ứng", advanceId);
  if (advance.status === "CANCELLED") {
    throw new InvalidStateError("Tạm ứng đã ở trạng thái hủy");
  }
  if (advance._count.allocations > 0) {
    throw new InvalidStateError(
      "Tạm ứng đã áp vào hóa đơn — gỡ các phân bổ trước khi hủy",
    );
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.advance.update({
      where: { id: advance.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.advance_cancel",
      entityType: "Advance",
      entityId: advance.id,
      before: { status: advance.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

/**
 * Apply a CONFIRMED advance to a CONFIRMED invoice of the matching partner.
 * Amount ≤ unapplied advance AND ≤ invoice outstanding.
 */
export async function applyAdvance(
  ctx: AuthContext,
  advanceId: string,
  input: ApplyAdvanceInput,
) {
  assertPermission(ctx, "payment.write");
  const data = applyAdvanceSchema.parse(input);

  const advance = await prisma.advance.findFirst({
    where: { id: advanceId, organizationId: ctx.organizationId },
    include: { allocations: true },
  });
  if (!advance) throw new NotFoundError("Tạm ứng", advanceId);
  if (advance.status !== "CONFIRMED") {
    throw new InvalidStateError("Chỉ áp dụng được tạm ứng đã xác nhận");
  }

  const salesInvoiceId = data.salesInvoiceId?.trim() || null;
  const supplierInvoiceId = data.supplierInvoiceId?.trim() || null;
  if (!salesInvoiceId && !supplierInvoiceId) {
    throw new ValidationError("Vui lòng chọn hóa đơn để áp tạm ứng");
  }

  const unapplied = d(advance.amount).minus(appliedAmountOf(advance));
  if (data.amount.greaterThan(unapplied)) {
    throw new ValidationError(
      `Số tiền áp (${data.amount.toString()}) vượt phần tạm ứng còn lại (${unapplied.toString()})`,
    );
  }

  if (advance.direction === "CUSTOMER_ADVANCE") {
    if (!salesInvoiceId) {
      throw new ValidationError("Tạm ứng của khách hàng chỉ áp vào hóa đơn đầu ra");
    }
    const invoice = await prisma.salesInvoice.findFirst({
      where: { id: salesInvoiceId, organizationId: ctx.organizationId },
      select: { id: true, status: true, customerId: true, invoiceNumber: true },
    });
    if (!invoice) throw new NotFoundError("Hóa đơn", salesInvoiceId);
    if (invoice.status !== "CONFIRMED") {
      throw new ValidationError("Chỉ áp tạm ứng vào hóa đơn đã xác nhận");
    }
    if (advance.customerId && invoice.customerId !== advance.customerId) {
      throw new ValidationError("Hóa đơn không thuộc khách hàng của tạm ứng");
    }
    const outstanding = await outstandingOfSalesInvoice(
      ctx.organizationId,
      invoice.id,
    );
    if (data.amount.greaterThan(outstanding)) {
      throw new ValidationError(
        `Số tiền áp vượt số còn phải thu (${outstanding.toString()}) của hóa đơn ${invoice.invoiceNumber}`,
      );
    }
  } else {
    if (!supplierInvoiceId) {
      throw new ValidationError(
        "Tạm ứng cho nhà cung cấp chỉ áp vào hóa đơn đầu vào",
      );
    }
    const invoice = await prisma.supplierInvoice.findFirst({
      where: { id: supplierInvoiceId, organizationId: ctx.organizationId },
      select: { id: true, status: true, supplierId: true, invoiceNumber: true },
    });
    if (!invoice) throw new NotFoundError("Hóa đơn nhà cung cấp", supplierInvoiceId);
    if (invoice.status !== "CONFIRMED") {
      throw new ValidationError("Chỉ áp tạm ứng vào hóa đơn đã xác nhận");
    }
    if (advance.supplierId && invoice.supplierId !== advance.supplierId) {
      throw new ValidationError("Hóa đơn không thuộc nhà cung cấp của tạm ứng");
    }
    const outstanding = await outstandingOfSupplierInvoice(
      ctx.organizationId,
      invoice.id,
    );
    if (data.amount.greaterThan(outstanding)) {
      throw new ValidationError(
        `Số tiền áp vượt số còn phải trả (${outstanding.toString()}) của hóa đơn ${invoice.invoiceNumber}`,
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const allocation = await tx.advanceAllocation.create({
      data: {
        organizationId: ctx.organizationId,
        advanceId: advance.id,
        salesInvoiceId:
          advance.direction === "CUSTOMER_ADVANCE" ? salesInvoiceId : null,
        supplierInvoiceId:
          advance.direction === "SUPPLIER_ADVANCE" ? supplierInvoiceId : null,
        amount: data.amount,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.advance_apply",
      entityType: "AdvanceAllocation",
      entityId: allocation.id,
      after: {
        advanceId: advance.id,
        salesInvoiceId,
        supplierInvoiceId,
        amount: data.amount,
      },
    });
    return allocation;
  });
}

/** Remove one advance application (undo, audited). */
export async function removeAdvanceApplication(
  ctx: AuthContext,
  allocationId: string,
) {
  assertPermission(ctx, "payment.write");
  const allocation = await prisma.advanceAllocation.findFirst({
    where: { id: allocationId, organizationId: ctx.organizationId },
  });
  if (!allocation) throw new NotFoundError("Phân bổ tạm ứng", allocationId);

  await prisma.$transaction(async (tx) => {
    await tx.advanceAllocation.delete({ where: { id: allocation.id } });
    await writeAuditLog(tx, ctx, {
      action: "payment.advance_unapply",
      entityType: "AdvanceAllocation",
      entityId: allocation.id,
      before: {
        advanceId: allocation.advanceId,
        salesInvoiceId: allocation.salesInvoiceId,
        supplierInvoiceId: allocation.supplierInvoiceId,
        amount: allocation.amount,
      },
    });
  });
}
