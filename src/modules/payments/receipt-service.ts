import { prisma } from "@/lib/db";
import { d, sumDecimals, ZERO } from "@/lib/decimal";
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
import { outstandingOfSalesInvoices } from "@/modules/invoicing/sales-service";
import {
  receiptSchema,
  setPaymentAllocationsSchema,
  type ReceiptInput,
  type SetPaymentAllocationsInput,
} from "./validation";

/**
 * Receipts (phiếu thu): one receipt settles one or more CONFIRMED sales
 * invoices via allocations; one invoice may be settled by many receipts.
 * Unallocated remainder is allowed (thu thừa/thu gộp) and shown as such.
 */

export async function listReceipts(
  ctx: AuthContext,
  params: { customerId?: string } = {},
) {
  assertPermission(ctx, "payment.read");
  return prisma.receipt.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(params.customerId ? { customerId: params.customerId } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { id: true, name: true } },
      allocations: {
        include: {
          salesInvoice: { select: { id: true, invoiceNumber: true } },
        },
      },
    },
  });
}

export async function getReceiptById(ctx: AuthContext, receiptId: string) {
  assertPermission(ctx, "payment.read");
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    include: {
      customer: { select: { id: true, name: true } },
      allocations: {
        include: {
          salesInvoice: {
            select: {
              id: true,
              invoiceNumber: true,
              invoiceDate: true,
              totalIncludingTax: true,
              tender: { select: { id: true, code: true } },
            },
          },
        },
      },
    },
  });
  if (!receipt) throw new NotFoundError("Phiếu thu", receiptId);
  return receipt;
}

