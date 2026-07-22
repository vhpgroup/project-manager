import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, roundMoney, ZERO } from "@/lib/decimal";

/**
 * Per-tender-item invoicing aggregates for the reconciliation table.
 *
 * - invoicedExcludingTax: Σ line values of CONFIRMED sales invoices.
 * - collectedIncludingTax: receipts/advances are allocated per INVOICE, so the
 *   per-line share is prorated by each line's including-tax value.
 */

export interface InvoicedAggregate {
  invoicedExcludingTax: Decimal;
  collectedIncludingTax: Decimal;
}

export type ItemInvoiceStatus =
  | "NOT_INVOICED"
  | "PARTIALLY_INVOICED"
  | "FULLY_INVOICED";

export const INVOICE_STATUS_LABELS: Record<ItemInvoiceStatus, string> = {
  NOT_INVOICED: "Chưa xuất HĐ",
  PARTIALLY_INVOICED: "Xuất HĐ một phần",
  FULLY_INVOICED: "Đã xuất HĐ đủ",
};

export function invoiceStatusOf(
  revenueExcludingTax: Decimal,
  invoicedExcludingTax: Decimal,
): ItemInvoiceStatus {
  if (
    invoicedExcludingTax.greaterThanOrEqualTo(revenueExcludingTax) &&
    revenueExcludingTax.greaterThan(0)
  ) {
    return "FULLY_INVOICED";
  }
  if (invoicedExcludingTax.greaterThan(0)) return "PARTIALLY_INVOICED";
  return "NOT_INVOICED";
}

export async function invoicedByTenderItem(
  organizationId: string,
  tenderId: string,
): Promise<Map<string, InvoicedAggregate>> {
  const invoices = await prisma.salesInvoice.findMany({
    where: { organizationId, tenderId, status: "CONFIRMED" },
    include: {
      items: {
        select: {
          tenderItemId: true,
          quantity: true,
          unitPriceExcludingTax: true,
          taxAmount: true,
        },
      },
      receiptAllocations: {
        include: { receipt: { select: { status: true } } },
      },
      advanceAllocations: {
        include: { advance: { select: { status: true } } },
      },
    },
  });

  const result = new Map<string, InvoicedAggregate>();
  const bump = (
    tenderItemId: string,
    invoiced: Decimal,
    collected: Decimal,
  ) => {
    const current = result.get(tenderItemId) ?? {
      invoicedExcludingTax: ZERO,
      collectedIncludingTax: ZERO,
    };
    result.set(tenderItemId, {
      invoicedExcludingTax: current.invoicedExcludingTax.plus(invoiced),
      collectedIncludingTax: current.collectedIncludingTax.plus(collected),
    });
  };

  for (const invoice of invoices) {
    // paid = confirmed receipts + confirmed advances on this invoice
    let paid = ZERO;
    for (const allocation of invoice.receiptAllocations) {
      if (allocation.receipt.status === "CONFIRMED") {
        paid = paid.plus(d(allocation.amount));
      }
    }
    for (const allocation of invoice.advanceAllocations) {
      if (allocation.advance.status === "CONFIRMED") {
        paid = paid.plus(d(allocation.amount));
      }
    }

    // per-line including-tax values for prorating
    const lineValues = invoice.items.map((item) => {
      const excl = roundMoney(d(item.quantity).times(d(item.unitPriceExcludingTax)));
      return { item, excl, incl: excl.plus(d(item.taxAmount)) };
    });
    const totalIncl = lineValues.reduce((acc, row) => acc.plus(row.incl), ZERO);

    for (const row of lineValues) {
      if (!row.item.tenderItemId) continue;
      const collectedShare =
        paid.greaterThan(0) && totalIncl.greaterThan(0)
          ? roundMoney(paid.times(row.incl).dividedBy(totalIncl))
          : ZERO;
      bump(row.item.tenderItemId, row.excl, collectedShare);
    }
  }

  return result;
}

/** Tender-level invoicing totals (for the tender invoicing tab). */
export async function tenderInvoicingTotals(
  organizationId: string,
  tenderId: string,
): Promise<{
  invoicedIncludingTax: Decimal;
  collectedIncludingTax: Decimal;
  outstandingIncludingTax: Decimal;
}> {
  const invoices = await prisma.salesInvoice.findMany({
    where: { organizationId, tenderId, status: "CONFIRMED" },
    include: {
      receiptAllocations: { include: { receipt: { select: { status: true } } } },
      advanceAllocations: { include: { advance: { select: { status: true } } } },
    },
  });

  let invoiced = ZERO;
  let collected = ZERO;
  for (const invoice of invoices) {
    invoiced = invoiced.plus(d(invoice.totalIncludingTax));
    for (const allocation of invoice.receiptAllocations) {
      if (allocation.receipt.status === "CONFIRMED") {
        collected = collected.plus(d(allocation.amount));
      }
    }
    for (const allocation of invoice.advanceAllocations) {
      if (allocation.advance.status === "CONFIRMED") {
        collected = collected.plus(d(allocation.amount));
      }
    }
  }

  return {
    invoicedIncludingTax: invoiced,
    collectedIncludingTax: collected,
    outstandingIncludingTax: invoiced.minus(collected),
  };
}
