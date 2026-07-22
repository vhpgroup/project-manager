import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, roundMoney, ZERO } from "@/lib/decimal";
import { NotFoundError } from "@/lib/errors";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { getEffectiveItemValues } from "@/modules/contracts/effective";
import { orderedByTenderItem } from "@/modules/purchasing/order-service";
import { acceptedByTenderItem } from "@/modules/acceptances/service";
import { directCostByTenderItem, totalDirectCost } from "@/modules/costs/service";
import { computeItemMoney } from "@/modules/tenders/money";

/**
 * CENTRAL FINANCIAL DOMAIN SERVICE (spec §8). All management-accounting
 * formulas live here — nowhere else. Rules:
 *   - Revenue is ALWAYS excluding output VAT (§8.6).
 *   - Purchase cost is ALWAYS excluding deductible input VAT; non-deductible
 *     VAT of direct costs is included in the cost (handled by the costs module).
 *   - Profit shown is management profit BEFORE corporate income tax.
 *   - Cash flow ≠ profit: cash is Σ CONFIRMED receipts/payments/advances.
 *   - Every aggregate derives from CONFIRMED documents.
 *
 * Formulas (per tender):
 *   plannedProfit   = contractRevenueExcl − plannedPurchaseCost − directCost
 *   committedProfit = contractRevenueExcl − committedPurchaseCost − directCost
 *   acceptedProfit  = acceptedRevenueExcl − committedUnitCost×acceptedQty
 *                     − directCost×(acceptedQty/effectiveQty) per item
 *   netCashFlow     = cashIn − cashOut
 * (Direct costs are recognised when CONFIRMED — the MVP does not keep a
 *  separate planned-cost register for direct costs; see assumptions.)
 */

export interface TenderFinancials {
  tenderId: string;
  tenderCode: string;
  tenderName: string;
  // contract axis (management revenue = excluding VAT)
  contractRevenueExcludingTax: Decimal; // current effective value
  contractRevenueIncludingTax: Decimal;
  // costs
  plannedPurchaseCost: Decimal; // Σ CONFIRMED purchase-plan lines
  committedPurchaseCost: Decimal; // Σ CONFIRMED PO allocations
  actualPurchaseCost: Decimal; // Σ CONFIRMED supplier-invoice lines (excl. deductible VAT)
  directCost: Decimal; // Σ CONFIRMED direct costs (effective amounts)
  // profits (3 layers)
  plannedProfit: Decimal;
  committedProfit: Decimal;
  acceptedRevenueExcludingTax: Decimal;
  acceptedCost: Decimal; // committed unit cost × accepted qty
  acceptedDirectCost: Decimal; // direct cost × accepted ratio
  acceptedProfit: Decimal;
  // cash (tender-scoped, see notes in aggregates)
  cashIn: Decimal;
  cashOut: Decimal;
  netCashFlow: Decimal;
  // invoicing snapshot
  invoicedIncludingTax: Decimal;
  collectedIncludingTax: Decimal;
}

