import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, ZERO } from "@/lib/decimal";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { paidAmountOf } from "@/modules/invoicing/sales-service";
import { paidAmountOfSupplierInvoice } from "@/modules/invoicing/supplier-service";

/**
 * Receivable/payable aging. Debt statuses are DERIVED per invoice from
 * CONFIRMED documents. Retentions that are HELD never count toward normal
 * overdue aging (spec 6.7) — the retained part is reported separately.
 */

export type DebtStatus = "NOT_DUE" | "DUE_SOON" | "DUE" | "OVERDUE" | "PAID";

export const DEBT_STATUS_LABELS: Record<DebtStatus, string> = {
  NOT_DUE: "Chưa đến hạn",
  DUE_SOON: "Sắp đến hạn",
  DUE: "Đến hạn",
  OVERDUE: "Quá hạn",
  PAID: "Đã thanh toán",
};

export type AgingBucket = "current" | "d1_30" | "d31_60" | "d61_90" | "d90_plus";

export const AGING_BUCKET_LABELS: Record<AgingBucket, string> = {
  current: "Trong hạn",
  d1_30: "Quá hạn 1–30 ngày",
  d31_60: "Quá hạn 31–60 ngày",
  d61_90: "Quá hạn 61–90 ngày",
  d90_plus: "Quá hạn > 90 ngày",
};

/** Date-only (UTC midnight) representation of "today" in business timezone. */
export function businessToday(now = new Date()): Date {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return new Date(`${formatter.format(now)}T00:00:00.000Z`);
}

function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export interface DebtStatusParams {
  outstanding: Decimal;
  retentionHeld: Decimal;
  dueDate: Date | null;
  today: Date;
  dueSoonDays?: number;
}

export function debtStatusOf(params: DebtStatusParams): DebtStatus {
  const { outstanding, retentionHeld, dueDate, today } = params;
  const dueSoonDays = params.dueSoonDays ?? 7;

  if (outstanding.lessThanOrEqualTo(0)) return "PAID";

  // Part not covered by held retention drives normal aging.
  const effective = outstanding.minus(retentionHeld);
  if (effective.lessThanOrEqualTo(0)) return "NOT_DUE"; // chỉ còn khoản giữ lại

  if (!dueDate) return "NOT_DUE";
  const days = diffDays(dueDate, today); // >0: đã quá hạn `days` ngày
  if (days > 0) return "OVERDUE";
  if (days === 0) return "DUE";
  if (-days <= dueSoonDays) return "DUE_SOON";
  return "NOT_DUE";
}

export function daysOverdueOf(dueDate: Date | null, today: Date): number {
  if (!dueDate) return 0;
  return Math.max(0, diffDays(dueDate, today));
}

export function agingBucketOf(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return "current";
  if (daysOverdue <= 30) return "d1_30";
  if (daysOverdue <= 60) return "d31_60";
  if (daysOverdue <= 90) return "d61_90";
  return "d90_plus";
}

export interface AgingRow {
  invoiceId: string;
  invoiceNumber: string;
  partnerName: string;
  tenderCode: string | null;
  invoiceDate: Date;
  dueDate: Date | null;
  totalIncludingTax: Decimal;
  paidAmount: Decimal;
  outstanding: Decimal;
  retentionHeld: Decimal;
  status: DebtStatus;
  daysOverdue: number;
  bucket: AgingBucket;
}

export interface AgingSummary {
  rows: AgingRow[];
  totalOutstanding: Decimal;
  totalRetentionHeld: Decimal;
  totalOverdue: Decimal;
  totalDueSoon: Decimal;
  buckets: Record<AgingBucket, Decimal>;
}

function emptyBuckets(): Record<AgingBucket, Decimal> {
  return { current: ZERO, d1_30: ZERO, d31_60: ZERO, d61_90: ZERO, d90_plus: ZERO };
}

