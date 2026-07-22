import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthorizationError, InvalidStateError } from "@/lib/errors";
import { d } from "@/lib/decimal";
import {
  addSalesInvoiceItem,
  cancelSalesInvoice,
  confirmSalesInvoice,
  createSalesInvoice,
  outstandingOfSalesInvoice,
} from "@/modules/invoicing/sales-service";
import {
  addSupplierInvoiceItem,
  confirmSupplierInvoice,
  createSupplierInvoice,
  outstandingOfSupplierInvoice,
} from "@/modules/invoicing/supplier-service";
import {
  cancelReceipt,
  confirmReceipt,
  createReceipt,
  setReceiptAllocations,
} from "@/modules/payments/receipt-service";
import {
  confirmSupplierPayment,
  createSupplierPayment,
  setPaymentAllocations,
} from "@/modules/payments/payment-service";
import {
  applyAdvance,
  confirmAdvance,
  createAdvance,
} from "@/modules/payments/advance-service";
import {
  createRetention,
  releaseRetention,
} from "@/modules/payments/extras-service";
import { computeReceivableAging } from "@/modules/payments/aging";
import { invoicedByTenderItem } from "@/modules/invoicing/aggregates";
import {
  buildAuthContext,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import { setupStockedTender } from "../helpers/fixtures";
import type { AuthContext } from "@/modules/permissions/service";

/** Tạo + xác nhận một hóa đơn đầu ra từ dòng thầu thường (đơn giá 1,000,000/10%). */
async function issueSalesInvoice(
  ctx: AuthContext,
  tenderId: string,
  itemId: string,
  quantity: string,
  options: { dueDate?: string; number?: string } = {},
) {
  const invoice = await createSalesInvoice(ctx, tenderId, {
    invoiceNumber: options.number ?? "",
    invoiceDate: "2026-07-10",
    dueDate: options.dueDate ?? "",
  });
  await addSalesInvoiceItem(ctx, invoice.id, {
    tenderItemId: itemId,
    quantity,
  });
  return confirmSalesInvoice(ctx, invoice.id);
}

describe("invoicing & payments", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("invoice lines default to effective price; totals snapshot at confirm", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    const invoice = await issueSalesInvoice(ctx, tenderId, itemId, "4");

    // 4 × 1,000,000 = 4,000,000; VAT 10% = 400,000
    expect(invoice.totalExcludingTax.toString()).toBe("4000000");
    expect(invoice.totalTaxAmount.toString()).toBe("400000");
    expect(invoice.totalIncludingTax.toString()).toBe("4400000");

    const invoiced = await invoicedByTenderItem(ctx.organizationId, tenderId);
    expect(invoiced.get(itemId)!.invoicedExcludingTax.toString()).toBe("4000000");
  });

  it("one invoice settled by multiple receipts (partial payments)", async () => {
    const { ctx, tenderId, itemId, customerId } = await setupStockedTender();
    const invoice = await issueSalesInvoice(ctx, tenderId, itemId, "10"); // 11,000,000 incl

    // receipt 1: 6,000,000
    const receipt1 = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-15",
      amount: "6000000",
    });
    await setReceiptAllocations(ctx, receipt1.id, {
      allocations: [{ invoiceId: invoice.id, amount: "6000000" }],
    });
    await confirmReceipt(ctx, receipt1.id);

    let outstanding = await outstandingOfSalesInvoice(
      ctx.organizationId,
      invoice.id,
    );
    expect(outstanding.toString()).toBe("5000000");

    // receipt 2: phần còn lại
    const receipt2 = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-20",
      amount: "5000000",
    });
    await setReceiptAllocations(ctx, receipt2.id, {
      allocations: [{ invoiceId: invoice.id, amount: "5000000" }],
    });
    await confirmReceipt(ctx, receipt2.id);

    outstanding = await outstandingOfSalesInvoice(ctx.organizationId, invoice.id);
    expect(outstanding.toString()).toBe("0");

    const aging = await computeReceivableAging(ctx);
    const row = aging.rows.find((r) => r.invoiceId === invoice.id)!;
    expect(row.status).toBe("PAID");
  });

  it("one receipt allocated across multiple invoices", async () => {
    const { ctx, tenderId, itemId, customerId } = await setupStockedTender();
    const invoice1 = await issueSalesInvoice(ctx, tenderId, itemId, "3", {
      number: "SI-A",
    }); // 3,300,000
    const invoice2 = await issueSalesInvoice(ctx, tenderId, itemId, "2", {
      number: "SI-B",
    }); // 2,200,000

    const receipt = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-15",
      amount: "5500000",
    });
    await setReceiptAllocations(ctx, receipt.id, {
      allocations: [
        { invoiceId: invoice1.id, amount: "3300000" },
        { invoiceId: invoice2.id, amount: "2200000" },
      ],
    });
    await confirmReceipt(ctx, receipt.id);

    expect(
      (await outstandingOfSalesInvoice(ctx.organizationId, invoice1.id)).toString(),
    ).toBe("0");
    expect(
      (await outstandingOfSalesInvoice(ctx.organizationId, invoice2.id)).toString(),
    ).toBe("0");
  });

  it("blocks over-allocation (beyond receipt amount or invoice outstanding)", async () => {
    const { ctx, tenderId, itemId, customerId } = await setupStockedTender();
    const invoice = await issueSalesInvoice(ctx, tenderId, itemId, "2"); // 2,200,000

    const receipt = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-15",
      amount: "1000000",
    });
    // vượt số tiền phiếu thu
    await expect(
      setReceiptAllocations(ctx, receipt.id, {
        allocations: [{ invoiceId: invoice.id, amount: "1500000" }],
      }),
    ).rejects.toThrow(/vượt số tiền phiếu thu/);

    // phân bổ vượt outstanding bị chặn khi confirm
    const receipt2 = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-16",
      amount: "3000000",
    });
    await setReceiptAllocations(ctx, receipt2.id, {
      allocations: [{ invoiceId: invoice.id, amount: "3000000" }],
    });
    await expect(confirmReceipt(ctx, receipt2.id)).rejects.toThrow(
      /vượt số còn phải thu/,
    );
  });

  it("cancelling a receipt restores the invoice outstanding", async () => {
    const { ctx, tenderId, itemId, customerId } = await setupStockedTender();
    const invoice = await issueSalesInvoice(ctx, tenderId, itemId, "5"); // 5,500,000

    const receipt = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-15",
      amount: "5500000",
    });
    await setReceiptAllocations(ctx, receipt.id, {
      allocations: [{ invoiceId: invoice.id, amount: "5500000" }],
    });
    await confirmReceipt(ctx, receipt.id);
    expect(
      (await outstandingOfSalesInvoice(ctx.organizationId, invoice.id)).toString(),
    ).toBe("0");

    await cancelReceipt(ctx, receipt.id, "Chuyển khoản bị hoàn");
    expect(
      (await outstandingOfSalesInvoice(ctx.organizationId, invoice.id)).toString(),
    ).toBe("5500000");

    // invoice giờ có thể hủy vì không còn phân bổ CONFIRMED
    await cancelSalesInvoice(ctx, invoice.id, "Xuất nhầm");
  });

  it("cannot cancel an invoice that has confirmed allocations", async () => {
    const { ctx, tenderId, itemId, customerId } = await setupStockedTender();
    const invoice = await issueSalesInvoice(ctx, tenderId, itemId, "1");

    const receipt = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-15",
      amount: "1100000",
    });
    await setReceiptAllocations(ctx, receipt.id, {
      allocations: [{ invoiceId: invoice.id, amount: "1100000" }],
    });
    await confirmReceipt(ctx, receipt.id);

    await expect(
      cancelSalesInvoice(ctx, invoice.id, "Thử hủy"),
    ).rejects.toThrow(InvalidStateError);
  });

  it("one supplier payment allocated across multiple supplier invoices", async () => {
    const { ctx, supplierId, itemId } = await setupStockedTender();

    const supplierInvoice1 = await createSupplierInvoice(ctx, {
      supplierId,
      invoiceNumber: "NCC-001",
      invoiceDate: "2026-07-10",
    });
    await addSupplierInvoiceItem(ctx, supplierInvoice1.id, {
      tenderItemId: itemId,
      description: "Thiết bị thường đợt 1",
      quantity: "6",
      unitPriceExcludingTax: "900000",
      taxRate: "10",
    });
    await confirmSupplierInvoice(ctx, supplierInvoice1.id); // 5,940,000 incl

    const supplierInvoice2 = await createSupplierInvoice(ctx, {
      supplierId,
      invoiceNumber: "NCC-002",
      invoiceDate: "2026-07-12",
    });
    await addSupplierInvoiceItem(ctx, supplierInvoice2.id, {
      tenderItemId: itemId,
      description: "Thiết bị thường đợt 2",
      quantity: "4",
      unitPriceExcludingTax: "900000",
      taxRate: "10",
    });
    await confirmSupplierInvoice(ctx, supplierInvoice2.id); // 3,960,000 incl

    const payment = await createSupplierPayment(ctx, {
      supplierId,
      paymentDate: "2026-07-20",
      amount: "9900000",
    });
    await setPaymentAllocations(ctx, payment.id, {
      allocations: [
        { invoiceId: supplierInvoice1.id, amount: "5940000" },
        { invoiceId: supplierInvoice2.id, amount: "3960000" },
      ],
    });
    await confirmSupplierPayment(ctx, payment.id);

    expect(
      (
        await outstandingOfSupplierInvoice(ctx.organizationId, supplierInvoice1.id)
      ).toString(),
    ).toBe("0");
    expect(
      (
        await outstandingOfSupplierInvoice(ctx.organizationId, supplierInvoice2.id)
      ).toString(),
    ).toBe("0");
  });

  it("advance received before any invoice, then applied to a later invoice", async () => {
    const { ctx, tenderId, itemId, customerId } = await setupStockedTender();

    // tạm ứng 30% khi chưa có hóa đơn nào
    const advance = await createAdvance(ctx, {
      direction: "CUSTOMER_ADVANCE",
      customerId,
      tenderId,
      advanceDate: "2026-07-05",
      amount: "3300000",
    });
    await confirmAdvance(ctx, advance.id);

    // sau đó xuất hóa đơn 10 units = 11,000,000
    const invoice = await issueSalesInvoice(ctx, tenderId, itemId, "10");

    // áp tạm ứng vào hóa đơn
    await applyAdvance(ctx, advance.id, {
      salesInvoiceId: invoice.id,
      amount: "3300000",
    });

    const outstanding = await outstandingOfSalesInvoice(
      ctx.organizationId,
      invoice.id,
    );
    expect(outstanding.toString()).toBe("7700000");

    // áp vượt phần còn lại của tạm ứng → chặn
    await expect(
      applyAdvance(ctx, advance.id, {
        salesInvoiceId: invoice.id,
        amount: "1",
      }),
    ).rejects.toThrow(/vượt phần tạm ứng còn lại/);
  });

  it("held retention is excluded from overdue aging until released", async () => {
    const { ctx, tenderId, itemId, customerId } = await setupStockedTender();

    // hóa đơn quá hạn từ 2026-06-01, tổng 11,000,000
    const invoice = await issueSalesInvoice(ctx, tenderId, itemId, "10", {
      dueDate: "2026-06-01",
    });

    // đã thu 10,450,000 — còn lại đúng 5% = 550,000 là khoản giữ lại
    const receipt = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-01",
      amount: "10450000",
    });
    await setReceiptAllocations(ctx, receipt.id, {
      allocations: [{ invoiceId: invoice.id, amount: "10450000" }],
    });
    await confirmReceipt(ctx, receipt.id);

    const retention = await createRetention(ctx, tenderId, {
      salesInvoiceId: invoice.id,
      description: "Giữ 5% chờ hết bảo hành",
      amount: "550000",
    });

    let aging = await computeReceivableAging(ctx);
    let row = aging.rows.find((r) => r.invoiceId === invoice.id)!;
    expect(row.outstanding.toString()).toBe("550000");
    expect(row.retentionHeld.toString()).toBe("550000");
    expect(row.status).toBe("NOT_DUE"); // giữ lại không tính quá hạn thường
    expect(aging.totalOverdue.toString()).toBe("0");
    expect(aging.totalRetentionHeld.toString()).toBe("550000");

    // giải tỏa khoản giữ lại → phần còn lại thành quá hạn thường
    await releaseRetention(ctx, retention.id);
    aging = await computeReceivableAging(ctx);
    row = aging.rows.find((r) => r.invoiceId === invoice.id)!;
    expect(row.status).toBe("OVERDUE");
    expect(aging.totalOverdue.toString()).toBe("550000");
  });

  it("collected amounts prorate to tender items for reconciliation", async () => {
    const { ctx, tenderId, itemId, serialItemId, customerId } =
      await setupStockedTender();

    // hóa đơn 2 dòng: 2 thường (2,200,000 incl) + 1 serial (54,000,000 incl)
    const invoice = await createSalesInvoice(ctx, tenderId, {
      invoiceDate: "2026-07-10",
    });
    await addSalesInvoiceItem(ctx, invoice.id, {
      tenderItemId: itemId,
      quantity: "2",
    });
    await addSalesInvoiceItem(ctx, invoice.id, {
      tenderItemId: serialItemId,
      quantity: "1",
    });
    await confirmSalesInvoice(ctx, invoice.id); // 56,200,000 incl

    // thu 28,100,000 = 50%
    const receipt = await createReceipt(ctx, {
      customerId,
      receiptDate: "2026-07-15",
      amount: "28100000",
    });
    await setReceiptAllocations(ctx, receipt.id, {
      allocations: [{ invoiceId: invoice.id, amount: "28100000" }],
    });
    await confirmReceipt(ctx, receipt.id);

    const invoiced = await invoicedByTenderItem(ctx.organizationId, tenderId);
    // dòng thường: 50% × 2,200,000 = 1,100,000
    expect(invoiced.get(itemId)!.collectedIncludingTax.toString()).toBe("1100000");
    // dòng serial: 50% × 54,000,000 = 27,000,000
    expect(invoiced.get(serialItemId)!.collectedIncludingTax.toString()).toBe(
      "27000000",
    );
    // tổng khớp số thu
    expect(
      invoiced
        .get(itemId)!
        .collectedIncludingTax.plus(
          invoiced.get(serialItemId)!.collectedIncludingTax,
        )
        .toString(),
    ).toBe(d("28100000").toString());
  });

  it("RBAC: PROJECT_MANAGER cannot create receipts; VIEWER cannot read aging", async () => {
    const { ctx, customerId } = await setupStockedTender();

    const { user: pmUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["PROJECT_MANAGER"],
    });
    const pmCtx = await buildAuthContext(pmUser.id);
    await expect(
      createReceipt(pmCtx, {
        customerId,
        receiptDate: "2026-07-15",
        amount: "1000",
      }),
    ).rejects.toThrow(AuthorizationError);

    const { user: viewerUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["VIEWER"],
    });
    const viewerCtx = await buildAuthContext(viewerUser.id);
    await expect(computeReceivableAging(viewerCtx)).rejects.toThrow(
      AuthorizationError,
    );
  });
});
