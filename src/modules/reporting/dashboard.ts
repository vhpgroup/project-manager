import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, ZERO } from "@/lib/decimal";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission, hasPermission } from "@/modules/permissions/service";
import {
  businessToday,
  computePayableAging,
  computeReceivableAging,
} from "@/modules/payments/aging";
import {
  computeTenderFinancials,
  type TenderFinancials,
} from "./financials";

/**
 * Organization dashboard (spec 10.2). Operational numbers require
 * tender.read; ALL money blocks require finance.read — users without it get
 * `financials: null` (data never leaves the server, not hidden by CSS).
 */

export interface DashboardFinancials {
  totalContractValueIncludingTax: Decimal;
  totalReceivable: Decimal;
  totalPayable: Decimal;
  totalCollected: Decimal; // Σ CONFIRMED receipts + customer advances
  totalPaid: Decimal; // Σ CONFIRMED payments + supplier advances
  netCashFlow: Decimal;
  plannedProfit: Decimal;
  committedProfit: Decimal;
  acceptedProfit: Decimal;
  dueSoon: Decimal; // receivable đến hạn/sắp đến hạn
  overdueReceivable: Decimal;
  overduePayable: Decimal;
  tenders: TenderFinancials[];
}

export interface DashboardData {
  activeTenders: number;
  totalTenders: number;
  tendersAtRisk: { id: string; code: string; name: string; lateItems: number }[];
  financials: DashboardFinancials | null;
}

export async function computeDashboard(ctx: AuthContext): Promise<DashboardData> {
  assertPermission(ctx, "tender.read");

  const [activeTenders, totalTenders, atRisk] = await Promise.all([
    prisma.tender.count({
      where: { organizationId: ctx.organizationId, status: "ACTIVE" },
    }),
    prisma.tender.count({ where: { organizationId: ctx.organizationId } }),
    computeTendersAtRisk(ctx),
  ]);

  let financials: DashboardFinancials | null = null;
  if (hasPermission(ctx, "finance.read")) {
    const activeList = await prisma.tender.findMany({
      where: { organizationId: ctx.organizationId, status: "ACTIVE" },
      select: { id: true },
      orderBy: { createdAt: "desc" },
    });

    const tenders: TenderFinancials[] = [];
    for (const tender of activeList) {
      tenders.push(await computeTenderFinancials(ctx, tender.id));
    }

    const [receivables, payables, receipts, payments, advances] =
      await Promise.all([
        computeReceivableAging(ctx),
        computePayableAging(ctx),
        prisma.receipt.aggregate({
          where: { organizationId: ctx.organizationId, status: "CONFIRMED" },
          _sum: { amount: true },
        }),
        prisma.supplierPayment.aggregate({
          where: { organizationId: ctx.organizationId, status: "CONFIRMED" },
          _sum: { amount: true },
        }),
        prisma.advance.findMany({
          where: { organizationId: ctx.organizationId, status: "CONFIRMED" },
          select: { direction: true, amount: true },
        }),
      ]);

    let advanceIn = ZERO;
    let advanceOut = ZERO;
    for (const advance of advances) {
      if (advance.direction === "CUSTOMER_ADVANCE") {
        advanceIn = advanceIn.plus(d(advance.amount));
      } else {
        advanceOut = advanceOut.plus(d(advance.amount));
      }
    }

    const totalCollected = d(receipts._sum.amount ?? 0).plus(advanceIn);
    const totalPaid = d(payments._sum.amount ?? 0).plus(advanceOut);

    const sum = (
      selector: (tender: TenderFinancials) => Decimal,
    ): Decimal => tenders.reduce((acc, tender) => acc.plus(selector(tender)), ZERO);

    financials = {
      totalContractValueIncludingTax: sum(
        (tender) => tender.contractRevenueIncludingTax,
      ),
      totalReceivable: receivables.totalOutstanding,
      totalPayable: payables.totalOutstanding,
      totalCollected,
      totalPaid,
      netCashFlow: totalCollected.minus(totalPaid),
      plannedProfit: sum((tender) => tender.plannedProfit),
      committedProfit: sum((tender) => tender.committedProfit),
      acceptedProfit: sum((tender) => tender.acceptedProfit),
      dueSoon: receivables.totalDueSoon,
      overdueReceivable: receivables.totalOverdue,
      overduePayable: payables.totalOverdue,
      tenders,
    };
  }

  return { activeTenders, totalTenders, tendersAtRisk: atRisk, financials };
}

/**
 * "Gói có nguy cơ chậm": ACTIVE tenders with at least one item whose
 * delivery deadline has passed while net delivered < effective quantity.
 */
async function computeTendersAtRisk(ctx: AuthContext) {
  const today = businessToday();
  const lateItems = await prisma.tenderItem.findMany({
    where: {
      organizationId: ctx.organizationId,
      tender: { status: "ACTIVE" },
      deliveryDeadline: { lt: today },
    },
    select: {
      id: true,
      contractQuantity: true,
      tender: { select: { id: true, code: true, name: true } },
    },
  });
  if (lateItems.length === 0) return [];

  // net delivered per item (confirmed movements)
  const grouped = await prisma.itemMovement.groupBy({
    by: ["tenderItemId", "movementType"],
    where: {
      organizationId: ctx.organizationId,
      tenderItemId: { in: lateItems.map((item) => item.id) },
      status: "CONFIRMED",
      movementType: { in: ["CUSTOMER_DELIVERY", "CUSTOMER_RETURN", "RECALL"] },
    },
    _sum: { quantity: true },
  });
  const deliveredByItem = new Map<string, Decimal>();
  for (const row of grouped) {
    const sign = row.movementType === "CUSTOMER_DELIVERY" ? 1 : -1;
    const current = deliveredByItem.get(row.tenderItemId) ?? ZERO;
    deliveredByItem.set(
      row.tenderItemId,
      sign === 1
        ? current.plus(d(row._sum.quantity ?? 0))
        : current.minus(d(row._sum.quantity ?? 0)),
    );
  }

  const byTender = new Map<
    string,
    { id: string; code: string; name: string; lateItems: number }
  >();
  for (const item of lateItems) {
    const delivered = deliveredByItem.get(item.id) ?? ZERO;
    if (delivered.lessThan(d(item.contractQuantity))) {
      const entry = byTender.get(item.tender.id) ?? {
        ...item.tender,
        lateItems: 0,
      };
      entry.lateItems += 1;
      byTender.set(item.tender.id, entry);
    }
  }
  return [...byTender.values()];
}
