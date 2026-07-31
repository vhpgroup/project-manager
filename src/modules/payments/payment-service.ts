import { prisma } from "@/lib/db";
import { d, sumDecimals } from "@/lib/decimal";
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
import { outstandingOfSupplierInvoices } from "@/modules/invoicing/supplier-service";
import {
  setPaymentAllocationsSchema,
  supplierPaymentSchema,
  type SetPaymentAllocationsInput,
  type SupplierPaymentInput,
} from "./validation";

/**
 * Supplier payments (phiếu chi): one payment settles many supplier invoices;
 * one supplier invoice may be settled by many payments.
 */

export async function listSupplierPayments(
  ctx: AuthContext,
  params: { supplierId?: string } = {},
) {
  assertPermission(ctx, "payment.read");
  return prisma.supplierPayment.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(params.supplierId ? { supplierId: params.supplierId } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      supplier: { select: { id: true, name: true } },
      allocations: {
        include: {
          supplierInvoice: { select: { id: true, invoiceNumber: true } },
        },
      },
    },
  });
}

export async function getSupplierPaymentById(
  ctx: AuthContext,
  paymentId: string,
) {
  assertPermission(ctx, "payment.read");
  const payment = await prisma.supplierPayment.findFirst({
    where: { id: paymentId, organizationId: ctx.organizationId },
    include: {
      supplier: { select: { id: true, name: true } },
      allocations: {
        include: {
          supplierInvoice: {
            select: {
              id: true,
              invoiceNumber: true,
              invoiceDate: true,
              totalIncludingTax: true,
            },
          },
        },
      },
    },
  });
  if (!payment) throw new NotFoundError("Phiếu chi", paymentId);
  return payment;
}