/** Receivable aging over CONFIRMED sales invoices (requires finance.read). */
export async function computeReceivableAging(
  ctx: AuthContext,
  params: { tenderId?: string } = {},
): Promise<AgingSummary> {
  assertPermission(ctx, "finance.read");
  const today = businessToday();

  const invoices = await prisma.salesInvoice.findMany({
    where: {
      organizationId: ctx.organizationId,
      status: "CONFIRMED",
      ...(params.tenderId ? { tenderId: params.tenderId } : {}),
    },
    include: {
      customer: { select: { name: true } },
      tender: { select: { code: true } },
      receiptAllocations: { include: { receipt: { select: { status: true } } } },
      advanceAllocations: { include: { advance: { select: { status: true } } } },
      retentions: { where: { status: "HELD" }, select: { amount: true } },
    },
    orderBy: { invoiceDate: "asc" },
  });

  const rows: AgingRow[] = [];
  let totalOutstanding = ZERO;
  let totalRetentionHeld = ZERO;
  let totalOverdue = ZERO;
  let totalDueSoon = ZERO;
  const buckets = emptyBuckets();

  for (const invoice of invoices) {
    const paid = paidAmountOf(invoice);
    const outstanding = d(invoice.totalIncludingTax).minus(paid);
    const retentionHeld = invoice.retentions.reduce(
      (acc, retention) => acc.plus(d(retention.amount)),
      ZERO,
    );
    const status = debtStatusOf({
      outstanding,
      retentionHeld,
      dueDate: invoice.dueDate,
      today,
    });
    const daysOverdue =
      status === "OVERDUE" ? daysOverdueOf(invoice.dueDate, today) : 0;
    const bucket = agingBucketOf(daysOverdue);

    if (outstanding.greaterThan(0)) {
      totalOutstanding = totalOutstanding.plus(outstanding);
      totalRetentionHeld = totalRetentionHeld.plus(
        retentionHeld.greaterThan(outstanding) ? outstanding : retentionHeld,
      );
      const effective = outstanding.minus(retentionHeld);
      if (effective.greaterThan(0)) {
        buckets[bucket] = buckets[bucket].plus(effective);
        if (status === "OVERDUE") totalOverdue = totalOverdue.plus(effective);
        if (status === "DUE_SOON" || status === "DUE") {
          totalDueSoon = totalDueSoon.plus(effective);
        }
      }
    }

    rows.push({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      partnerName: invoice.customer.name,
      tenderCode: invoice.tender.code,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
      totalIncludingTax: d(invoice.totalIncludingTax),
      paidAmount: paid,
      outstanding,
      retentionHeld,
      status,
      daysOverdue,
      bucket,
    });
  }

  return {
    rows,
    totalOutstanding,
    totalRetentionHeld,
    totalOverdue,
    totalDueSoon,
    buckets,
  };
}

/** Payable aging over CONFIRMED supplier invoices (requires finance.read). */
export async function computePayableAging(
  ctx: AuthContext,
): Promise<AgingSummary> {
  assertPermission(ctx, "finance.read");
  const today = businessToday();

  const invoices = await prisma.supplierInvoice.findMany({
    where: { organizationId: ctx.organizationId, status: "CONFIRMED" },
    include: {
      supplier: { select: { name: true } },
      paymentAllocations: {
        include: { supplierPayment: { select: { status: true } } },
      },
      advanceAllocations: { include: { advance: { select: { status: true } } } },
    },
    orderBy: { invoiceDate: "asc" },
  });

  const rows: AgingRow[] = [];
  let totalOutstanding = ZERO;
  let totalOverdue = ZERO;
  let totalDueSoon = ZERO;
  const buckets = emptyBuckets();

  for (const invoice of invoices) {
    const paid = paidAmountOfSupplierInvoice(invoice);
    const outstanding = d(invoice.totalIncludingTax).minus(paid);
    const status = debtStatusOf({
      outstanding,
      retentionHeld: ZERO,
      dueDate: invoice.dueDate,
      today,
    });
    const daysOverdue =
      status === "OVERDUE" ? daysOverdueOf(invoice.dueDate, today) : 0;
    const bucket = agingBucketOf(daysOverdue);

    if (outstanding.greaterThan(0)) {
      totalOutstanding = totalOutstanding.plus(outstanding);
      buckets[bucket] = buckets[bucket].plus(outstanding);
      if (status === "OVERDUE") totalOverdue = totalOverdue.plus(outstanding);
      if (status === "DUE_SOON" || status === "DUE") {
        totalDueSoon = totalDueSoon.plus(outstanding);
      }
    }

    rows.push({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      partnerName: invoice.supplier.name,
      tenderCode: null,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
      totalIncludingTax: d(invoice.totalIncludingTax),
      paidAmount: paid,
      outstanding,
      retentionHeld: ZERO,
      status,
      daysOverdue,
      bucket,
    });
  }

  return {
    rows,
    totalOutstanding,
    totalRetentionHeld: ZERO,
    totalOverdue,
    totalDueSoon,
    buckets,
  };
}