export async function computeTenderFinancials(
  ctx: AuthContext,
  tenderId: string,
): Promise<TenderFinancials> {
  assertPermission(ctx, "finance.read");

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true, name: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const [
    items,
    effectiveMap,
    orderedMap,
    acceptedMap,
    directCostMap,
    directCostSum,
    plannedRows,
    actualRows,
    cash,
  ] = await Promise.all([
    prisma.tenderItem.findMany({
      where: { tenderId: tender.id },
      select: { id: true },
    }),
    getEffectiveItemValues(ctx, tender.id),
    orderedByTenderItem(ctx.organizationId, tender.id),
    acceptedByTenderItem(ctx.organizationId, tender.id),
    directCostByTenderItem(ctx.organizationId, tender.id),
    totalDirectCost(ctx.organizationId, tender.id),
    prisma.purchasePlanItem.findMany({
      where: {
        organizationId: ctx.organizationId,
        plan: { tenderId: tender.id, status: "CONFIRMED" },
      },
      select: { plannedQuantity: true, plannedUnitPriceExcludingTax: true },
    }),
    prisma.supplierInvoiceItem.findMany({
      where: {
        organizationId: ctx.organizationId,
        tenderItem: { tenderId: tender.id },
        supplierInvoice: { status: "CONFIRMED" },
      },
      select: { quantity: true, unitPriceExcludingTax: true },
    }),
    tenderCash(ctx.organizationId, tender.id),
  ]);

  // Contract revenue (excluding VAT) from effective values.
  let revenueExcl = ZERO;
  let revenueIncl = ZERO;
  let acceptedRevenue = ZERO;
  let acceptedCost = ZERO;
  let acceptedDirectCost = ZERO;

  for (const item of items) {
    const effective = effectiveMap.get(item.id);
    if (!effective) continue;
    const money = computeItemMoney({
      quantity: effective.quantity,
      unitPriceExcludingTax: effective.unitPriceExcludingTax,
      taxRate: effective.taxRate,
    });
    revenueExcl = revenueExcl.plus(money.lineValueExcludingTax);
    revenueIncl = revenueIncl.plus(money.lineValueIncludingTax);

    const accepted = acceptedMap.get(item.id);
    if (accepted) {
      acceptedRevenue = acceptedRevenue.plus(accepted.valueExcludingTax);

      // Cost for the accepted share: committed unit cost × accepted qty.
      const ordered = orderedMap.get(item.id);
      if (ordered && ordered.orderedQuantity.greaterThan(0)) {
        const unitCost = ordered.committedCost.dividedBy(ordered.orderedQuantity);
        acceptedCost = acceptedCost.plus(
          roundMoney(unitCost.times(accepted.quantity)),
        );
      }

      // Direct cost for the accepted share: allocation × accepted ratio.
      const itemDirectCost = directCostMap.get(item.id);
      if (itemDirectCost && effective.quantity.greaterThan(0)) {
        const ratio = accepted.quantity.dividedBy(effective.quantity);
        const cappedRatio = ratio.greaterThan(1) ? d(1) : ratio;
        acceptedDirectCost = acceptedDirectCost.plus(
          roundMoney(itemDirectCost.times(cappedRatio)),
        );
      }
    }
  }

  const plannedPurchaseCost = plannedRows.reduce(
    (acc, row) =>
      acc.plus(
        roundMoney(
          d(row.plannedQuantity).times(d(row.plannedUnitPriceExcludingTax)),
        ),
      ),
    ZERO,
  );
  const committedPurchaseCost = [...orderedMap.values()].reduce(
    (acc, row) => acc.plus(row.committedCost),
    ZERO,
  );
  const actualPurchaseCost = actualRows.reduce(
    (acc, row) =>
      acc.plus(roundMoney(d(row.quantity).times(d(row.unitPriceExcludingTax)))),
    ZERO,
  );

  return {
    tenderId: tender.id,
    tenderCode: tender.code,
    tenderName: tender.name,
    contractRevenueExcludingTax: revenueExcl,
    contractRevenueIncludingTax: revenueIncl,
    plannedPurchaseCost,
    committedPurchaseCost,
    actualPurchaseCost,
    directCost: directCostSum,
    plannedProfit: revenueExcl.minus(plannedPurchaseCost).minus(directCostSum),
    committedProfit: revenueExcl
      .minus(committedPurchaseCost)
      .minus(directCostSum),
    acceptedRevenueExcludingTax: acceptedRevenue,
    acceptedCost,
    acceptedDirectCost,
    acceptedProfit: acceptedRevenue.minus(acceptedCost).minus(acceptedDirectCost),
    cashIn: cash.cashIn,
    cashOut: cash.cashOut,
    netCashFlow: cash.cashIn.minus(cash.cashOut),
    invoicedIncludingTax: cash.invoicedIncludingTax,
    collectedIncludingTax: cash.collectedIncludingTax,
  };
}

