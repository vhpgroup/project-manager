import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, ZERO } from "@/lib/decimal";
import { NotFoundError } from "@/lib/errors";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission, hasPermission } from "@/modules/permissions/service";
import { getEffectiveItemValues } from "@/modules/contracts/effective";
import { orderedByTenderItem } from "@/modules/purchasing/order-service";
import {
  netDelivered,
  netReceived,
  quantitySummaryByTenderItem,
} from "@/modules/inventory/stock";
import { acceptedByTenderItem } from "@/modules/acceptances/service";
import {
  invoicedByTenderItem,
  invoiceStatusOf,
  type ItemInvoiceStatus,
} from "@/modules/invoicing/aggregates";
import { computeItemMoney } from "./money";

export type { ItemInvoiceStatus };
export { INVOICE_STATUS_LABELS } from "@/modules/invoicing/aggregates";

/**
 * Item reconciliation table — the per-line control panel of a tender.
 *
 * DERIVATION RULE (5.2): every aggregate is computed from CONFIRMED source
 * transactions:
 *   - orderedQuantity / committedCost ← PurchaseItemAllocation on CONFIRMED POs (Phase 2 ✓)
 *   - receivedQuantity (net)          ← SUPPLIER_RECEIPT − SUPPLIER_RETURN movements (Phase 2 ✓)
 *   - plannedCost                     ← CONFIRMED PurchasePlan items (Phase 2 ✓)
 *   - netDeliveredQuantity            ← Phase 3: CUSTOMER_DELIVERY − CUSTOMER_RETURN − RECALL
 *   - acceptedQuantity                ← Phase 3: AcceptanceItem (CONFIRMED) ± adjustments
 *   - invoicedAmount / collectedAmount← Phase 4: SalesInvoiceItem / ReceiptAllocation
 *   - actualCost                      ← Phase 4+: SupplierInvoice
 */

export type ItemPurchasingStatus =
  | "NOT_ORDERED"
  | "PARTIALLY_ORDERED"
  | "FULLY_ORDERED"
  | "PARTIALLY_RECEIVED"
  | "FULLY_RECEIVED";

export function purchasingStatusOf(
  effectiveQuantity: Decimal,
  orderedQuantity: Decimal,
  receivedNet: Decimal,
): ItemPurchasingStatus {
  if (
    receivedNet.greaterThanOrEqualTo(effectiveQuantity) &&
    effectiveQuantity.greaterThan(0)
  ) {
    return "FULLY_RECEIVED";
  }
  if (receivedNet.greaterThan(0)) return "PARTIALLY_RECEIVED";
  if (
    orderedQuantity.greaterThanOrEqualTo(effectiveQuantity) &&
    effectiveQuantity.greaterThan(0)
  ) {
    return "FULLY_ORDERED";
  }
  if (orderedQuantity.greaterThan(0)) return "PARTIALLY_ORDERED";
  return "NOT_ORDERED";
}

export const PURCHASING_STATUS_LABELS: Record<ItemPurchasingStatus, string> = {
  NOT_ORDERED: "Chưa đặt mua",
  PARTIALLY_ORDERED: "Đặt mua một phần",
  FULLY_ORDERED: "Đã đặt mua đủ",
  PARTIALLY_RECEIVED: "Nhận một phần",
  FULLY_RECEIVED: "Đã nhận đủ",
};

export type ItemDeliveryStatus =
  | "NOT_DELIVERED"
  | "PARTIALLY_DELIVERED"
  | "FULLY_DELIVERED";

export function deliveryStatusOf(
  effectiveQuantity: Decimal,
  netDeliveredQuantity: Decimal,
): ItemDeliveryStatus {
  if (
    netDeliveredQuantity.greaterThanOrEqualTo(effectiveQuantity) &&
    effectiveQuantity.greaterThan(0)
  ) {
    return "FULLY_DELIVERED";
  }
  if (netDeliveredQuantity.greaterThan(0)) return "PARTIALLY_DELIVERED";
  return "NOT_DELIVERED";
}

