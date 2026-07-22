import ExcelJS from "exceljs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthorizationError } from "@/lib/errors";
import {
  addAcceptanceItem,
  confirmAcceptance,
  createAcceptance,
} from "@/modules/acceptances/service";
import {
  addPlanItem,
  confirmPlan,
  createPlan,
} from "@/modules/purchasing/plan-service";
import {
  addSalesInvoiceItem,
  confirmSalesInvoice,
  createSalesInvoice,
} from "@/modules/invoicing/sales-service";
import {
  addSupplierInvoiceItem,
  confirmSupplierInvoice,
  createSupplierInvoice,
} from "@/modules/invoicing/supplier-service";
import {
  confirmReceipt as confirmCashReceipt,
  createReceipt as createCashReceipt,
  setReceiptAllocations,
} from "@/modules/payments/receipt-service";
import {
  confirmSupplierPayment,
  createSupplierPayment,
  setPaymentAllocations,
} from "@/modules/payments/payment-service";
import { confirmAdvance, createAdvance } from "@/modules/payments/advance-service";
import {
  confirmDirectCost,
  createCostCategory,
  createDirectCost,
} from "@/modules/costs/service";
import { computeTenderFinancials } from "@/modules/reporting/financials";
import { computeDashboard } from "@/modules/reporting/dashboard";
import { exportReconciliation, exportTenderList } from "@/modules/reporting/export";
import {
  buildAuthContext,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import { setupStockedTender } from "../helpers/fixtures";

/**
 * Financial engine end-to-end with hand-computed expectations.
 * Fixture: item 10 × 1,000,000 (10%); serialItem 3 × 50,000,000 (8%)
 *   revenueExcl = 160,000,000 | committed = 10×900,000 + 3×45,000,000 = 144,000,000
 */
describe("financial domain service", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("computes planned / committed / accepted profit and cash flow (hand-checked)", async () => {
    const { ctx, tenderId, itemId, serialItemId, customerId, supplierId } =
      await setupStockedTender();

    // Purchase plan: item 10×850,000 (=8.5M) + serial 3×44,000,000 (=132M) → planned 140.5M
    const plan = await createPlan(ctx, tenderId, {});
    await addPlanItem(ctx, plan.id, {
      tenderItemId: itemId,
      plannedQuantity: "10",
      plannedUnitPriceExcludingTax: "850000",
    });
    await addPlanItem(ctx, plan.id, {
      tenderItemId: serialItemId,
      plannedQuantity: "3",
      plannedUnitPriceExcludingTax: "44000000",
    });
    await confirmPlan(ctx, plan.id);

    // Direct cost 5M + 0.5M VAT non-deductible = 5.5M, BY_VALUE (10:150)
    const category = await createCostCategory(ctx, {
      code: "VC",
      name: "Vận chuyển",
    });
    const cost = await createDirectCost(ctx, tenderId, {
      costCategoryId: category.id,
      description: "Vận chuyển",
      costDate: "2026-07-01",
      amount: "5000000",
      vatAmount: "500000",
      vatDeductible: "",
      allocationMethod: "BY_VALUE",
    });
    await confirmDirectCost(ctx, cost.id);
    // item allocation = 5.5M × 10/160 = 343,750 ; serial = 5,156,250

    // Acceptance: item 6 units → acceptedRevenue 6,000,000
    const acceptance = await createAcceptance(ctx, tenderId, {
      acceptanceDate: "2026-07-05",
    });
    await addAcceptanceItem(ctx, acceptance.id, {
      tenderItemId: itemId,
      quantity: "6",
    });
    await confirmAcceptance(ctx, acceptance.id);

    // Invoice 6 units (6.6M incl) + receipt 4M + advance 2M (tender-tagged)
    const invoice = await createSalesInvoice(ctx, tenderId, {
      invoiceDate: "2026-07-06",
    });
    await addSalesInvoiceItem(ctx, invoice.id, {
      tenderItemId: itemId,
      quantity: "6",
    });
    await confirmSalesInvoice(ctx, invoice.id);

    const receipt = await createCashReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-10",
      amount: "4000000",
    });
    await setReceiptAllocations(ctx, receipt.id, {
      allocations: [{ invoiceId: invoice.id, amount: "4000000" }],
    });
    await confirmCashReceipt(ctx, receipt.id);

    const advance = await createAdvance(ctx, {
      direction: "CUSTOMER_ADVANCE",
      customerId,
      tenderId,
      advanceDate: "2026-07-01",
      amount: "2000000",
    });
    await confirmAdvance(ctx, advance.id);

    // Supplier invoice 6×900,000 +10% = 5,940,000; payment 3,000,000
    const supplierInvoice = await createSupplierInvoice(ctx, {
      supplierId,
      invoiceNumber: "NCC-FIN-1",
      invoiceDate: "2026-07-02",
    });
    await addSupplierInvoiceItem(ctx, supplierInvoice.id, {
      tenderItemId: itemId,
      description: "Thiết bị thường",
      quantity: "6",
      unitPriceExcludingTax: "900000",
      taxRate: "10",
    });
    await confirmSupplierInvoice(ctx, supplierInvoice.id);
    const payment = await createSupplierPayment(ctx, {
      supplierId,
      paymentDate: "2026-07-15",
      amount: "3000000",
    });
    await setPaymentAllocations(ctx, payment.id, {
      allocations: [{ invoiceId: supplierInvoice.id, amount: "3000000" }],
    });
    await confirmSupplierPayment(ctx, payment.id);

    const financials = await computeTenderFinancials(ctx, tenderId);

    expect(financials.contractRevenueExcludingTax.toString()).toBe("160000000");
    expect(financials.plannedPurchaseCost.toString()).toBe("140500000");
    expect(financials.committedPurchaseCost.toString()).toBe("144000000");
    expect(financials.actualPurchaseCost.toString()).toBe("5400000"); // 6×900k
    expect(financials.directCost.toString()).toBe("5500000");

    // planned = 160M − 140.5M − 5.5M = 14M
    expect(financials.plannedProfit.toString()).toBe("14000000");
    // committed = 160M − 144M − 5.5M = 10.5M
    expect(financials.committedProfit.toString()).toBe("10500000");

    // accepted: revenue 6M; cost = committedUnit(900k)×6 = 5.4M;
    // direct = 343,750 × 6/10 = 206,250 → profit = 393,750
    expect(financials.acceptedRevenueExcludingTax.toString()).toBe("6000000");
    expect(financials.acceptedCost.toString()).toBe("5400000");
    expect(financials.acceptedDirectCost.toString()).toBe("206250");
    expect(financials.acceptedProfit.toString()).toBe("393750");

    // cash: in = 4M (receipt) + 2M (advance) = 6M; out = 3M (payment, 100% tender share)
    expect(financials.cashIn.toString()).toBe("6000000");
    expect(financials.cashOut.toString()).toBe("3000000");
    expect(financials.netCashFlow.toString()).toBe("3000000");
  });

  it("dashboard: finance block only for finance.read holders", async () => {
    const { ctx } = await setupStockedTender();

    const dashboard = await computeDashboard(ctx); // ADMIN
    expect(dashboard.activeTenders).toBe(1);
    expect(dashboard.financials).not.toBeNull();

    const { user: pmUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["PROJECT_MANAGER"],
    });
    const pmCtx = await buildAuthContext(pmUser.id);
    const pmDashboard = await computeDashboard(pmCtx);
    expect(pmDashboard.activeTenders).toBe(1);
    expect(pmDashboard.financials).toBeNull(); // không nhận dữ liệu tài chính
  });

  it("excel export applies the same authorization policy as the UI", async () => {
    const { ctx, tenderId } = await setupStockedTender();

    // ADMIN export → has cost columns
    const adminExport = await exportReconciliation(ctx, tenderId);
    const adminWb = new ExcelJS.Workbook();
    await adminWb.xlsx.load(adminExport.buffer as unknown as ArrayBuffer);
    const adminHeaders = (adminWb.worksheets[0]!.getRow(1).values as unknown[])
      .filter(Boolean)
      .map(String);
    expect(adminHeaders).toContain("Giá vốn cam kết");
    expect(adminHeaders).toContain("Doanh thu chưa VAT");

    // VIEWER export → NO cost columns anywhere in the file
    const { user: viewerUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["VIEWER"],
    });
    const viewerCtx = await buildAuthContext(viewerUser.id);
    const viewerExport = await exportReconciliation(viewerCtx, tenderId);
    const viewerWb = new ExcelJS.Workbook();
    await viewerWb.xlsx.load(viewerExport.buffer as unknown as ArrayBuffer);
    const viewerHeaders = (
      viewerWb.worksheets[0]!.getRow(1).values as unknown[]
    )
      .filter(Boolean)
      .map(String);
    expect(viewerHeaders).not.toContain("Giá vốn cam kết");
    expect(viewerHeaders).not.toContain("Giá vốn kế hoạch");
    expect(viewerHeaders).not.toContain("Chi phí phân bổ");
    expect(viewerHeaders).toContain("Đã giao (ròng)"); // vận hành vẫn có

    // tender list export for VIEWER lacks profit columns
    const listBuffer = await exportTenderList(viewerCtx);
    const listWb = new ExcelJS.Workbook();
    await listWb.xlsx.load(listBuffer as unknown as ArrayBuffer);
    const listHeaders = (listWb.worksheets[0]!.getRow(1).values as unknown[])
      .filter(Boolean)
      .map(String);
    expect(listHeaders).not.toContain("LN kế hoạch");
    expect(listHeaders).toContain("Mã gói thầu");
  });

  it("financials require finance.read", async () => {
    const { ctx, tenderId } = await setupStockedTender();
    const { user } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["PURCHASING"],
    });
    const purchasingCtx = await buildAuthContext(user.id);
    await expect(
      computeTenderFinancials(purchasingCtx, tenderId),
    ).rejects.toThrow(AuthorizationError);
  });
});