/**
 * Tender-scoped cash:
 *   cashIn  = Σ receipt allocations into the tender's invoices (CONFIRMED
 *             receipts) + Σ CONFIRMED customer advances tagged to the tender
 *             (advance applications are NOT counted again — the advance IS
 *             the cash event).
 *   cashOut = Σ payment allocations into supplier invoices, prorated by the
 *             tender's share of each invoice + Σ supplier advances tagged.
 */
async function tenderCash(organizationId: string, tenderId: string) {
  const [receiptAllocations, advances, supplierInvoices, invoiceTotals] =
    await Promise.all([
      prisma.receiptAllocation.findMany({
        where: {
          organizationId,
          salesInvoice: { tenderId },
          receipt: { status: "CONFIRMED" },
        },
        select: { amount: true },
      }),
      prisma.advance.findMany({
        where: { organizationId, tenderId, status: "CONFIRMED" },
        select: { direction: true, amount: true },
      }),
      prisma.supplierInvoice.findMany({
        where: {
          organizationId,
          status: "CONFIRMED",
          items: { some: { tenderItem: { tenderId } } },
        },
        include: {
          items: {
            select: {
              quantity: true,
              unitPriceExcludingTax: true,
              taxAmount: true,
              tenderItem: { select: { tenderId: true } },
            },
          },
          paymentAllocations: {
            include: { supplierPayment: { select: { status: true } } },
          },
        },
      }),
      prisma.salesInvoice.findMany({
        where: { organizationId, tenderId, status: "CONFIRMED" },
        include: {
          receiptAllocations: {
            include: { receipt: { select: { status: true } } },
          },
          advanceAllocations: {
            include: { advance: { select: { status: true } } },
          },
        },
      }),
    ]);

  let cashIn = receiptAllocations.reduce(
    (acc, row) => acc.plus(d(row.amount)),
    ZERO,
  );
  let cashOut = ZERO;
  for (const advance of advances) {
    if (advance.direction === "CUSTOMER_ADVANCE") {
      cashIn = cashIn.plus(d(advance.amount));
    } else {
      cashOut = cashOut.plus(d(advance.amount));
    }
  }

  for (const invoice of supplierInvoices) {
    let invoiceTotal = ZERO;
    let tenderShare = ZERO;
    for (const item of invoice.items) {
      const lineIncl = roundMoney(
        d(item.quantity).times(d(item.unitPriceExcludingTax)),
      ).plus(d(item.taxAmount));
      invoiceTotal = invoiceTotal.plus(lineIncl);
      if (item.tenderItem?.tenderId === tenderId) {
        tenderShare = tenderShare.plus(lineIncl);
      }
    }
    if (invoiceTotal.lessThanOrEqualTo(0)) continue;
    const paid = invoice.paymentAllocations.reduce(
      (acc, allocation) =>
        allocation.supplierPayment.status === "CONFIRMED"
          ? acc.plus(d(allocation.amount))
          : acc,
      ZERO,
    );
    cashOut = cashOut.plus(
      roundMoney(paid.times(tenderShare).dividedBy(invoiceTotal)),
    );
  }

  let invoicedIncludingTax = ZERO;
  let collectedIncludingTax = ZERO;
  for (const invoice of invoiceTotals) {
    invoicedIncludingTax = invoicedIncludingTax.plus(d(invoice.totalIncludingTax));
    for (const allocation of invoice.receiptAllocations) {
      if (allocation.receipt.status === "CONFIRMED") {
        collectedIncludingTax = collectedIncludingTax.plus(d(allocation.amount));
      }
    }
    for (const allocation of invoice.advanceAllocations) {
      if (allocation.advance.status === "CONFIRMED") {
        collectedIncludingTax = collectedIncludingTax.plus(d(allocation.amount));
      }
    }
  }

  return { cashIn, cashOut, invoicedIncludingTax, collectedIncludingTax };
}
