import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, ZERO } from "@/lib/decimal";
import type { MovementType } from "@/generated/prisma";

/**
 * Quantity aggregates over CONFIRMED item movements — the single derivation
 * point used by reconciliation, receipts and returns. Never trust stored
 * totals; always sum the movement log.
 */

export interface ItemQuantitySummary {
  received: Decimal; // SUPPLIER_RECEIPT
  returnedToSupplier: Decimal; // SUPPLIER_RETURN
  delivered: Decimal; // CUSTOMER_DELIVERY (Phase 3)
  customerReturned: Decimal; // CUSTOMER_RETURN (Phase 3)
  recalled: Decimal; // RECALL (Phase 3)
  positiveAdjustment: Decimal;
  negativeAdjustment: Decimal;
}

export function emptySummary(): ItemQuantitySummary {
  return {
    received: ZERO,
    returnedToSupplier: ZERO,
    delivered: ZERO,
    customerReturned: ZERO,
    recalled: ZERO,
    positiveAdjustment: ZERO,
    negativeAdjustment: ZERO,
  };
}

/** Net quantity received from suppliers (receipts − returns). */
export function netReceived(summary: ItemQuantitySummary): Decimal {
  return summary.received.minus(summary.returnedToSupplier);
}

/** Net quantity delivered to the customer (deliveries − returns − recalls). */
export function netDelivered(summary: ItemQuantitySummary): Decimal {
  return summary.delivered
    .minus(summary.customerReturned)
    .minus(summary.recalled);
}

/** Quantity currently held for the tender (available to deliver). */
export function onHand(summary: ItemQuantitySummary): Decimal {
  return netReceived(summary)
    .minus(netDelivered(summary))
    .plus(summary.positiveAdjustment)
    .minus(summary.negativeAdjustment);
}

const TYPE_FIELD: Record<MovementType, keyof ItemQuantitySummary> = {
  SUPPLIER_RECEIPT: "received",
  SUPPLIER_RETURN: "returnedToSupplier",
  CUSTOMER_DELIVERY: "delivered",
  CUSTOMER_RETURN: "customerReturned",
  RECALL: "recalled",
  POSITIVE_ADJUSTMENT: "positiveAdjustment",
  NEGATIVE_ADJUSTMENT: "negativeAdjustment",
};

/** Movement summaries for every item of a tender (CONFIRMED only). */
export async function quantitySummaryByTenderItem(
  organizationId: string,
  tenderId: string,
): Promise<Map<string, ItemQuantitySummary>> {
  const grouped = await prisma.itemMovement.groupBy({
    by: ["tenderItemId", "movementType"],
    where: { organizationId, tenderId, status: "CONFIRMED" },
    _sum: { quantity: true },
  });

  const result = new Map<string, ItemQuantitySummary>();
  for (const row of grouped) {
    const summary = result.get(row.tenderItemId) ?? emptySummary();
    const field = TYPE_FIELD[row.movementType];
    summary[field] = summary[field].plus(d(row._sum.quantity ?? 0));
    result.set(row.tenderItemId, summary);
  }
  return result;
}

/** Movement summary for a single tender item (CONFIRMED only). */
export async function quantitySummaryForItem(
  organizationId: string,
  tenderItemId: string,
): Promise<ItemQuantitySummary> {
  const grouped = await prisma.itemMovement.groupBy({
    by: ["movementType"],
    where: { organizationId, tenderItemId, status: "CONFIRMED" },
    _sum: { quantity: true },
  });
  const summary = emptySummary();
  for (const row of grouped) {
    const field = TYPE_FIELD[row.movementType];
    summary[field] = summary[field].plus(d(row._sum.quantity ?? 0));
  }
  return summary;
}

/** Received quantity per (purchaseOrderItem, tenderItem) pair — CONFIRMED receipts. */
export async function receivedByAllocationPair(
  organizationId: string,
  purchaseOrderId: string,
): Promise<Map<string, Decimal>> {
  const items = await prisma.goodsReceiptItem.findMany({
    where: {
      organizationId,
      goodsReceipt: { purchaseOrderId, status: "CONFIRMED" },
    },
    select: {
      purchaseOrderItemId: true,
      tenderItemId: true,
      quantity: true,
    },
  });
  const result = new Map<string, Decimal>();
  for (const item of items) {
    const key = `${item.purchaseOrderItemId}:${item.tenderItemId}`;
    result.set(key, (result.get(key) ?? ZERO).plus(d(item.quantity)));
  }
  return result;
}

/** Movement rows behind one aggregate number (drill-down). */
export async function listMovementsForItem(
  organizationId: string,
  tenderItemId: string,
  movementTypes?: MovementType[],
) {
  return prisma.itemMovement.findMany({
    where: {
      organizationId,
      tenderItemId,
      status: "CONFIRMED",
      ...(movementTypes ? { movementType: { in: movementTypes } } : {}),
    },
    orderBy: { transactionDate: "desc" },
  });
}