export const DELIVERY_STATUS_LABELS: Record<ItemDeliveryStatus, string> = {
  NOT_DELIVERED: "Chưa giao",
  PARTIALLY_DELIVERED: "Giao một phần",
  FULLY_DELIVERED: "Đã giao đủ",
};

export type ItemAcceptanceStatus =
  | "NOT_ACCEPTED"
  | "PARTIALLY_ACCEPTED"
  | "FULLY_ACCEPTED";

export function acceptanceStatusOf(
  effectiveQuantity: Decimal,
  acceptedQuantity: Decimal,
): ItemAcceptanceStatus {
  if (
    acceptedQuantity.greaterThanOrEqualTo(effectiveQuantity) &&
    effectiveQuantity.greaterThan(0)
  ) {
    return "FULLY_ACCEPTED";
  }
  if (acceptedQuantity.greaterThan(0)) return "PARTIALLY_ACCEPTED";
  return "NOT_ACCEPTED";
}

export const ACCEPTANCE_STATUS_LABELS: Record<ItemAcceptanceStatus, string> = {
  NOT_ACCEPTED: "Chưa nghiệm thu",
  PARTIALLY_ACCEPTED: "Nghiệm thu một phần",
  FULLY_ACCEPTED: "Đã nghiệm thu đủ",
};

export interface ReconciliationRow {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  lotCode: string | null;
  contractModel: string | null;
  effectiveModel: string | null;
  serialTrackingRequired: boolean;
  deliveryDeadline: Date | null;

  // contract axis
  contractQuantity: Decimal;
  effectiveQuantity: Decimal;
  amended: boolean;

  // transaction-derived quantities (CONFIRMED sources)
  orderedQuantity: Decimal;
  receivedQuantity: Decimal; // net received (receipts − supplier returns)
  supplierReturnedQuantity: Decimal;
  netDeliveredQuantity: Decimal;
  acceptedQuantity: Decimal;
  onHandQuantity: Decimal;

  // remaining-to columns (vs effective quantity)
  remainingToOrder: Decimal;
  remainingToReceive: Decimal;
  remainingToDeliver: Decimal;
  remainingToAccept: Decimal;

  purchasingStatus: ItemPurchasingStatus;
  deliveryStatus: ItemDeliveryStatus;
  acceptanceStatus: ItemAcceptanceStatus;
  invoiceStatus: ItemInvoiceStatus;

  // accepted value (revenue recognized by acceptance) — money-gated
  acceptedValueExcludingTax: Decimal | null;
  // invoiced / collected (Phase 4) — money-gated
  invoicedExcludingTax: Decimal | null;
  collectedIncludingTax: Decimal | null;

  // revenue (requires tender.read — operational contract data)
  unitPriceExcludingTax: Decimal | null;
  taxRate: Decimal | null;
  revenueExcludingTax: Decimal | null;
  taxAmount: Decimal | null;
  revenueIncludingTax: Decimal | null;

  // cost data (requires purchasing.read or finance.read)
  plannedCost: Decimal | null;
  committedCost: Decimal | null;
  committedUnitCost: Decimal | null;
  directCostAllocated: Decimal | null;

  warnings: string[];
}

export interface ReconciliationTotals {
  totalRevenueExcludingTax: Decimal | null;
  totalTaxAmount: Decimal | null;
  totalRevenueIncludingTax: Decimal | null;
  totalPlannedCost: Decimal | null;
  totalCommittedCost: Decimal | null;
  itemCount: number;
}

export interface ReconciliationResult {
  rows: ReconciliationRow[];
  totals: ReconciliationTotals;
  includesMoney: boolean;
  includesCost: boolean;
}

