import { prisma } from "@/lib/db";
import { d } from "@/lib/decimal";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission, hasPermission } from "@/modules/permissions/service";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import {
  businessToday,
  computePayableAging,
  computeReceivableAging,
} from "@/modules/payments/aging";

/**
 * In-app alerts (spec §13 — 10 alert types). Each alert type is only
 * computed/returned when the caller holds the matching permission, so the
 * alert list never leaks financial data to operational roles.
 */

export type AlertType =
  | "DELIVERY_DUE_SOON"
  | "DELIVERY_LATE"
  | "DELIVERED_NOT_ACCEPTED"
  | "INVOICE_DUE_SOON"
  | "DEBT_OVERDUE"
  | "PO_NOT_FULLY_RECEIVED"
  | "COMMITTED_OVER_PLANNED"
  | "OVER_DELIVERED"
  | "OVER_ACCEPTED"
  | "GUARANTEE_EXPIRING";

export interface Alert {
  type: AlertType;
  severity: "danger" | "warning" | "info";
  title: string;
  detail: string;
  href: string;
}

export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  DELIVERY_DUE_SOON: "Sắp đến hạn giao",
  DELIVERY_LATE: "Giao hàng chậm",
  DELIVERED_NOT_ACCEPTED: "Đã giao chưa nghiệm thu",
  INVOICE_DUE_SOON: "Hóa đơn sắp đến hạn",
  DEBT_OVERDUE: "Công nợ quá hạn",
  PO_NOT_FULLY_RECEIVED: "Đơn mua chưa nhận đủ",
  COMMITTED_OVER_PLANNED: "Giá vốn cam kết vượt kế hoạch",
  OVER_DELIVERED: "Giao vượt hợp đồng",
  OVER_ACCEPTED: "Nghiệm thu vượt hợp đồng",
  GUARANTEE_EXPIRING: "Bảo lãnh sắp hết hạn",
};

const DUE_SOON_DAYS = 7;
const GUARANTEE_WARN_DAYS = 30;

