import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, roundMoney, ZERO } from "@/lib/decimal";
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
  supplierInvoiceItemSchema,
  supplierInvoiceSchema,
  type SupplierInvoiceInput,
  type SupplierInvoiceItemInput,
} from "./validation";

/**
 * Supplier invoices (hóa đơn đầu vào). The supplier issues the number
 * (required, unique per supplier). Lines may reference tender items — this
 * becomes the actual-cost source in Phase 5.
 */

export async function listSupplierInvoices(
  ctx: AuthContext,
  params: { supplierId?: string; status?: string } = {},
) {
  assertPermission(ctx, "invoice.read");
  const statusValues = ["DRAFT", "CONFIRMED", "CANCELLED"] as const;
  const status = statusValues.find((value) => value === params.status);
  return prisma.supplierInvoice.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(params.supplierId ? { supplierId: params.supplierId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      supplier: { select: { id: true, name: true } },
      _count: { select: { items: true } },
    },
  });
}

export async function getSupplierInvoiceById(
  ctx: AuthContext,
  invoiceId: string,
) {
  assertPermission(ctx, "invoice.read");
  const invoice = await prisma.supplierInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    include: {
      supplier: { select: { id: true, name: true } },
      items: {
        include: {
          tenderItem: {
            select: {
              id: true,
              itemCode: true,
              itemName: true,
              tender: { select: { id: true, code: true } },
            },
          },
        },
      },
      paymentAllocations: {
        include: {
          supplierPayment: {
            select: {
              id: true,
              paymentNumber: true,
              paymentDate: true,
              status: true,
            },
          },
        },
      },
      advanceAllocations: {
        include: {
          advance: {
            select: {
              id: true,
              advanceNumber: true,
              advanceDate: true,
              status: true,
            },
          },
        },
      },
    },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn nhà cung cấp", invoiceId);
  return invoice;
}

export function paidAmountOfSupplierInvoice(invoice: {
  paymentAllocations: { amount: unknown; supplierPayment: { status: string } }[];
  advanceAllocations: { amount: unknown; advance: { status: string } }[];
}): Decimal {
  let paid = ZERO;
  for (const allocation of invoice.paymentAllocations) {
    if (allocation.supplierPayment.status === "CONFIRMED") {
      paid = paid.plus(d(allocation.amount as never));
    }
  }
  for (const allocation of invoice.advanceAllocations) {
    if (allocation.advance.status === "CONFIRMED") {
      paid = paid.plus(d(allocation.amount as never));
    }
  }
  return paid;
}

/**
 * Outstanding (incl. VAT) of many supplier invoices in ONE query.
 * Returns a map keyed by invoice id; ids not found (or cross-org) are simply
 * absent — callers decide whether that is an error.
 */
export async function outstandingOfSupplierInvoices(
  organizationId: string,
  supplierInvoiceIds: string[],
): Promise<Map<string, Decimal>> {
  const ids = [...new Set(supplierInvoiceIds)];
  if (ids.length === 0) return new Map();

  const invoices = await prisma.supplierInvoice.findMany({
    where: { id: { in: ids }, organizationId },
    include: {
      paymentAllocations: {
        include: { supplierPayment: { select: { status: true } } },
      },
      advanceAllocations: {
        include: { advance: { select: { status: true } } },
      },
    },
  });
  return new Map(
    invoices.map((invoice) => [
      invoice.id,
      d(invoice.totalIncludingTax).minus(paidAmountOfSupplierInvoice(invoice)),
    ]),
  );
}

export async function outstandingOfSupplierInvoice(
  organizationId: string,
  supplierInvoiceId: string,
): Promise<Decimal> {
  const outstanding = await outstandingOfSupplierInvoices(organizationId, [
    supplierInvoiceId,
  ]);
  const value = outstanding.get(supplierInvoiceId);
  if (value === undefined) {
    throw new NotFoundError("Hóa đơn nhà cung cấp", supplierInvoiceId);
  }
  return value;
}