export async function getReconciliationTable(
  ctx: AuthContext,
  tenderId: string,
): Promise<ReconciliationResult> {
  assertPermission(ctx, "tender.read");

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const includesMoney = hasPermission(ctx, "tender.read");
  const includesCost =
    hasPermission(ctx, "purchasing.read") || hasPermission(ctx, "finance.read");

  const [
    items,
    effectiveMap,
    movementMap,
    orderedMap,
    plannedMap,
    acceptedMap,
    invoicedMap,
  ] = await Promise.all([
    prisma.tenderItem.findMany({
      where: { tenderId: tender.id },
      orderBy: [{ sortOrder: "asc" }, { itemCode: "asc" }],
      include: { lot: { select: { code: true } } },
    }),
    getEffectiveItemValues(ctx, tenderId),
    quantitySummaryByTenderItem(ctx.organizationId, tender.id),
    orderedByTenderItem(ctx.organizationId, tender.id),
    includesCost
      ? plannedCostMap(ctx.organizationId, tender.id)
      : Promise.resolve(new Map<string, Decimal>()),
    acceptedByTenderItem(ctx.organizationId, tender.id),
    invoicedByTenderItem(ctx.organizationId, tender.id),
  ]);

  const directCostMap = includesCost
    ? await (
        await import("@/modules/costs/service")
      ).directCostByTenderItem(ctx.organizationId, tender.id)
    : new Map<string, Decimal>();

  let totalRevenueExcludingTax = ZERO;
  let totalTaxAmount = ZERO;
  let totalPlannedCost = ZERO;
  let totalCommittedCost = ZERO;

  const rows: ReconciliationRow[] = items.map((item) => {
    const effective = effectiveMap.get(item.id);
    const effectiveQuantity = effective?.quantity ?? d(item.contractQuantity);
    const effectiveUnitPrice =
      effective?.unitPriceExcludingTax ?? d(item.unitPriceExcludingTax);
    const effectiveTaxRate = effective?.taxRate ?? d(item.taxRate);

    const summary = movementMap.get(item.id);
    const received = summary ? netReceived(summary) : ZERO;
    const supplierReturned = summary?.returnedToSupplier ?? ZERO;
    const delivered = summary ? netDelivered(summary) : ZERO;
    const onHand = received
      .minus(delivered)
      .plus(summary?.positiveAdjustment ?? ZERO)
      .minus(summary?.negativeAdjustment ?? ZERO);

    const ordered = orderedMap.get(item.id)?.orderedQuantity ?? ZERO;
    const committedCost = orderedMap.get(item.id)?.committedCost ?? ZERO;
    const plannedCost = plannedMap.get(item.id) ?? ZERO;
    const accepted = acceptedMap.get(item.id);
    const acceptedQuantity = accepted?.quantity ?? ZERO;

    const money = computeItemMoney({
      quantity: effectiveQuantity,
      unitPriceExcludingTax: effectiveUnitPrice,
      taxRate: effectiveTaxRate,
    });

    const warnings: string[] = [];
    if (delivered.greaterThan(effectiveQuantity)) {
      warnings.push("Giao vượt số lượng hợp đồng");
    }
    if (acceptedQuantity.greaterThan(effectiveQuantity)) {
      warnings.push("Nghiệm thu vượt số lượng hợp đồng");
    }
    if (delivered.greaterThan(acceptedQuantity)) {
      warnings.push("Đã giao nhưng chưa nghiệm thu đủ");
    }
    if (ordered.greaterThan(effectiveQuantity)) {
      warnings.push("Đặt mua vượt số lượng hợp đồng");
    }
    if (
      includesCost &&
      plannedCost.greaterThan(0) &&
      committedCost.greaterThan(plannedCost)
    ) {
      warnings.push("Giá vốn cam kết vượt kế hoạch");
    }

    if (includesMoney) {
      totalRevenueExcludingTax = totalRevenueExcludingTax.plus(
        money.lineValueExcludingTax,
      );
      totalTaxAmount = totalTaxAmount.plus(money.taxAmount);
    }
    if (includesCost) {
      totalPlannedCost = totalPlannedCost.plus(plannedCost);
      totalCommittedCost = totalCommittedCost.plus(committedCost);
    }

    return {
      itemId: item.id,
      itemCode: item.itemCode,
      itemName: item.itemName,
      unit: item.unit,
      lotCode: item.lot?.code ?? null,
      contractModel: item.contractModel,
      effectiveModel: effective?.model ?? item.contractModel,
      serialTrackingRequired: item.serialTrackingRequired,
      deliveryDeadline: effective?.deliveryDeadline ?? item.deliveryDeadline,
      contractQuantity: d(item.contractQuantity),
      effectiveQuantity,
      amended: effective?.amended ?? false,
      orderedQuantity: ordered,
      receivedQuantity: received,
      supplierReturnedQuantity: supplierReturned,
      netDeliveredQuantity: delivered,
      acceptedQuantity,
      onHandQuantity: onHand,
      remainingToOrder: effectiveQuantity.minus(ordered),
      remainingToReceive: ordered.minus(received),
      remainingToDeliver: effectiveQuantity.minus(delivered),
      remainingToAccept: effectiveQuantity.minus(acceptedQuantity),
      purchasingStatus: purchasingStatusOf(effectiveQuantity, ordered, received),
      deliveryStatus: deliveryStatusOf(effectiveQuantity, delivered),
      acceptanceStatus: acceptanceStatusOf(effectiveQuantity, acceptedQuantity),
      invoiceStatus: invoiceStatusOf(
        money.lineValueExcludingTax,
        invoicedMap.get(item.id)?.invoicedExcludingTax ?? ZERO,
      ),
      acceptedValueExcludingTax: includesMoney
        ? (accepted?.valueExcludingTax ?? ZERO)
        : null,
      invoicedExcludingTax: includesMoney
        ? (invoicedMap.get(item.id)?.invoicedExcludingTax ?? ZERO)
        : null,
      collectedIncludingTax: includesMoney
        ? (invoicedMap.get(item.id)?.collectedIncludingTax ?? ZERO)
        : null,
      unitPriceExcludingTax: includesMoney ? effectiveUnitPrice : null,
      taxRate: includesMoney ? effectiveTaxRate : null,
      revenueExcludingTax: includesMoney ? money.lineValueExcludingTax : null,
      taxAmount: includesMoney ? money.taxAmount : null,
      revenueIncludingTax: includesMoney ? money.lineValueIncludingTax : null,
      plannedCost: includesCost ? plannedCost : null,
      committedCost: includesCost ? committedCost : null,
      committedUnitCost:
        includesCost && ordered.greaterThan(0)
          ? committedCost.dividedBy(ordered).toDecimalPlaces(2)
          : null,
      directCostAllocated: includesCost
        ? (directCostMap.get(item.id) ?? ZERO)
        : null,
      warnings,
    };
  });

  return {
    rows,
    totals: {
      totalRevenueExcludingTax: includesMoney ? totalRevenueExcludingTax : null,
      totalTaxAmount: includesMoney ? totalTaxAmount : null,
      totalRevenueIncludingTax: includesMoney
        ? totalRevenueExcludingTax.plus(totalTaxAmount)
        : null,
      totalPlannedCost: includesCost ? totalPlannedCost : null,
      totalCommittedCost: includesCost ? totalCommittedCost : null,
      itemCount: rows.length,
    },
    includesMoney,
    includesCost,
  };
}

/** Planned cost per tender item from CONFIRMED purchase plans. */
async function plannedCostMap(
  organizationId: string,
  tenderId: string,
): Promise<Map<string, Decimal>> {
  const items = await prisma.purchasePlanItem.findMany({
    where: {
      organizationId,
      plan: { tenderId, status: "CONFIRMED" },
    },
    select: {
      tenderItemId: true,
      plannedQuantity: true,
      plannedUnitPriceExcludingTax: true,
    },
  });
  const result = new Map<string, Decimal>();
  for (const item of items) {
    result.set(
      item.tenderItemId,
      (result.get(item.tenderItemId) ?? ZERO).plus(
        d(item.plannedQuantity).times(d(item.plannedUnitPriceExcludingTax)),
      ),
    );
  }
  return result;
}
