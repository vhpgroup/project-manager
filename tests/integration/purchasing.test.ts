import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthorizationError, ValidationError } from "@/lib/errors";
import { createCustomer } from "@/modules/customers/service";
import { createSupplier } from "@/modules/suppliers/service";
import { addTenderItem, createTender } from "@/modules/tenders/service";
import {
  addOrderItem,
  confirmOrder,
  createOrder,
  orderedByTenderItem,
  setAllocations,
} from "@/modules/purchasing/order-service";
import {
  addPlanItem,
  confirmPlan,
  createPlan,
} from "@/modules/purchasing/plan-service";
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
  ctx: AuthContext; // ADMIN (đủ mọi quyền để dựng ngữ cảnh)
  tenderId: string;
  itemAId: string;
  itemBId: string;
  supplier1Id: string;
  supplier2Id: string;
}

async function setup(): Promise<Setup> {
  const org = await createTestOrganization();
  const { user } = await createTestUser({
    organizationId: org.id,
    roleCodes: ["ADMIN"],
  });
  const ctx = await buildAuthContext(user.id);
  const customer = await createCustomer(ctx, { code: "KH", name: "KH Mua" });
  const tender = await createTender(ctx, {
    code: "GT-MUA",
    name: "Gói mua hàng",
    customerId: customer.id,
  });
  const itemA = await addTenderItem(ctx, tender.id, {
    itemCode: "HH-A",
    itemName: "Thiết bị A",
    unit: "Cái",
    contractQuantity: "10",
    unitPriceExcludingTax: "2000000",
    taxRate: "10",
  });
  const itemB = await addTenderItem(ctx, tender.id, {
    itemCode: "HH-B",
    itemName: "Thiết bị B",
    unit: "Cái",
    contractQuantity: "6",
    unitPriceExcludingTax: "5000000",
    taxRate: "8",
  });
  const supplier1 = await createSupplier(ctx, { code: "NCC1", name: "NCC Một" });
  const supplier2 = await createSupplier(ctx, { code: "NCC2", name: "NCC Hai" });
  return {
    ctx,
    tenderId: tender.id,
    itemAId: itemA.id,
    itemBId: itemB.id,
    supplier1Id: supplier1.id,
    supplier2Id: supplier2.id,
  };
}

