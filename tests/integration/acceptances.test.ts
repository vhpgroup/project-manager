import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthorizationError, InvalidStateError } from "@/lib/errors";
import {
  addDeliveryItem,
  confirmDeliveryOrder,
  createDeliveryOrder,
} from "@/modules/deliveries/service";
import {
  acceptedByTenderItem,
  addAcceptanceItem,
  cancelAcceptance,
  confirmAcceptance,
  confirmAdjustment,
  createAcceptance,
  createAdjustment,
} from "@/modules/acceptances/service";
import {
  addAmendmentItem,
  confirmAmendment,
  confirmContract,
  createAmendment,
  createContract,
} from "@/modules/contracts/service";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import {
  buildAuthContext,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import { setupStockedTender } from "../helpers/fixtures";
import type { AuthContext } from "@/modules/permissions/service";

async function accept(
  ctx: AuthContext,
  tenderId: string,
  itemId: string,
  quantity: string,
  date: string,
  unitPrice?: string,
) {
  const record = await createAcceptance(ctx, tenderId, {
    acceptanceDate: date,
  });
  await addAcceptanceItem(ctx, record.id, {
    tenderItemId: itemId,
    quantity,
    unitPriceExcludingTax: unitPrice ?? "",
  });
  await confirmAcceptance(ctx, record.id);
  return record;
}

describe("acceptances & adjustments", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("fully delivered but partially accepted — statuses independent, warning raised", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();

    // deliver everything
    const order = await createDeliveryOrder(ctx, tenderId, {
      deliveryDate: "2026-08-01",
    });
    await addDeliveryItem(ctx, order.id, { tenderItemId: itemId, quantity: "10" });
    await confirmDeliveryOrder(ctx, order.id);

    // accept only 6
    await accept(ctx, tenderId, itemId, "6", "2026-08-05");

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.deliveryStatus).toBe("FULLY_DELIVERED");
    expect(row.acceptanceStatus).toBe("PARTIALLY_ACCEPTED");
    expect(row.acceptedQuantity.toString()).toBe("6");
    expect(row.remainingToAccept.toString()).toBe("4");
    expect(row.warnings).toContain("Đã giao nhưng chưa nghiệm thu đủ");
  });

  it("accumulates multiple acceptance records to FULLY_ACCEPTED with correct value", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();

    await accept(ctx, tenderId, itemId, "6", "2026-08-05");
    await accept(ctx, tenderId, itemId, "4", "2026-08-20");

    const accepted = await acceptedByTenderItem(ctx.organizationId, tenderId);
    const aggregate = accepted.get(itemId)!;
    expect(aggregate.quantity.toString()).toBe("10");
    // giá hợp đồng 1,000,000 → giá trị nghiệm thu 10,000,000
    expect(aggregate.valueExcludingTax.toString()).toBe("10000000");

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.acceptanceStatus).toBe("FULLY_ACCEPTED");
    expect(row.acceptedValueExcludingTax!.toString()).toBe("10000000");
  });

  it("defaults the acceptance price to the amended effective price", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();

    // contract + amendment: unit price 1,000,000 -> 1,200,000
    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-GIA",
    });
    await confirmContract(ctx, contract.id);
    const amendment = await createAmendment(ctx, contract.id, {
      amendmentNumber: "PL-GIA",
      effectiveDate: "2026-07-20",
    });
    await addAmendmentItem(ctx, amendment.id, {
      tenderItemId: itemId,
      changeType: "UNIT_PRICE",
      afterUnitPriceExcludingTax: "1200000",
    });
    await confirmAmendment(ctx, amendment.id);

    await accept(ctx, tenderId, itemId, "5", "2026-08-05");

    const accepted = await acceptedByTenderItem(ctx.organizationId, tenderId);
    // 5 × 1,200,000 = 6,000,000 (giá hiệu lực sau phụ lục)
    expect(accepted.get(itemId)!.valueExcludingTax.toString()).toBe("6000000");
  });

  it("negative adjustments reduce accepted quantity and cannot go below zero", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    const record = await accept(ctx, tenderId, itemId, "8", "2026-08-05");

    // điều chỉnh giảm 3
    const adjustment = await createAdjustment(ctx, record.id, {
      tenderItemId: itemId,
      adjustmentDate: "2026-08-10",
      quantityDelta: "-3",
      reason: "3 thiết bị không đạt",
    });
    await confirmAdjustment(ctx, adjustment.id);

    const accepted = await acceptedByTenderItem(ctx.organizationId, tenderId);
    expect(accepted.get(itemId)!.quantity.toString()).toBe("5");
    // value giảm theo giá bình quân: 5 × 1,000,000
    expect(accepted.get(itemId)!.valueExcludingTax.toString()).toBe("5000000");

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.acceptedQuantity.toString()).toBe("5");
    expect(row.acceptanceStatus).toBe("PARTIALLY_ACCEPTED");

    // điều chỉnh giảm quá số hiện có → chặn
    const excessive = await createAdjustment(ctx, record.id, {
      tenderItemId: itemId,
      adjustmentDate: "2026-08-11",
      quantityDelta: "-6", // hiện còn 5
    });
    await expect(confirmAdjustment(ctx, excessive.id)).rejects.toThrow(/âm/);
  });

  it("warns when acceptance exceeds the contract quantity", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    await accept(ctx, tenderId, itemId, "12", "2026-08-05"); // hợp đồng 10

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.warnings).toContain("Nghiệm thu vượt số lượng hợp đồng");
    expect(row.acceptanceStatus).toBe("FULLY_ACCEPTED");
  });

  it("cancelling a record reverses aggregates; blocked while confirmed adjustments exist", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    const record = await accept(ctx, tenderId, itemId, "8", "2026-08-05");

    const adjustment = await createAdjustment(ctx, record.id, {
      tenderItemId: itemId,
      adjustmentDate: "2026-08-10",
      quantityDelta: "-2",
    });
    await confirmAdjustment(ctx, adjustment.id);

    // cancel record while a confirmed adjustment exists → blocked
    await expect(
      cancelAcceptance(ctx, record.id, "Hủy biên bản"),
    ).rejects.toThrow(InvalidStateError);

    // aggregates reflect record + adjustment
    let accepted = await acceptedByTenderItem(ctx.organizationId, tenderId);
    expect(accepted.get(itemId)!.quantity.toString()).toBe("6");

    // cancel the adjustment first, then the record
    const { cancelAdjustment } = await import("@/modules/acceptances/service");
    await cancelAdjustment(ctx, adjustment.id, "Hủy điều chỉnh");
    await cancelAcceptance(ctx, record.id, "Hủy biên bản");

    accepted = await acceptedByTenderItem(ctx.organizationId, tenderId);
    expect(accepted.get(itemId)).toBeUndefined();

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.acceptedQuantity.toString()).toBe("0");
    expect(row.acceptanceStatus).toBe("NOT_ACCEPTED");
  });

  it("RBAC: WAREHOUSE_DELIVERY cannot create or confirm acceptances", async () => {
    const { ctx, tenderId } = await setupStockedTender();
    const { user } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["WAREHOUSE_DELIVERY"],
    });
    const warehouseCtx = await buildAuthContext(user.id);

    await expect(
      createAcceptance(warehouseCtx, tenderId, {
        acceptanceDate: "2026-08-01",
      }),
    ).rejects.toThrow(AuthorizationError);
  });
});