export async function createSupplierPayment(
  ctx: AuthContext,
  input: SupplierPaymentInput,
) {
  assertPermission(ctx, "payment.write");
  const data = supplierPaymentSchema.parse(input);

  const supplier = await prisma.supplier.findFirst({
    where: { id: data.supplierId, organizationId: ctx.organizationId },
    select: { id: true, name: true },
  });
  if (!supplier) throw new ValidationError("Nhà cung cấp không hợp lệ");

  const paymentDate = parseDateInput(data.paymentDate);
  if (!paymentDate) throw new ValidationError("Ngày chi không hợp lệ");

  const providedPaymentNumber = data.paymentNumber?.trim() || null;

  if (providedPaymentNumber) {
    const duplicate = await prisma.supplierPayment.findUnique({
      where: {
        organizationId_paymentNumber: {
          organizationId: ctx.organizationId,
          paymentNumber: providedPaymentNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số phiếu chi "${providedPaymentNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const paymentNumber =
      providedPaymentNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "PM", (start, end) =>
        tx.supplierPayment.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const payment = await tx.supplierPayment.create({
      data: {
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
        paymentNumber,
        paymentDate,
        amount: data.amount,
        method: data.method,
        reference: emptyToNull(data.reference),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.supplier_payment_create",
      entityType: "SupplierPayment",
      entityId: payment.id,
      after: { paymentNumber, supplier: supplier.name, amount: data.amount },
    });
    return payment;
  });
}

export async function setPaymentAllocations(
  ctx: AuthContext,
  paymentId: string,
  input: SetPaymentAllocationsInput,
) {
  assertPermission(ctx, "payment.write");
  const data = setPaymentAllocationsSchema.parse(input);

  const payment = await prisma.supplierPayment.findFirst({
    where: { id: paymentId, organizationId: ctx.organizationId },
    select: { id: true, status: true, amount: true, supplierId: true },
  });
  if (!payment) throw new NotFoundError("Phiếu chi", paymentId);
  if (payment.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu chi đã xác nhận/hủy — không sửa được phân bổ");
  }

  const invoiceIds = data.allocations.map((allocation) => allocation.invoiceId);
  if (new Set(invoiceIds).size !== invoiceIds.length) {
    throw new ValidationError("Một hóa đơn xuất hiện nhiều lần trong phân bổ");
  }

  const invoices = await prisma.supplierInvoice.findMany({
    where: { id: { in: invoiceIds }, organizationId: ctx.organizationId },
    select: { id: true, status: true, supplierId: true, invoiceNumber: true },
  });
  if (invoices.length !== invoiceIds.length) {
    throw new ValidationError("Hóa đơn phân bổ không hợp lệ");
  }
  for (const invoice of invoices) {
    if (invoice.status !== "CONFIRMED") {
      throw new ValidationError(
        `Hóa đơn ${invoice.invoiceNumber} chưa xác nhận — chỉ phân bổ vào hóa đơn đã xác nhận`,
      );
    }
    if (invoice.supplierId !== payment.supplierId) {
      throw new ValidationError(
        `Hóa đơn ${invoice.invoiceNumber} không thuộc nhà cung cấp của phiếu chi`,
      );
    }
  }

  const total = sumDecimals(data.allocations.map((allocation) => allocation.amount));
  if (total.greaterThan(d(payment.amount))) {
    throw new ValidationError(
      `Tổng phân bổ (${total.toString()}) vượt số tiền phiếu chi (${payment.amount.toString()})`,
    );
  }

  return prisma.$transaction(async (tx) => {
    await tx.supplierPaymentAllocation.deleteMany({
      where: { supplierPaymentId: payment.id },
    });
    for (const allocation of data.allocations) {
      await tx.supplierPaymentAllocation.create({
        data: {
          organizationId: ctx.organizationId,
          supplierPaymentId: payment.id,
          supplierInvoiceId: allocation.invoiceId,
          amount: allocation.amount,
        },
      });
    }
    await writeAuditLog(tx, ctx, {
      action: "payment.supplier_payment_allocate",
      entityType: "SupplierPayment",
      entityId: payment.id,
      after: {
        allocations: data.allocations.map((allocation) => ({
          invoiceId: allocation.invoiceId,
          amount: allocation.amount,
        })),
      },
    });
  });
}

export async function confirmSupplierPayment(
  ctx: AuthContext,
  paymentId: string,
) {
  assertPermission(ctx, "payment.confirm");

  const payment = await prisma.supplierPayment.findFirst({
    where: { id: paymentId, organizationId: ctx.organizationId },
    include: {
      allocations: {
        include: {
          supplierInvoice: { select: { id: true, invoiceNumber: true } },
        },
      },
    },
  });
  if (!payment) throw new NotFoundError("Phiếu chi", paymentId);
  if (payment.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ phiếu chi ở trạng thái nháp mới xác nhận được");
  }

  // Per-invoice guard: allocation must not exceed the CURRENT outstanding.
  // Outstanding of every referenced invoice is loaded in one batch
  // (was one query per allocation — N+1).
  const outstandingByInvoice = await outstandingOfSupplierInvoices(
    ctx.organizationId,
    payment.allocations.map((allocation) => allocation.supplierInvoiceId),
  );
  for (const allocation of payment.allocations) {
    const outstanding = outstandingByInvoice.get(allocation.supplierInvoiceId);
    if (outstanding === undefined) {
      throw new NotFoundError(
        "Hóa đơn nhà cung cấp",
        allocation.supplierInvoiceId,
      );
    }
    if (d(allocation.amount).greaterThan(outstanding)) {
      throw new ValidationError(
        `Phân bổ ${allocation.amount.toString()} vượt số còn phải trả (${outstanding.toString()}) của hóa đơn ${allocation.supplierInvoice.invoiceNumber}`,
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.supplierPayment.update({
      where: { id: payment.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.supplier_payment_confirm",
      entityType: "SupplierPayment",
      entityId: payment.id,
      before: { status: "DRAFT" },
      after: { status: "CONFIRMED", amount: payment.amount },
    });
    return confirmed;
  });
}

export async function cancelSupplierPayment(
  ctx: AuthContext,
  paymentId: string,
  reason: string,
) {
  assertPermission(ctx, "payment.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const payment = await prisma.supplierPayment.findFirst({
    where: { id: paymentId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!payment) throw new NotFoundError("Phiếu chi", paymentId);
  if (payment.status === "CANCELLED") {
    throw new InvalidStateError("Phiếu chi đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.supplierPayment.update({
      where: { id: payment.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.supplier_payment_cancel",
      entityType: "SupplierPayment",
      entityId: payment.id,
      before: { status: payment.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}
