import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { AuthorizationError, InvalidStateError } from "@/lib/errors";
import {
  addDeliveryItem,
  cancelDeliveryOrder,
  confirmDeliveryOrder,
  createDeliveryOrder,
} from "@/modules/deliveries/service";
import {
  addCustomerReturnItem,
  cancelCustomerReturn,
  confirmCustomerReturn,
  createCustomerReturn,
} from "@/modules/deliveries/customer-return-service";
import {
  createContract,
  confirmContract,
  createAmendment,
  addAmendmentItem,
  confirmAmendment,
} from "@/modules/contracts/service";
import {
  netDelivered,
  onHand,
  quantitySummaryForItem,
} from "@/modules/inventory/stock";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import {
  buildAuthContext,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import { setupStockedTender, FIXTURE_SERIALS } from "../helpers/fixtures";
import type { AuthContext } from "@/modules/permissions/service";

async function deliver(
  ctx: AuthContext,
  tenderId: string,
  itemId: string,
  quantity: string,
  date: string,
  serials?: string[],
) {
  const order = await createDeliveryOrder(ctx, tenderId, {
    deliveryDate: date,
  });
  await addDeliveryItem(ctx, order.id, {
    tenderItemId: itemId,
    quantity,
    serials,
  });
  await confirmDeliveryOrder(ctx, order.id);
  return order;
}

describe("deliveries, customer returns & recalls", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("delivers in multiple shipments and reaches FULLY_DELIVERED", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();

    await deliver(ctx, tenderId, itemId, "4", "2026-08-01");

    let reconciliation = await getReconciliationTable(ctx, tenderId);
    let row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.netDeliveredQuantity.toString()).toBe("4");
    expect(row.deliveryStatus).toBe("PARTIALLY_DELIVERED");
    expect(row.onHandQuantity.toString()).toBe("6");

    await deliver(ctx, tenderId, itemId, "6", "2026-08-10");

    reconciliation = await getReconciliationTable(ctx, tenderId);
    row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.netDeliveredQuantity.toString()).toBe("10");
    expect(row.deliveryStatus).toBe("FULLY_DELIVERED");
    expect(row.onHandQuantity.toString()).toBe("0");
    expect(row.remainingToDeliver.toString()).toBe("0");

    const movements = await prisma.itemMovement.count({
      where: {
        tenderItemId: itemId,
        movementType: "CUSTOMER_DELIVERY",
        status: "CONFIRMED",
      },
    });
    expect(movements).toBe(2);
  });

  it("blocks delivering more than the on-hand quantity", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    await deliver(ctx, tenderId, itemId, "8", "2026-08-01");

    const order = await createDeliveryOrder(ctx, tenderId, {
      deliveryDate: "2026-08-05",
    });
    await addDeliveryItem(ctx, order.id, {
      tenderItemId: itemId,
      quantity: "3", // chỉ còn giữ 2
    });
    await expect(confirmDeliveryOrder(ctx, order.id)).rejects.toThrow(
      /Giao vượt số hàng đang giữ/,
    );
  });

  it("warns when delivery exceeds the effective contract quantity (after a reducing amendment)", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();

    // Contract confirmed, then an amendment reduces the quantity 10 -> 8.
    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-GIAM",
    });
    await confirmContract(ctx, contract.id);
    const amendment = await createAmendment(ctx, contract.id, {
      amendmentNumber: "PL-GIAM",
      effectiveDate: "2026-07-15",
    });
    await addAmendmentItem(ctx, amendment.id, {
      tenderItemId: itemId,
      changeType: "QUANTITY",
      afterQuantity: "8",
    });
    await confirmAmendment(ctx, amendment.id);

    // On hand is 10 — delivering 9 exceeds the effective 8 but not the stock.
    await deliver(ctx, tenderId, itemId, "9", "2026-08-01");

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.effectiveQuantity.toString()).toBe("8");
    expect(row.netDeliveredQuantity.toString()).toBe("9");
    expect(row.warnings).toContain("Giao vượt số lượng hợp đồng");
    expect(row.deliveryStatus).toBe("FULLY_DELIVERED");
  });

  it("customer returns part of the goods; stock and status reverse correctly", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    await deliver(ctx, tenderId, itemId, "10", "2026-08-01");

    const customerReturn = await createCustomerReturn(ctx, tenderId, {
      returnType: "RETURN",
      returnDate: "2026-08-15",
      reason: "3 chiếc sai cấu hình",
    });
    await addCustomerReturnItem(ctx, customerReturn.id, {
      tenderItemId: itemId,
      quantity: "3",
    });
    await confirmCustomerReturn(ctx, customerReturn.id);

    const summary = await quantitySummaryForItem(ctx.organizationId, itemId);
    expect(summary.delivered.toString()).toBe("10");
    expect(summary.customerReturned.toString()).toBe("3");
    expect(netDelivered(summary).toString()).toBe("7");
    expect(onHand(summary).toString()).toBe("3"); // hàng trả về lại kho gói

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.netDeliveredQuantity.toString()).toBe("7");
    expect(row.deliveryStatus).toBe("PARTIALLY_DELIVERED");

    // returning more than net delivered is blocked
    const excessive = await createCustomerReturn(ctx, tenderId, {
      returnType: "RETURN",
      returnDate: "2026-08-16",
    });
    await addCustomerReturnItem(ctx, excessive.id, {
      tenderItemId: itemId,
      quantity: "8", // chỉ còn 7 giao ròng
    });
    await expect(confirmCustomerReturn(ctx, excessive.id)).rejects.toThrow(
      /vượt số đã giao/,
    );
  });

  it("recalls write RECALL movements", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    await deliver(ctx, tenderId, itemId, "5", "2026-08-01");

    const recall = await createCustomerReturn(ctx, tenderId, {
      returnType: "RECALL",
      returnDate: "2026-08-20",
      reason: "Thu hồi lô lỗi",
    });
    await addCustomerReturnItem(ctx, recall.id, {
      tenderItemId: itemId,
      quantity: "2",
    });
    await confirmCustomerReturn(ctx, recall.id);

    const movements = await prisma.itemMovement.findMany({
      where: { tenderItemId: itemId, movementType: "RECALL", status: "CONFIRMED" },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]!.quantity.toString()).toBe("2");

    const summary = await quantitySummaryForItem(ctx.organizationId, itemId);
    expect(netDelivered(summary).toString()).toBe("3"); // 5 − 2
  });

  it("tracks serials through deliver → customer return → cancel return", async () => {
    const { ctx, tenderId, serialItemId } = await setupStockedTender();

    await deliver(ctx, tenderId, serialItemId, "2", "2026-08-01", [
      "SN-1",
      "SN-2",
    ]);

    const serials = await prisma.serialNumber.findMany({
      where: { tenderItemId: serialItemId },
      orderBy: { serial: "asc" },
    });
    expect(serials.map((row) => [row.serial, row.status])).toEqual([
      ["SN-1", "DELIVERED"],
      ["SN-2", "DELIVERED"],
      ["SN-3", "IN_STOCK"],
    ]);

    // customer returns SN-2
    const customerReturn = await createCustomerReturn(ctx, tenderId, {
      returnType: "RETURN",
      returnDate: "2026-08-10",
    });
    await addCustomerReturnItem(ctx, customerReturn.id, {
      tenderItemId: serialItemId,
      quantity: "1",
      serials: ["SN-2"],
    });
    await confirmCustomerReturn(ctx, customerReturn.id);

    let sn2 = await prisma.serialNumber.findFirst({
      where: { tenderItemId: serialItemId, serial: "SN-2" },
    });
    expect(sn2!.status).toBe("CUSTOMER_RETURNED");

    // cancelling the return puts the serial back to DELIVERED
    await cancelCustomerReturn(ctx, customerReturn.id, "Nhập nhầm");
    sn2 = await prisma.serialNumber.findFirst({
      where: { tenderItemId: serialItemId, serial: "SN-2" },
    });
    expect(sn2!.status).toBe("DELIVERED");
  });

  it("cancelling a delivery reverses movements and serials; blocked when returns exist", async () => {
    const { ctx, tenderId, itemId, serialItemId } = await setupStockedTender();

    const order = await deliver(
      ctx,
      tenderId,
      serialItemId,
      "3",
      "2026-08-01",
      FIXTURE_SERIALS,
    );
    await cancelDeliveryOrder(ctx, order.id, "Giao nhầm địa điểm");

    const movements = await prisma.itemMovement.findMany({
      where: { sourceDocumentId: order.id },
    });
    expect(movements.every((row) => row.status === "CANCELLED")).toBe(true);

    const serials = await prisma.serialNumber.findMany({
      where: { tenderItemId: serialItemId },
    });
    expect(serials.every((row) => row.status === "IN_STOCK")).toBe(true);

    // deliver again then partially return — now cancel must be blocked
    const secondOrder = await deliver(ctx, tenderId, itemId, "5", "2026-08-05");
    const customerReturn = await createCustomerReturn(ctx, tenderId, {
      returnType: "RETURN",
      returnDate: "2026-08-10",
    });
    await addCustomerReturnItem(ctx, customerReturn.id, {
      tenderItemId: itemId,
      quantity: "4",
    });
    await confirmCustomerReturn(ctx, customerReturn.id);

    await expect(
      cancelDeliveryOrder(ctx, secondOrder.id, "Thử hủy"),
    ).rejects.toThrow(InvalidStateError);
  });

  it("RBAC: PURCHASING cannot create delivery orders", async () => {
    const { ctx, tenderId } = await setupStockedTender();
    const { user } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["PURCHASING"],
    });
    const purchasingCtx = await buildAuthContext(user.id);

    await expect(
      createDeliveryOrder(purchasingCtx, tenderId, {
        deliveryDate: "2026-08-01",
      }),
    ).rejects.toThrow(AuthorizationError);
  });
});
