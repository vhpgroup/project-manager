import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  AuthorizationError,
  InvalidStateError,
  ValidationError,
} from "@/lib/errors";
import { createCustomer } from "@/modules/customers/service";
import { createSupplier } from "@/modules/suppliers/service";
import { addTenderItem, createTender } from "@/modules/tenders/service";
import {
  addOrderItem,
  cancelOrder,
  confirmOrder,
  createOrder,
  setAllocations,
} from "@/modules/purchasing/order-service";
import {
  addReceiptItem,
  cancelReceipt,
  confirmReceipt,
  createReceipt,
} from "@/modules/inventory/receipt-service";
import {
  addReturnItem,
  cancelReturn,
  confirmReturn,
  createReturn,
} from "@/modules/inventory/return-service";
import {
  netReceived,
  quantitySummaryForItem,
} from "@/modules/inventory/stock";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import type { AuthContext } from "@/modules/permissions/service";

interface Setup {
  ctx: AuthContext;
  tenderId: string;
  itemId: string; // normal item, contract qty 10
  serialItemId: string; // serial-tracked item, contract qty 3
  supplierId: string;
  orderId: string;
  orderLineId: string; // allocated 10 -> itemId
  serialLineId: string; // allocated 3 -> serialItemId
}

async function setup(): Promise<Setup> {
  const org = await createTestOrganization();
  const { user } = await createTestUser({
    organizationId: org.id,
    roleCodes: ["ADMIN"],
  });
  const ctx = await buildAuthContext(user.id);
  const customer = await createCustomer(ctx, { code: "KH", name: "KH Nhận" });
  const tender = await createTender(ctx, {
    code: "GT-NHAN",
    name: "Gói nhận hàng",
    customerId: customer.id,
  });
  const item = await addTenderItem(ctx, tender.id, {
    itemCode: "HH-T",
    itemName: "Thiết bị thường",
    unit: "Cái",
    contractQuantity: "10",
    unitPriceExcludingTax: "1000000",
    taxRate: "10",
  });
  const serialItem = await addTenderItem(ctx, tender.id, {
    itemCode: "HH-S",
    itemName: "Thiết bị serial",
    unit: "Cái",
    contractQuantity: "3",
    unitPriceExcludingTax: "50000000",
    taxRate: "8",
    serialTrackingRequired: "true",
  });
  const supplier = await createSupplier(ctx, { code: "NCC", name: "NCC Nhận" });

  const order = await createOrder(ctx, {
    supplierId: supplier.id,
    orderDate: "2026-07-01",
  });
  const line = await addOrderItem(ctx, order.id, {
    itemName: "Thiết bị thường",
    unit: "Cái",
    quantity: "10",
    unitPriceExcludingTax: "900000",
    taxRate: "10",
  });
  await setAllocations(ctx, line.id, {
    allocations: [{ tenderItemId: item.id, quantity: "10" }],
  });
  const serialLine = await addOrderItem(ctx, order.id, {
    itemName: "Thiết bị serial",
    unit: "Cái",
    quantity: "3",
    unitPriceExcludingTax: "45000000",
    taxRate: "8",
  });
  await setAllocations(ctx, serialLine.id, {
    allocations: [{ tenderItemId: serialItem.id, quantity: "3" }],
  });
  await confirmOrder(ctx, order.id);

  return {
    ctx,
    tenderId: tender.id,
    itemId: item.id,
    serialItemId: serialItem.id,
    supplierId: supplier.id,
    orderId: order.id,
    orderLineId: line.id,
    serialLineId: serialLine.id,
  };
}

async function receiveQuantity(
  ctx: AuthContext,
  orderId: string,
  lineId: string,
  itemId: string,
  quantity: string,
  date: string,
  serials?: string[],
) {
  const receipt = await createReceipt(ctx, orderId, { receiptDate: date });
  await addReceiptItem(ctx, receipt.id, {
    purchaseOrderItemId: lineId,
    tenderItemId: itemId,
    quantity,
    serials,
  });
  await confirmReceipt(ctx, receipt.id);
  return receipt;
}