export async function createReceipt(ctx: AuthContext, input: ReceiptInput) {
  assertPermission(ctx, "payment.write");
  const data = receiptSchema.parse(input);

  const customer = await prisma.customer.findFirst({
    where: { id: data.customerId, organizationId: ctx.organizationId },
    select: { id: true, name: true },
  });
  if (!customer) throw new ValidationError("Khách hàng không hợp lệ");

  const receiptDate = parseDateInput(data.receiptDate);
  if (!receiptDate) throw new ValidationError("Ngày thu không hợp lệ");

  const providedReceiptNumber = data.receiptNumber?.trim() || null;

  if (providedReceiptNumber) {
    const duplicate = await prisma.receipt.findUnique({
      where: {
        organizationId_receiptNumber: {
          organizationId: ctx.organizationId,
          receiptNumber: providedReceiptNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số phiếu thu "${providedReceiptNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const receiptNumber =
      providedReceiptNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "RC", (start, end) =>
        tx.receipt.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const receipt = await tx.receipt.create({
      data: {
        organizationId: ctx.organizationId,
        customerId: customer.id,
        receiptNumber,
        receiptDate,
        amount: data.amount,
        method: data.method,
        reference: emptyToNull(data.reference),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.receipt_create",
      entityType: "Receipt",
      entityId: receipt.id,
      after: { receiptNumber, customer: customer.name, amount: data.amount },
    });
    return receipt;
  });
}

/**
 * Replace all allocations of a DRAFT receipt. Every target invoice must be
 * CONFIRMED, belong to the same customer, and the sum must not exceed the
 * receipt amount. Per-invoice outstanding is re-validated at confirm.
 */
export async function setReceiptAllocations(
  ctx: AuthContext,
  receiptId: string,
  input: SetPaymentAllocationsInput,
) {
  assertPermission(ctx, "payment.write");
  const data = setPaymentAllocationsSchema.parse(input);

  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    select: { id: true, status: true, amount: true, customerId: true },
  });
  if (!receipt) throw new NotFoundError("Phiếu thu", receiptId);
  if (receipt.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu thu đã xác nhận/hủy — không sửa được phân bổ");
  }

  const invoiceIds = data.allocations.map((allocation) => allocation.invoiceId);
  if (new Set(invoiceIds).size !== invoiceIds.length) {
    throw new ValidationError("Một hóa đơn xuất hiện nhiều lần trong phân bổ");
  }

  const invoices = await prisma.salesInvoice.findMany({
    where: { id: { in: invoiceIds }, organizationId: ctx.organizationId },
    select: { id: true, status: true, customerId: true, invoiceNumber: true },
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
    if (invoice.customerId !== receipt.customerId) {
      throw new ValidationError(
        `Hóa đơn ${invoice.invoiceNumber} không thuộc khách hàng của phiếu thu`,
      );
    }
  }

  const total = sumDecimals(data.allocations.map((allocation) => allocation.amount));
  if (total.greaterThan(d(receipt.amount))) {
    throw new ValidationError(
      `Tổng phân bổ (${total.toString()}) vượt số tiền phiếu thu (${receipt.amount.toString()})`,
    );
  }

  return prisma.$transaction(async (tx) => {
    await tx.receiptAllocation.deleteMany({ where: { receiptId: receipt.id } });
    for (const allocation of data.allocations) {
      await tx.receiptAllocation.create({
        data: {
          organizationId: ctx.organizationId,
          receiptId: receipt.id,
          salesInvoiceId: allocation.invoiceId,
          amount: allocation.amount,
        },
      });
    }
    await writeAuditLog(tx, ctx, {
      action: "payment.receipt_allocate",
      entityType: "Receipt",
      entityId: receipt.id,
      after: {
        allocations: data.allocations.map((allocation) => ({
          invoiceId: allocation.invoiceId,
          amount: allocation.amount,
        })),
      },
    });
  });
}

export async function confirmReceipt(ctx: AuthContext, receiptId: string) {
  assertPermission(ctx, "payment.confirm");

  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    include: {
      allocations: {
        include: {
          salesInvoice: { select: { id: true, invoiceNumber: true } },
        },
      },
    },
  });
  if (!receipt) throw new NotFoundError("Phiếu thu", receiptId);
  if (receipt.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ phiếu thu ở trạng thái nháp mới xác nhận được");
  }

  // Per-invoice guard: allocation must not exceed the CURRENT outstanding.
  // Outstanding of every referenced invoice is loaded in one batch
  // (was one query per allocation — N+1).
  const outstandingByInvoice = await outstandingOfSalesInvoices(
    ctx.organizationId,
    receipt.allocations.map((allocation) => allocation.salesInvoiceId),
  );
  for (const allocation of receipt.allocations) {
    const outstanding = outstandingByInvoice.get(allocation.salesInvoiceId);
    if (outstanding === undefined) {
      throw new NotFoundError("Hóa đơn", allocation.salesInvoiceId);
    }
    if (d(allocation.amount).greaterThan(outstanding)) {
      throw new ValidationError(
        `Phân bổ ${allocation.amount.toString()} vượt số còn phải thu (${outstanding.toString()}) của hóa đơn ${allocation.salesInvoice.invoiceNumber}`,
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.receipt.update({
      where: { id: receipt.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.receipt_confirm",
      entityType: "Receipt",
      entityId: receipt.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        amount: receipt.amount,
        allocated: receipt.allocations.map((allocation) => ({
          invoice: allocation.salesInvoice.invoiceNumber,
          amount: allocation.amount,
        })),
      },
    });
    return confirmed;
  });
}

export async function cancelReceipt(
  ctx: AuthContext,
  receiptId: string,
  reason: string,
) {
  assertPermission(ctx, "payment.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!receipt) throw new NotFoundError("Phiếu thu", receiptId);
  if (receipt.status === "CANCELLED") {
    throw new InvalidStateError("Phiếu thu đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.receipt.update({
      where: { id: receipt.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "payment.receipt_cancel",
      entityType: "Receipt",
      entityId: receipt.id,
      before: { status: receipt.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

/** Unallocated part of a receipt (thu chưa phân bổ). */
export function unallocatedOf(receipt: {
  amount: unknown;
  allocations: { amount: unknown }[];
}) {
  return d(receipt.amount as never).minus(
    receipt.allocations.reduce(
      (acc, allocation) => acc.plus(d(allocation.amount as never)),
      ZERO,
    ),
  );
}