export async function computeAlerts(ctx: AuthContext): Promise<Alert[]> {
  assertPermission(ctx, "tender.read");
  const today = businessToday();
  const soonLimit = new Date(today.getTime() + DUE_SOON_DAYS * 86_400_000);
  const alerts: Alert[] = [];

  const canPurchasing = hasPermission(ctx, "purchasing.read");
  const canFinance = hasPermission(ctx, "finance.read");
  const canPayment = hasPermission(ctx, "payment.read");
  const includesCost = canPurchasing || canFinance;

  // ----- Per-item alerts from the reconciliation of every ACTIVE tender -----
  const tenders = await prisma.tender.findMany({
    where: { organizationId: ctx.organizationId, status: "ACTIVE" },
    select: { id: true, code: true },
  });

  for (const tender of tenders) {
    const reconciliation = await getReconciliationTable(ctx, tender.id);
    const itemsHref = `/tenders/${tender.id}/items`;

    for (const row of reconciliation.rows) {
      const deadline = row.deliveryDeadline;
      const notFullyDelivered = row.remainingToDeliver.greaterThan(0);

      if (deadline && notFullyDelivered) {
        if (deadline < today) {
          alerts.push({
            type: "DELIVERY_LATE",
            severity: "danger",
            title: `[${tender.code}] ${row.itemCode} giao chậm`,
            detail: `Hạn ${formatDate(deadline)} — còn ${formatQty(row.remainingToDeliver.toString())} ${row.unit} chưa giao`,
            href: itemsHref,
          });
        } else if (deadline <= soonLimit) {
          alerts.push({
            type: "DELIVERY_DUE_SOON",
            severity: "warning",
            title: `[${tender.code}] ${row.itemCode} sắp đến hạn giao`,
            detail: `Hạn ${formatDate(deadline)} — còn ${formatQty(row.remainingToDeliver.toString())} ${row.unit}`,
            href: itemsHref,
          });
        }
      }

      if (
        row.netDeliveredQuantity.greaterThan(row.acceptedQuantity) &&
        row.netDeliveredQuantity.greaterThan(0)
      ) {
        alerts.push({
          type: "DELIVERED_NOT_ACCEPTED",
          severity: "info",
          title: `[${tender.code}] ${row.itemCode} đã giao chưa nghiệm thu đủ`,
          detail: `Đã giao ${formatQty(row.netDeliveredQuantity.toString())}, nghiệm thu ${formatQty(row.acceptedQuantity.toString())}`,
          href: `/tenders/${tender.id}/acceptances`,
        });
      }

      if (row.netDeliveredQuantity.greaterThan(row.effectiveQuantity)) {
        alerts.push({
          type: "OVER_DELIVERED",
          severity: "danger",
          title: `[${tender.code}] ${row.itemCode} giao vượt hợp đồng`,
          detail: `Đã giao ${formatQty(row.netDeliveredQuantity.toString())} / hiệu lực ${formatQty(row.effectiveQuantity.toString())}`,
          href: itemsHref,
        });
      }
      if (row.acceptedQuantity.greaterThan(row.effectiveQuantity)) {
        alerts.push({
          type: "OVER_ACCEPTED",
          severity: "danger",
          title: `[${tender.code}] ${row.itemCode} nghiệm thu vượt hợp đồng`,
          detail: `Đã nghiệm thu ${formatQty(row.acceptedQuantity.toString())} / hiệu lực ${formatQty(row.effectiveQuantity.toString())}`,
          href: `/tenders/${tender.id}/acceptances`,
        });
      }

      if (
        includesCost &&
        row.plannedCost &&
        row.committedCost &&
        row.plannedCost.greaterThan(0) &&
        row.committedCost.greaterThan(row.plannedCost)
      ) {
        alerts.push({
          type: "COMMITTED_OVER_PLANNED",
          severity: "warning",
          title: `[${tender.code}] ${row.itemCode} giá vốn cam kết vượt kế hoạch`,
          detail: `Cam kết ${formatMoney(row.committedCost.toString())} > kế hoạch ${formatMoney(row.plannedCost.toString())}`,
          href: `/tenders/${tender.id}/purchasing`,
        });
      }
    }
  }

  // ----- PO chưa nhận đủ (purchasing.read) -----
  if (canPurchasing) {
    const orders = await prisma.purchaseOrder.findMany({
      where: { organizationId: ctx.organizationId, status: "CONFIRMED" },
      include: {
        supplier: { select: { name: true } },
        items: {
          include: {
            allocations: { select: { quantity: true } },
            receiptItems: {
              where: { goodsReceipt: { status: "CONFIRMED" } },
              select: { quantity: true },
            },
          },
        },
      },
    });
    for (const order of orders) {
      let allocated = d(0);
      let received = d(0);
      for (const item of order.items) {
        for (const allocation of item.allocations) {
          allocated = allocated.plus(d(allocation.quantity));
        }
        for (const receiptItem of item.receiptItems) {
          received = received.plus(d(receiptItem.quantity));
        }
      }
      if (allocated.greaterThan(received)) {
        alerts.push({
          type: "PO_NOT_FULLY_RECEIVED",
          severity: "info",
          title: `Đơn mua ${order.orderNumber} chưa nhận đủ`,
          detail: `${order.supplier.name}: đã nhận ${formatQty(received.toString())}/${formatQty(allocated.toString())} theo phân bổ`,
          href: `/purchasing/${order.id}`,
        });
      }
    }
  }

  // ----- Công nợ (finance.read) -----
  if (canFinance) {
    const [receivables, payables] = await Promise.all([
      computeReceivableAging(ctx),
      computePayableAging(ctx),
    ]);
    for (const row of receivables.rows) {
      if (row.status === "DUE_SOON" || row.status === "DUE") {
        alerts.push({
          type: "INVOICE_DUE_SOON",
          severity: "warning",
          title: `Hóa đơn ${row.invoiceNumber} ${row.status === "DUE" ? "đến hạn hôm nay" : "sắp đến hạn"}`,
          detail: `${row.partnerName} — còn phải thu ${formatMoney(row.outstanding.toString())} (hạn ${formatDate(row.dueDate)})`,
          href: `/invoices/${row.invoiceId}`,
        });
      }
      if (row.status === "OVERDUE") {
        alerts.push({
          type: "DEBT_OVERDUE",
          severity: "danger",
          title: `Phải thu quá hạn ${row.daysOverdue} ngày — HĐ ${row.invoiceNumber}`,
          detail: `${row.partnerName} — còn ${formatMoney(row.outstanding.minus(row.retentionHeld).toString())} (chưa gồm giữ lại)`,
          href: `/invoices/${row.invoiceId}`,
        });
      }
    }
    for (const row of payables.rows) {
      if (row.status === "OVERDUE") {
        alerts.push({
          type: "DEBT_OVERDUE",
          severity: "danger",
          title: `Phải trả quá hạn ${row.daysOverdue} ngày — HĐ NCC ${row.invoiceNumber}`,
          detail: `${row.partnerName} — còn ${formatMoney(row.outstanding.toString())}`,
          href: `/purchasing/invoices/${row.invoiceId}`,
        });
      }
    }
  }

  // ----- Bảo lãnh sắp hết hạn (payment.read) -----
  if (canPayment) {
    const warnLimit = new Date(
      today.getTime() + GUARANTEE_WARN_DAYS * 86_400_000,
    );
    const guarantees = await prisma.guarantee.findMany({
      where: {
        organizationId: ctx.organizationId,
        status: "ACTIVE",
        expiryDate: { not: null, lte: warnLimit },
      },
      include: { tender: { select: { id: true, code: true } } },
    });
    for (const guarantee of guarantees) {
      const expired = guarantee.expiryDate! < today;
      alerts.push({
        type: "GUARANTEE_EXPIRING",
        severity: expired ? "danger" : "warning",
        title: `Bảo lãnh ${guarantee.guaranteeNumber} ${expired ? "đã hết hạn" : "sắp hết hạn"}`,
        detail: `[${guarantee.tender.code}] ${formatMoney(guarantee.amount.toString())} — hết hạn ${formatDate(guarantee.expiryDate)}`,
        href: `/tenders/${guarantee.tender.id}/invoicing`,
      });
    }
  }

  const severityRank = { danger: 0, warning: 1, info: 2 } as const;
  return alerts.sort(
    (a, b) => severityRank[a.severity] - severityRank[b.severity],
  );
}