describe("purchase orders & allocations", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("one tender item sourced from two suppliers accumulates ordered qty and committed cost", async () => {
    const { ctx, tenderId, itemAId, supplier1Id, supplier2Id } = await setup();

    // PO1 from supplier 1: 6 units @ 1,500,000
    const po1 = await createOrder(ctx, {
      supplierId: supplier1Id,
      orderDate: "2026-07-01",
    });
    const po1Item = await addOrderItem(ctx, po1.id, {
      itemName: "Thiết bị A (NCC1)",
      unit: "Cái",
      quantity: "6",
      unitPriceExcludingTax: "1500000",
      taxRate: "10",
    });
    await setAllocations(ctx, po1Item.id, {
      allocations: [{ tenderItemId: itemAId, quantity: "6" }],
    });
    await confirmOrder(ctx, po1.id);

    // PO2 from supplier 2: 4 units @ 1,600,000
    const po2 = await createOrder(ctx, {
      supplierId: supplier2Id,
      orderDate: "2026-07-02",
    });
    const po2Item = await addOrderItem(ctx, po2.id, {
      itemName: "Thiết bị A (NCC2)",
      unit: "Cái",
      quantity: "4",
      unitPriceExcludingTax: "1600000",
      taxRate: "10",
    });
    await setAllocations(ctx, po2Item.id, {
      allocations: [{ tenderItemId: itemAId, quantity: "4" }],
    });
    await confirmOrder(ctx, po2.id);

    const ordered = await orderedByTenderItem(ctx.organizationId, tenderId);
    const aggregate = ordered.get(itemAId)!;
    expect(aggregate.orderedQuantity.toString()).toBe("10");
    // committed = 6×1.5M + 4×1.6M = 15,400,000
    expect(aggregate.committedCost.toString()).toBe("15400000");

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemAId)!;
    expect(row.orderedQuantity.toString()).toBe("10");
    expect(row.purchasingStatus).toBe("FULLY_ORDERED");
    expect(row.committedCost!.toString()).toBe("15400000");
  });

  it("splits one PO line across two tender items and blocks over-allocation", async () => {
    const { ctx, itemAId, itemBId, supplier1Id, tenderId } = await setup();

    const po = await createOrder(ctx, {
      supplierId: supplier1Id,
      orderDate: "2026-07-01",
    });
    const line = await addOrderItem(ctx, po.id, {
      itemName: "Lô hàng gộp",
      unit: "Cái",
      quantity: "10",
      unitPriceExcludingTax: "1000000",
      taxRate: "10",
    });

    // over-allocation: 7 + 5 = 12 > 10
    await expect(
      setAllocations(ctx, line.id, {
        allocations: [
          { tenderItemId: itemAId, quantity: "7" },
          { tenderItemId: itemBId, quantity: "5" },
        ],
      }),
    ).rejects.toThrow(/vượt số lượng dòng mua/);

    // valid split
    await setAllocations(ctx, line.id, {
      allocations: [
        { tenderItemId: itemAId, quantity: "7" },
        { tenderItemId: itemBId, quantity: "3" },
      ],
    });
    await confirmOrder(ctx, po.id);

    const ordered = await orderedByTenderItem(ctx.organizationId, tenderId);
    expect(ordered.get(itemAId)!.orderedQuantity.toString()).toBe("7");
    expect(ordered.get(itemBId)!.orderedQuantity.toString()).toBe("3");
  });

  it("committed cost above planned cost raises a reconciliation warning", async () => {
    const { ctx, tenderId, itemAId, supplier1Id } = await setup();

    // plan: 10 units @ 1,400,000 = 14,000,000 planned
    const plan = await createPlan(ctx, tenderId, {});
    await addPlanItem(ctx, plan.id, {
      tenderItemId: itemAId,
      plannedQuantity: "10",
      plannedUnitPriceExcludingTax: "1400000",
    });
    await confirmPlan(ctx, plan.id);

    // PO: 10 units @ 1,600,000 = 16,000,000 committed > planned
    const po = await createOrder(ctx, {
      supplierId: supplier1Id,
      orderDate: "2026-07-01",
    });
    const line = await addOrderItem(ctx, po.id, {
      itemName: "Thiết bị A",
      unit: "Cái",
      quantity: "10",
      unitPriceExcludingTax: "1600000",
      taxRate: "10",
    });
    await setAllocations(ctx, line.id, {
      allocations: [{ tenderItemId: itemAId, quantity: "10" }],
    });
    await confirmOrder(ctx, po.id);

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemAId)!;
    expect(row.plannedCost!.toString()).toBe("14000000");
    expect(row.committedCost!.toString()).toBe("16000000");
    expect(row.warnings).toContain("Giá vốn cam kết vượt kế hoạch");
  });

  it("DRAFT purchase orders do not count toward ordered quantities", async () => {
    const { ctx, tenderId, itemAId, supplier1Id } = await setup();

    const po = await createOrder(ctx, {
      supplierId: supplier1Id,
      orderDate: "2026-07-01",
    });
    const line = await addOrderItem(ctx, po.id, {
      itemName: "Thiết bị A",
      unit: "Cái",
      quantity: "5",
      unitPriceExcludingTax: "1000000",
      taxRate: "10",
    });
    await setAllocations(ctx, line.id, {
      allocations: [{ tenderItemId: itemAId, quantity: "5" }],
    });
    // NOT confirmed

    const ordered = await orderedByTenderItem(ctx.organizationId, tenderId);
    expect(ordered.get(itemAId)).toBeUndefined();

    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemAId)!;
    expect(row.purchasingStatus).toBe("NOT_ORDERED");
  });

  it("RBAC: WAREHOUSE_DELIVERY cannot create purchase orders; VIEWER sees no cost columns", async () => {
    const { ctx, tenderId, supplier1Id } = await setup();
    const org = ctx.organizationId;

    const { user: warehouseUser } = await createTestUser({
      organizationId: org,
      roleCodes: ["WAREHOUSE_DELIVERY"],
    });
    const warehouseCtx = await buildAuthContext(warehouseUser.id);
    await expect(
      createOrder(warehouseCtx, {
        supplierId: supplier1Id,
        orderDate: "2026-07-01",
      }),
    ).rejects.toThrow(AuthorizationError);

    const { user: viewerUser } = await createTestUser({
      organizationId: org,
      roleCodes: ["VIEWER"],
    });
    const viewerCtx = await buildAuthContext(viewerUser.id);
    const reconciliation = await getReconciliationTable(viewerCtx, tenderId);
    expect(reconciliation.includesCost).toBe(false);
    for (const row of reconciliation.rows) {
      expect(row.plannedCost).toBeNull();
      expect(row.committedCost).toBeNull();
      expect(row.committedUnitCost).toBeNull();
    }
  });

  it("requires at least one line before confirming an order", async () => {
    const { ctx, supplier1Id } = await setup();
    const po = await createOrder(ctx, {
      supplierId: supplier1Id,
      orderDate: "2026-07-01",
    });
    await expect(confirmOrder(ctx, po.id)).rejects.toThrow(ValidationError);
  });
});