describe("goods receipts, returns, movements & serials", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("receives one PO in three partial receipts and reaches FULLY_RECEIVED", async () => {
    const { ctx, tenderId, itemId, orderId, orderLineId } = await setup();

    await receiveQuantity(ctx, orderId, orderLineId, itemId, "4", "2026-07-05");
    await receiveQuantity(ctx, orderId, orderLineId, itemId, "3", "2026-07-10");

    let reconciliation = await getReconciliationTable(ctx, tenderId);
    let row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.receivedQuantity.toString()).toBe("7");
    expect(row.purchasingStatus).toBe("PARTIALLY_RECEIVED");
    expect(row.remainingToReceive.toString()).toBe("3");

    await receiveQuantity(ctx, orderId, orderLineId, itemId, "3", "2026-07-15");

    reconciliation = await getReconciliationTable(ctx, tenderId);
    row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.receivedQuantity.toString()).toBe("10");
    expect(row.onHandQuantity.toString()).toBe("10");
    expect(row.purchasingStatus).toBe("FULLY_RECEIVED");

    // three CONFIRMED movements exist as the source of truth
    const movements = await prisma.itemMovement.findMany({
      where: {
        tenderItemId: itemId,
        movementType: "SUPPLIER_RECEIPT",
        status: "CONFIRMED",
      },
    });
    expect(movements).toHaveLength(3);
  });

  it("blocks receiving more than the allocation", async () => {
    const { ctx, itemId, orderId, orderLineId } = await setup();

    await receiveQuantity(ctx, orderId, orderLineId, itemId, "8", "2026-07-05");

    const receipt = await createReceipt(ctx, orderId, {
      receiptDate: "2026-07-10",
    });
    await addReceiptItem(ctx, receipt.id, {
      purchaseOrderItemId: orderLineId,
      tenderItemId: itemId,
      quantity: "5", // 8 + 5 > 10
    });
    await expect(confirmReceipt(ctx, receipt.id)).rejects.toThrow(
      /Nhận vượt phân bổ/,
    );
  });

  it("returns part of the goods to the supplier and reverses aggregates", async () => {
    const { ctx, tenderId, itemId, orderId, orderLineId, supplierId } =
      await setup();
    await receiveQuantity(ctx, orderId, orderLineId, itemId, "10", "2026-07-05");

    const supplierReturn = await createReturn(ctx, {
      supplierId,
      purchaseOrderId: orderId,
      returnDate: "2026-07-20",
      reason: "Hàng lỗi 2 chiếc",
    });
    await addReturnItem(ctx, supplierReturn.id, {
      tenderItemId: itemId,
      purchaseOrderItemId: orderLineId,
      quantity: "2",
    });
    await confirmReturn(ctx, supplierReturn.id);

    const summary = await quantitySummaryForItem(ctx.organizationId, itemId);
    expect(summary.received.toString()).toBe("10");
    expect(summary.returnedToSupplier.toString()).toBe("2");
    expect(netReceived(summary).toString()).toBe("8");

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.receivedQuantity.toString()).toBe("8");
    expect(row.supplierReturnedQuantity.toString()).toBe("2");
    expect(row.purchasingStatus).toBe("PARTIALLY_RECEIVED");
    expect(row.remainingToReceive.toString()).toBe("2");

    // returning more than on hand is blocked
    const secondReturn = await createReturn(ctx, {
      supplierId,
      returnDate: "2026-07-21",
    });
    await addReturnItem(ctx, secondReturn.id, {
      tenderItemId: itemId,
      quantity: "9", // only 8 net received
    });
    await expect(confirmReturn(ctx, secondReturn.id)).rejects.toThrow(
      /Trả vượt số đã nhận/,
    );
  });

  it("cancelling a confirmed receipt marks movements CANCELLED and reverses numbers", async () => {
    const { ctx, tenderId, itemId, orderId, orderLineId } = await setup();
    const receipt = await receiveQuantity(
      ctx,
      orderId,
      orderLineId,
      itemId,
      "6",
      "2026-07-05",
    );

    await cancelReceipt(ctx, receipt.id, "Nhập nhầm phiếu");

    // movement rows preserved but CANCELLED
    const movements = await prisma.itemMovement.findMany({
      where: { sourceDocumentId: receipt.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]!.status).toBe("CANCELLED");

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.receivedQuantity.toString()).toBe("0");
    expect(row.purchasingStatus).toBe("FULLY_ORDERED");
  });

  it("cancels a multi-line receipt (serials included) and keeps the per-line return guard", async () => {
    const {
      ctx,
      tenderId,
      itemId,
      serialItemId,
      supplierId,
      orderId,
      orderLineId,
      serialLineId,
    } = await setup();

    // one receipt covering BOTH lines: 10 normal + 3 serial-tracked
    const receipt = await createReceipt(ctx, orderId, {
      receiptDate: "2026-07-05",
    });
    await addReceiptItem(ctx, receipt.id, {
      purchaseOrderItemId: orderLineId,
      tenderItemId: itemId,
      quantity: "10",
    });
    await addReceiptItem(ctx, receipt.id, {
      purchaseOrderItemId: serialLineId,
      tenderItemId: serialItemId,
      quantity: "3",
      serials: ["SN-1", "SN-2", "SN-3"],
    });
    await confirmReceipt(ctx, receipt.id);

    // a confirmed supplier return on one line blocks the cancel (batched guard)
    const supplierReturn = await createReturn(ctx, {
      supplierId,
      returnDate: "2026-07-10",
    });
    await addReturnItem(ctx, supplierReturn.id, {
      tenderItemId: itemId,
      quantity: "2",
    });
    await confirmReturn(ctx, supplierReturn.id);
    await expect(cancelReceipt(ctx, receipt.id, "Thử hủy")).rejects.toThrow(
      /đã trả nhà cung cấp nhiều hơn/,
    );

    // reverse the return → the multi-line cancel goes through in one shot
    await cancelReturn(ctx, supplierReturn.id, "Đảo phiếu trả để hủy phiếu nhận");
    await cancelReceipt(ctx, receipt.id, "Nhập nhầm cả phiếu");

    const movements = await prisma.itemMovement.findMany({
      where: { sourceDocumentId: receipt.id },
    });
    expect(movements).toHaveLength(2);
    expect(movements.every((movement) => movement.status === "CANCELLED")).toBe(
      true,
    );

    // serials created by the receipt vanish with it
    expect(
      await prisma.serialNumber.count({
        where: { tenderItemId: serialItemId },
      }),
    ).toBe(0);

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.receivedQuantity.toString()).toBe("0");
  });

  it("cannot cancel a PO that has confirmed receipts", async () => {
    const { ctx, itemId, orderId, orderLineId } = await setup();
    await receiveQuantity(ctx, orderId, orderLineId, itemId, "1", "2026-07-05");
    await expect(cancelOrder(ctx, orderId, "Đổi NCC")).rejects.toThrow(
      InvalidStateError,
    );
  });

  it("serial-tracked items require exact serial lists and track status transitions", async () => {
    const { ctx, serialItemId, orderId, serialLineId, supplierId } =
      await setup();

    // wrong serial count → blocked at line entry
    const draft = await createReceipt(ctx, orderId, {
      receiptDate: "2026-07-05",
    });
    await expect(
      addReceiptItem(ctx, draft.id, {
        purchaseOrderItemId: serialLineId,
        tenderItemId: serialItemId,
        quantity: "3",
        serials: ["SN-1", "SN-2"], // thiếu 1
      }),
    ).rejects.toThrow(/cần đúng 3 serial/);

    // duplicate serials in one line → blocked
    await expect(
      addReceiptItem(ctx, draft.id, {
        purchaseOrderItemId: serialLineId,
        tenderItemId: serialItemId,
        quantity: "3",
        serials: ["SN-1", "SN-1", "SN-2"],
      }),
    ).rejects.toThrow(/trùng nhau/);

    // valid receipt with 3 serials
    await addReceiptItem(ctx, draft.id, {
      purchaseOrderItemId: serialLineId,
      tenderItemId: serialItemId,
      quantity: "3",
      serials: ["SN-1", "SN-2", "SN-3"],
    });
    await confirmReceipt(ctx, draft.id);

    const serials = await prisma.serialNumber.findMany({
      where: { tenderItemId: serialItemId },
      orderBy: { serial: "asc" },
    });
    expect(serials.map((row) => row.serial)).toEqual(["SN-1", "SN-2", "SN-3"]);
    expect(serials.every((row) => row.status === "IN_STOCK")).toBe(true);

    // receiving the same serial again (another receipt) → conflict
    const draft2 = await createReceipt(ctx, orderId, {
      receiptDate: "2026-07-06",
    });
    await expect(
      addReceiptItem(ctx, draft2.id, {
        purchaseOrderItemId: serialLineId,
        tenderItemId: serialItemId,
        quantity: "1",
        serials: ["SN-1"],
      }),
    ).rejects.toThrow(/Serial đã tồn tại/);

    // return one serial to the supplier
    const supplierReturn = await createReturn(ctx, {
      supplierId,
      returnDate: "2026-07-10",
    });
    await addReturnItem(ctx, supplierReturn.id, {
      tenderItemId: serialItemId,
      quantity: "1",
      serials: ["SN-2"],
    });
    await confirmReturn(ctx, supplierReturn.id);

    const returned = await prisma.serialNumber.findFirst({
      where: { tenderItemId: serialItemId, serial: "SN-2" },
    });
    expect(returned!.status).toBe("RETURNED_TO_SUPPLIER");

    // cancelling the return flips the serial back to IN_STOCK
    await cancelReturn(ctx, supplierReturn.id, "Trả nhầm");
    const restored = await prisma.serialNumber.findFirst({
      where: { tenderItemId: serialItemId, serial: "SN-2" },
    });
    expect(restored!.status).toBe("IN_STOCK");

    // serial history recorded
    const serialMovements = await prisma.serialMovement.count({
      where: { serialNumber: { serial: "SN-2", tenderItemId: serialItemId } },
    });
    expect(serialMovements).toBeGreaterThanOrEqual(3); // in stock → returned → in stock
  });

  it("RBAC: PURCHASING cannot confirm receipts (inventory.confirm required)", async () => {
    const { ctx, itemId, orderId, orderLineId } = await setup();

    const { user: purchasingUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["PURCHASING"],
    });
    const purchasingCtx = await buildAuthContext(purchasingUser.id);

    const receipt = await createReceipt(ctx, orderId, {
      receiptDate: "2026-07-05",
    });
    await addReceiptItem(ctx, receipt.id, {
      purchaseOrderItemId: orderLineId,
      tenderItemId: itemId,
      quantity: "1",
    });

    await expect(confirmReceipt(purchasingCtx, receipt.id)).rejects.toThrow(
      AuthorizationError,
    );
  });

  it("receipt lines must match an allocation pair", async () => {
    const { ctx, orderId, orderLineId, serialItemId } = await setup();
    const receipt = await createReceipt(ctx, orderId, {
      receiptDate: "2026-07-05",
    });
    // orderLineId is allocated to itemId, not serialItemId
    await expect(
      addReceiptItem(ctx, receipt.id, {
        purchaseOrderItemId: orderLineId,
        tenderItemId: serialItemId,
        quantity: "1",
      }),
    ).rejects.toThrow(ValidationError);
  });

  it("isolates purchasing data between organizations", async () => {
    const { orderId } = await setup();

    const orgB = await createTestOrganization();
    const { user: userB } = await createTestUser({
      organizationId: orgB.id,
      roleCodes: ["ADMIN"],
    });
    const ctxB = await buildAuthContext(userB.id);

    await expect(
      createReceipt(ctxB, orderId, { receiptDate: "2026-07-05" }),
    ).rejects.toThrow(/không tồn tại/);
  });
});
