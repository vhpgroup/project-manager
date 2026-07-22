import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission, hasPermission } from "@/modules/permissions/service";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import {
  ACCEPTANCE_STATUS_LABELS,
  DELIVERY_STATUS_LABELS,
  PURCHASING_STATUS_LABELS,
} from "@/modules/tenders/reconciliation";
import { computeTenderFinancials } from "./financials";

/**
 * Excel exports apply the SAME authorization policy as the UI (spec §9):
 * cost/profit columns are only included when the caller holds the required
 * permissions — the file itself never contains fields the user cannot see.
 */

function decimalCell(value: { toString(): string } | null): number | null {
  return value === null ? null : Number(value.toString());
}

/** Danh sách gói thầu (+ cột tài chính khi có finance.read). */
export async function exportTenderList(ctx: AuthContext): Promise<Buffer> {
  assertPermission(ctx, "tender.read");
  const includeFinance = hasPermission(ctx, "finance.read");

  const tenders = await prisma.tender.findMany({
    where: { organizationId: ctx.organizationId },
    include: {
      customer: { select: { name: true } },
      manager: { select: { fullName: true } },
      _count: { select: { items: true, contracts: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Danh sách gói thầu");

  const headers = [
    "Mã gói thầu",
    "Tên gói thầu",
    "Khách hàng",
    "Người phụ trách",
    "Trạng thái",
    "Số mặt hàng",
    "Số hợp đồng",
    ...(includeFinance
      ? [
          "Giá trị HĐ có VAT",
          "LN kế hoạch",
          "LN cam kết",
          "LN theo nghiệm thu",
          "Đã thu",
          "Đã chi",
          "Dòng tiền ròng",
        ]
      : []),
  ];
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };

  for (const tender of tenders) {
    const base = [
      tender.code,
      tender.name,
      tender.customer.name,
      tender.manager?.fullName ?? "",
      tender.status,
      tender._count.items,
      tender._count.contracts,
    ];
    if (includeFinance) {
      const financials = await computeTenderFinancials(ctx, tender.id);
      sheet.addRow([
        ...base,
        decimalCell(financials.contractRevenueIncludingTax),
        decimalCell(financials.plannedProfit),
        decimalCell(financials.committedProfit),
        decimalCell(financials.acceptedProfit),
        decimalCell(financials.cashIn),
        decimalCell(financials.cashOut),
        decimalCell(financials.netCashFlow),
      ]);
    } else {
      sheet.addRow(base);
    }
  }
  sheet.columns.forEach((column) => {
    column.width = 20;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}

/** Bảng đối soát của một gói thầu — cột theo đúng quyền của người xuất. */
export async function exportReconciliation(
  ctx: AuthContext,
  tenderId: string,
): Promise<{ buffer: Buffer; tenderCode: string }> {
  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { code: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const reconciliation = await getReconciliationTable(ctx, tenderId);
  const { includesMoney, includesCost } = reconciliation;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Đối soát");

  const headers = [
    "Mã hàng",
    "Tên hàng hóa",
    "Lô",
    "ĐVT",
    "SL hợp đồng",
    "SL hiệu lực",
    "Đã đặt mua",
    "Đã nhận (ròng)",
    "Đã trả NCC",
    "Đang giữ",
    "Đã giao (ròng)",
    "Đã nghiệm thu",
    "Còn phải đặt",
    "Còn phải giao",
    "Còn phải nghiệm thu",
    "Trạng thái mua",
    "Trạng thái giao",
    "Trạng thái nghiệm thu",
    ...(includesMoney
      ? [
          "Đơn giá chưa VAT",
          "Doanh thu chưa VAT",
          "Thành tiền có VAT",
          "Giá trị nghiệm thu",
          "Đã xuất HĐ (chưa VAT)",
          "Đã thu (có VAT)",
        ]
      : []),
    ...(includesCost
      ? ["Giá vốn kế hoạch", "Giá vốn cam kết", "Chi phí phân bổ"]
      : []),
    "Cảnh báo",
  ];
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };

  for (const row of reconciliation.rows) {
    sheet.addRow([
      row.itemCode,
      row.itemName,
      row.lotCode ?? "",
      row.unit,
      decimalCell(row.contractQuantity),
      decimalCell(row.effectiveQuantity),
      decimalCell(row.orderedQuantity),
      decimalCell(row.receivedQuantity),
      decimalCell(row.supplierReturnedQuantity),
      decimalCell(row.onHandQuantity),
      decimalCell(row.netDeliveredQuantity),
      decimalCell(row.acceptedQuantity),
      decimalCell(row.remainingToOrder),
      decimalCell(row.remainingToDeliver),
      decimalCell(row.remainingToAccept),
      PURCHASING_STATUS_LABELS[row.purchasingStatus],
      DELIVERY_STATUS_LABELS[row.deliveryStatus],
      ACCEPTANCE_STATUS_LABELS[row.acceptanceStatus],
      ...(includesMoney
        ? [
            decimalCell(row.unitPriceExcludingTax),
            decimalCell(row.revenueExcludingTax),
            decimalCell(row.revenueIncludingTax),
            decimalCell(row.acceptedValueExcludingTax),
            decimalCell(row.invoicedExcludingTax),
            decimalCell(row.collectedIncludingTax),
          ]
        : []),
      ...(includesCost
        ? [
            decimalCell(row.plannedCost),
            decimalCell(row.committedCost),
            decimalCell(row.directCostAllocated ?? null),
          ]
        : []),
      row.warnings.join("; "),
    ]);
  }
  sheet.columns.forEach((column) => {
    column.width = 18;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(buffer as ArrayBuffer), tenderCode: tender.code };
}
