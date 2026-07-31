import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, roundMoney, ZERO } from "@/lib/decimal";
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
import { getEffectiveItemValues } from "@/modules/contracts/effective";
import {
  salesInvoiceItemSchema,
  salesInvoiceSchema,
  type SalesInvoiceInput,
  type SalesInvoiceItemInput,
} from "./validation";

/**
 * Sales invoices (hóa đơn đầu ra). Lines default to the effective contract
 * price of the referenced tender item. Totals snapshot at confirm as the sum
 * of rounded lines. Outstanding amounts are always derived from CONFIRMED
 * receipt/advance allocations — never stored.
 */

export async function listSalesInvoices(
  ctx: AuthContext,
  params: { tenderId?: string; customerId?: string; status?: string } = {},
) {
  assertPermission(ctx, "invoice.read");
  const statusValues = ["DRAFT", "CONFIRMED", "CANCELLED"] as const;
  const status = statusValues.find((value) => value === params.status);
  return prisma.salesInvoice.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(params.tenderId ? { tenderId: params.tenderId } : {}),
      ...(params.customerId ? { customerId: params.customerId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { id: true, name: true } },
      tender: { select: { id: true, code: true } },
      _count: { select: { items: true } },
    },
  });
}

export async function getSalesInvoiceById(ctx: AuthContext, invoiceId: string) {
  assertPermission(ctx, "invoice.read");
  const invoice = await prisma.salesInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    include: {
      customer: { select: { id: true, name: true } },
      tender: { select: { id: true, code: true, name: true } },
      items: {
        include: {
          tenderItem: { select: { id: true, itemCode: true, itemName: true } },
        },
      },
      receiptAllocations: {
        include: {
          receipt: {
            select: {
              id: true,
              receiptNumber: true,
              receiptDate: true,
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
      retentions: true,
    },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn", invoiceId);
  return invoice;
}

/** Paid amount from CONFIRMED receipts + CONFIRMED advances. */
export function paidAmountOf(invoice: {
  receiptAllocations: { amount: unknown; receipt: { status: string } }[];
  advanceAllocations: { amount: unknown; advance: { status: string } }[];
}): Decimal {
  let paid = ZERO;
  for (const allocation of invoice.receiptAllocations) {
    if (allocation.receipt.status === "CONFIRMED") {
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
 * Outstanding (incl. VAT) of many sales invoices in ONE query.
 * Returns a map keyed by invoice id; ids not found (or cross-org) are simply
 * absent — callers decide whether that is an error.
 */
export async function outstandingOfSalesInvoices(
  organizationId: string,
  salesInvoiceIds: string[],
): Promise<Map<string, Decimal>> {
  const ids = [...new Set(salesInvoiceIds)];
  if (ids.length === 0) return new Map();

  const invoices = await prisma.salesInvoice.findMany({
    where: { id: { in: ids }, organizationId },
    include: {
      receiptAllocations: {
        include: { receipt: { select: { status: true } } },
      },
      advanceAllocations: {
        include: { advance: { select: { status: true } } },
      },
    },
  });
  return new Map(
    invoices.map((invoice) => [
      invoice.id,
      d(invoice.totalIncludingTax).minus(paidAmountOf(invoice)),
    ]),
  );
}

/** Outstanding (incl. VAT) of one CONFIRMED sales invoice. */
export async function outstandingOfSalesInvoice(
  organizationId: string,
  salesInvoiceId: string,
): Promise<Decimal> {
  const outstanding = await outstandingOfSalesInvoices(organizationId, [
    salesInvoiceId,
  ]);
  const value = outstanding.get(salesInvoiceId);
  if (value === undefined) throw new NotFoundError("Hóa đơn", salesInvoiceId);
  return value;
}

export async function createSalesInvoice(
  ctx: AuthContext,
  tenderId: string,
  input: SalesInvoiceInput,
) {
  assertPermission(ctx, "invoice.write");
  const data = salesInvoiceSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true, customerId: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const invoiceDate = parseDateInput(data.invoiceDate);
  if (!invoiceDate) throw new ValidationError("Ngày hóa đơn không hợp lệ");

  const providedInvoiceNumber = data.invoiceNumber?.trim() || null;

  if (providedInvoiceNumber) {
    const duplicate = await prisma.salesInvoice.findUnique({
      where: {
        organizationId_invoiceNumber: {
          organizationId: ctx.organizationId,
          invoiceNumber: providedInvoiceNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số hóa đơn "${providedInvoiceNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const invoiceNumber =
      providedInvoiceNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "SI", (start, end) =>
        tx.salesInvoice.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const invoice = await tx.salesInvoice.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        customerId: tender.customerId,
        invoiceNumber,
        invoiceSeries: emptyToNull(data.invoiceSeries),
        invoiceDate,
        dueDate: parseDateInput(data.dueDate),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "invoice.sales_create",
      entityType: "SalesInvoice",
      entityId: invoice.id,
      after: { tenderCode: tender.code, invoiceNumber },
    });
    return invoice;
  });
}

export async function addSalesInvoiceItem(
  ctx: AuthContext,
  invoiceId: string,
  input: SalesInvoiceItemInput,
) {
  assertPermission(ctx, "invoice.write");
  const data = salesInvoiceItemSchema.parse(input);

  const invoice = await prisma.salesInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    select: { id: true, status: true, tenderId: true },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn", invoiceId);
  if (invoice.status !== "DRAFT") {
    throw new InvalidStateError("Hóa đơn đã xác nhận/hủy không thể sửa");
  }

  const tenderItemId = data.tenderItemId?.trim() || null;
  let description = data.description?.trim() || "";
  let unit = data.unit?.trim() || null;
  let unitPrice = data.unitPriceExcludingTax;
  let taxRate = data.taxRate;

  if (tenderItemId) {
    const tenderItem = await prisma.tenderItem.findFirst({
      where: {
        id: tenderItemId,
        tenderId: invoice.tenderId,
        organizationId: ctx.organizationId,
      },
      select: { id: true, itemCode: true, itemName: true, unit: true },
    });
    if (!tenderItem) throw new ValidationError("Hàng hóa không thuộc gói thầu này");

    const effectiveMap = await getEffectiveItemValues(ctx, invoice.tenderId);
    const effective = effectiveMap.get(tenderItem.id);
    if (!description) description = `${tenderItem.itemCode} — ${tenderItem.itemName}`;
    if (!unit) unit = tenderItem.unit;
    if (unitPrice === null && effective) unitPrice = effective.unitPriceExcludingTax;
    if (taxRate === null && effective) taxRate = effective.taxRate;
  }

  if (!description) {
    throw new ValidationError("Vui lòng nhập nội dung dòng hóa đơn");
  }
  if (unitPrice === null) {
    throw new ValidationError("Vui lòng nhập đơn giá chưa VAT");
  }
  const rate = taxRate ?? ZERO;
  const taxAmount = roundMoney(
    roundMoney(d(data.quantity).times(unitPrice)).times(rate).dividedBy(100),
  );

  return prisma.$transaction(async (tx) => {
    const item = await tx.salesInvoiceItem.create({
      data: {
        organizationId: ctx.organizationId,
        salesInvoiceId: invoice.id,
        tenderItemId,
        description,
        unit,
        quantity: data.quantity,
        unitPriceExcludingTax: unitPrice,
        taxRate: rate,
        taxAmount,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "invoice.sales_item_add",
      entityType: "SalesInvoiceItem",
      entityId: item.id,
      after: {
        invoiceId: invoice.id,
        description,
        quantity: data.quantity,
        unitPriceExcludingTax: unitPrice,
      },
    });
    return item;
  });
}

export async function deleteSalesInvoiceItem(
  ctx: AuthContext,
  invoiceItemId: string,
) {
  assertPermission(ctx, "invoice.write");
  const item = await prisma.salesInvoiceItem.findFirst({
    where: { id: invoiceItemId, organizationId: ctx.organizationId },
    include: { salesInvoice: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng hóa đơn", invoiceItemId);
  if (item.salesInvoice.status !== "DRAFT") {
    throw new InvalidStateError("Hóa đơn đã xác nhận/hủy không thể sửa");
  }

  await prisma.$transaction(async (tx) => {
    await tx.salesInvoiceItem.delete({ where: { id: item.id } });
    await writeAuditLog(tx, ctx, {
      action: "invoice.sales_item_delete",
      entityType: "SalesInvoiceItem",
      entityId: item.id,
      before: { invoiceId: item.salesInvoice.id, description: item.description },
    });
  });
}

export async function confirmSalesInvoice(ctx: AuthContext, invoiceId: string) {
  assertPermission(ctx, "invoice.confirm");

  const invoice = await prisma.salesInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    include: { items: true },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn", invoiceId);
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
    const confirmed = await tx.salesInvoice.update({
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
      action: "invoice.sales_confirm",
      entityType: "SalesInvoice",
      entityId: invoice.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        totalExcludingTax: totalExcl,
        totalIncludingTax: totalExcl.plus(totalTax),
      },
    });
    return confirmed;
  });
}

export async function cancelSalesInvoice(
  ctx: AuthContext,
  invoiceId: string,
  reason: string,
) {
  assertPermission(ctx, "invoice.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const invoice = await prisma.salesInvoice.findFirst({
    where: { id: invoiceId, organizationId: ctx.organizationId },
    include: {
      receiptAllocations: {
        include: { receipt: { select: { status: true, receiptNumber: true } } },
      },
      advanceAllocations: {
        include: { advance: { select: { status: true, advanceNumber: true } } },
      },
    },
  });
  if (!invoice) throw new NotFoundError("Hóa đơn", invoiceId);
  if (invoice.status === "CANCELLED") {
    throw new InvalidStateError("Hóa đơn đã ở trạng thái hủy");
  }

  const liveAllocations = [
    ...invoice.receiptAllocations
      .filter((allocation) => allocation.receipt.status === "CONFIRMED")
      .map((allocation) => allocation.receipt.receiptNumber),
    ...invoice.advanceAllocations
      .filter((allocation) => allocation.advance.status === "CONFIRMED")
      .map((allocation) => allocation.advance.advanceNumber),
  ];
  if (liveAllocations.length > 0) {
    throw new InvalidStateError(
      `Hóa đơn đã có thanh toán/tạm ứng phân bổ (${liveAllocations.join(", ")}). ` +
        "Hủy hoặc gỡ các phân bổ trước.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.salesInvoice.update({
      where: { id: invoice.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "invoice.sales_cancel",
      entityType: "SalesInvoice",
      entityId: invoice.id,
      before: { status: invoice.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}