export async function createSupplierInvoice(
  ctx: AuthContext,
  input: SupplierInvoiceInput,
) {
  assertPermission(ctx, "invoice.write");
  const data = supplierInvoiceSchema.parse(input);

  const supplier = await prisma.supplier.findFirst({
    where: { id: data.supplierId, organizationId: ctx.organizationId },
    select: { id: true, name: true },
  });
  if (!supplier) throw new ValidationError("Nhà cung cấp không hợp lệ");

  const purchaseOrderId = data.purchaseOrderId?.trim() || null;
  if (purchaseOrderId) {
    const order = await prisma.purchaseOrder.findFirst({
      where: {
        id: purchaseOrderId,
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
      },
      select: { id: true },
    });
    if (!order) {
      throw new ValidationError(
        "Đơn mua không hợp lệ hoặc không thuộc nhà cung cấp này",
      );
    }
  }

  const invoiceDate = parseDateInput(data.invoiceDate);
  if (!invoiceDate) throw new ValidationError("Ngày hóa đơn không hợp lệ");

  const duplicate = await prisma.supplierInvoice.findUnique({
    where: {
      organizationId_supplierId_invoiceNumber: {
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
        invoiceNumber: data.invoiceNumber,
      },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError(
      `Hóa đơn "${data.invoiceNumber}" của nhà cung cấp này đã được ghi nhận`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.supplierInvoice.create({
      data: {
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
        purchaseOrderId,
        invoiceNumber: data.invoiceNumber,
        invoiceSeries: emptyToNull(data.invoiceSeries),
        invoiceDate,
        dueDate: parseDateInput(data.dueDate),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "invoice.supplier_create",
      entityType: "SupplierInvoice",
      entityId: invoice.id,
      after: { supplier: supplier.name, invoiceNumber: data.invoiceNumber },
    });
    return invoice;
  });
}

export async function addSupplierInvoiceItem(
  ctx: AuthContext,
  invoiceId: string,
  input: SupplierInvoiceItemInput,
) {
  assertPermission(ctx, "invoice.write");
  const data = supplierInvoiceItemSchema.parse(input);

  const invoice = await prisma.supplierInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn nhà cung cấp", invoiceId);
  if (invoice.status !== "DRAFT") {
    throw new InvalidStateError("Hóa đơn đã xác nhận/hủy không thể sửa");
  }

  const tenderItemId = data.tenderItemId?.trim() || null;
  if (tenderItemId) {
    const tenderItem = await prisma.tenderItem.findFirst({
      where: { id: tenderItemId, organizationId: ctx.organizationId },
      select: { id: true },
    });
    if (!tenderItem) throw new ValidationError("Hàng hóa không hợp lệ");
  }

  const taxAmount = roundMoney(
    roundMoney(d(data.quantity).times(data.unitPriceExcludingTax))
      .times(data.taxRate)
      .dividedBy(100),
  );

  return prisma.$transaction(async (tx) => {
    const item = await tx.supplierInvoiceItem.create({
      data: {
        organizationId: ctx.organizationId,
        supplierInvoiceId: invoice.id,
        tenderItemId,
        description: data.description,
        unit: data.unit?.trim() || null,
        quantity: data.quantity,
        unitPriceExcludingTax: data.unitPriceExcludingTax,
        taxRate: data.taxRate,
        taxAmount,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "invoice.supplier_item_add",
      entityType: "SupplierInvoiceItem",
      entityId: item.id,
      after: {
        invoiceId: invoice.id,
        description: data.description,
        quantity: data.quantity,
      },
    });
    return item;
  });
}

export async function deleteSupplierInvoiceItem(
  ctx: AuthContext,
  invoiceItemId: string,
) {
  assertPermission(ctx, "invoice.write");
  const item = await prisma.supplierInvoiceItem.findFirst({
    where: { id: invoiceItemId, organizationId: ctx.organizationId },
    include: { supplierInvoice: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng hóa đơn", invoiceItemId);
  if (item.supplierInvoice.status !== "DRAFT") {
    throw new InvalidStateError("Hóa đơn đã xác nhận/hủy không thể sửa");
  }

  await prisma.$transaction(async (tx) => {
    await tx.supplierInvoiceItem.delete({ where: { id: item.id } });
    await writeAuditLog(tx, ctx, {
      action: "invoice.supplier_item_delete",
      entityType: "SupplierInvoiceItem",
      entityId: item.id,
      before: {
        invoiceId: item.supplierInvoice.id,
        description: item.description,
      },
    });
  });
}

export async function confirmSupplierInvoice(
  ctx: AuthContext,
  invoiceId: string,
) {
  assertPermission(ctx, "invoice.confirm");

  const invoice = await prisma.supplierInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    include: { items: true },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn nhà cung cấp", invoiceId);
  if (invoice.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ hóa đơn ở trạng thái nháp mới xác nhận được");
  }
  if (invoice.items.length === 0) {
    throw new ValidationError("Hóa đơn chưa có dòng nào");
  }

  let totalExcl = ZERO;
  let totalTax = ZERO;
  for (const item of invoice.items) {
    totalExcl = totalExcl.plus(
      roundMoney(d(item.quantity).times(d(item.unitPriceExcludingTax))),
    );
    totalTax = totalTax.plus(d(item.taxAmount));
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.supplierInvoice.update({
      where: { id: invoice.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
        totalExcludingTax: totalExcl,
        totalTaxAmount: totalTax,
        totalIncludingTax: totalExcl.plus(totalTax),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "invoice.supplier_confirm",
      entityType: "SupplierInvoice",
      entityId: invoice.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        totalIncludingTax: totalExcl.plus(totalTax),
      },
    });
    return confirmed;
  });
}

export async function cancelSupplierInvoice(
  ctx: AuthContext,
  invoiceId: string,
  reason: string,
) {
  assertPermission(ctx, "invoice.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const invoice = await prisma.supplierInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    include: {
      paymentAllocations: {
        include: {
          supplierPayment: { select: { status: true, paymentNumber: true } },
        },
      },
      advanceAllocations: {
        include: { advance: { select: { status: true, advanceNumber: true } } },
      },
    },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn nhà cung cấp", invoiceId);
  if (invoice.status === "CANCELLED") {
    throw new InvalidStateError("Hóa đơn đã ở trạng thái hủy");
  }

  const liveAllocations = [
    ...invoice.paymentAllocations
      .filter((allocation) => allocation.supplierPayment.status === "CONFIRMED")
      .map((allocation) => allocation.supplierPayment.paymentNumber),
    ...invoice.advanceAllocations
      .filter((allocation) => allocation.advance.status === "CONFIRMED")
      .map((allocation) => allocation.advance.advanceNumber),
  ];
  if (liveAllocations.length > 0) {
    throw new InvalidStateError(
      `Hóa đơn đã có thanh toán/tạm ứng phân bổ (${liveAllocations.join(", ")}). Hủy hoặc gỡ trước.`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.supplierInvoice.update({
      where: { id: invoice.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "invoice.supplier_cancel",
      entityType: "SupplierInvoice",
      entityId: invoice.id,
      before: { status: invoice.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}
