import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AuthorizationError,
  ConflictError,
  InvalidStateError,
  NotFoundError,
} from "@/lib/errors";
import { cancelContract, confirmContract, createContract } from "@/modules/contracts/service";
import { createCustomer } from "@/modules/customers/service";
import { addPlanItem, createPlan } from "@/modules/purchasing/plan-service";
import { createSupplier } from "@/modules/suppliers/service";
import {
  addTenderItem,
  addTenderLot,
  createTender,
  deleteTenderItem,
  getTenderById,
  listTenderItems,
  listTenders,
  setTenderStatus,
  updateTenderItem,
} from "@/modules/tenders/service";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import type { AuthContext } from "@/modules/permissions/service";

async function setupOrgWithPm(): Promise<{
  orgId: string;
  pmCtx: AuthContext;
  customerId: string;
}> {
  const org = await createTestOrganization();
  const { user } = await createTestUser({
    organizationId: org.id,
    roleCodes: ["PROJECT_MANAGER"],
  });
  const pmCtx = await buildAuthContext(user.id);
  const customer = await createCustomer(pmCtx, {
    code: "KH-01",
    name: "Bệnh viện Kiểm Thử",
  });
  return { orgId: org.id, pmCtx, customerId: customer.id };
}

describe("tender management", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("creates a tender with items and computes VAT fields server-side", async () => {
    const { pmCtx, customerId } = await setupOrgWithPm();

    const tender = await createTender(pmCtx, {
      code: "GT-2026-001",
      name: "Cung cấp thiết bị",
      customerId,
    });

    const lot = await addTenderLot(pmCtx, tender.id, {
      code: "LO-1",
      name: "Lô thiết bị chính",
    });

    const item = await addTenderItem(pmCtx, tender.id, {
      tenderLotId: lot.id,
      itemCode: "HH-001",
      itemName: "Máy siêu âm",
      unit: "Cái",
      contractQuantity: "2",
      unitPriceExcludingTax: "500000000",
      taxRate: "8",
    });

    // taxAmount = 2 × 500,000,000 × 8% = 80,000,000 (line level)
    expect(item.taxAmount.toString()).toBe("80000000");
    expect(item.unitPriceIncludingTax.toString()).toBe("540000000");

    const reconciliation = await getReconciliationTable(pmCtx, tender.id);
    expect(reconciliation.rows).toHaveLength(1);
    expect(reconciliation.totals.totalRevenueExcludingTax!.toString()).toBe(
      "1000000000",
    );
    expect(reconciliation.totals.totalRevenueIncludingTax!.toString()).toBe(
      "1080000000",
    );
  });

  it("rejects duplicate tender codes and item codes within scope", async () => {
    const { pmCtx, customerId } = await setupOrgWithPm();
    await createTender(pmCtx, { code: "GT-DUP", name: "Gói 1", customerId });
    await expect(
      createTender(pmCtx, { code: "GT-DUP", name: "Gói 2", customerId }),
    ).rejects.toThrow(ConflictError);

    const tender = await createTender(pmCtx, {
      code: "GT-2",
      name: "Gói 2",
      customerId,
    });
    await addTenderItem(pmCtx, tender.id, {
      itemCode: "HH-1",
      itemName: "A",
      unit: "Cái",
      contractQuantity: "1",
      unitPriceExcludingTax: "100",
      taxRate: "10",
    });
    await expect(
      addTenderItem(pmCtx, tender.id, {
        itemCode: "HH-1",
        itemName: "B",
        unit: "Cái",
        contractQuantity: "1",
        unitPriceExcludingTax: "100",
        taxRate: "10",
      }),
    ).rejects.toThrow(ConflictError);
  });

  it("rejects an inclusive unit price that contradicts the tax rate", async () => {
    const { pmCtx, customerId } = await setupOrgWithPm();
    const tender = await createTender(pmCtx, {
      code: "GT-3",
      name: "Gói 3",
      customerId,
    });
    await expect(
      addTenderItem(pmCtx, tender.id, {
        itemCode: "HH-X",
        itemName: "X",
        unit: "Cái",
        contractQuantity: "1",
        unitPriceExcludingTax: "1000000",
        taxRate: "10",
        unitPriceIncludingTax: "1200000", // đúng phải là 1,100,000
      }),
    ).rejects.toThrow(/không khớp/);
  });

  it("denies tender.write to roles without it (PURCHASING)", async () => {
    const { pmCtx, customerId, orgId } = await setupOrgWithPm();
    const tender = await createTender(pmCtx, {
      code: "GT-4",
      name: "Gói 4",
      customerId,
    });

    const { user: purchasingUser } = await createTestUser({
      organizationId: orgId,
      roleCodes: ["PURCHASING"],
    });
    const purchasingCtx = await buildAuthContext(purchasingUser.id);

    // read OK
    const found = await getTenderById(purchasingCtx, tender.id);
    expect(found.id).toBe(tender.id);
    // write denied
    await expect(
      addTenderItem(purchasingCtx, tender.id, {
        itemCode: "HH-NEW",
        itemName: "N",
        unit: "Cái",
        contractQuantity: "1",
        unitPriceExcludingTax: "100",
        taxRate: "10",
      }),
    ).rejects.toThrow(AuthorizationError);
  });

  it("isolates tenders between organizations (even by direct ID)", async () => {
    const { pmCtx, customerId } = await setupOrgWithPm();
    const tender = await createTender(pmCtx, {
      code: "GT-ORG-A",
      name: "Gói của org A",
      customerId,
    });

    const orgB = await createTestOrganization();
    const { user: userB } = await createTestUser({
      organizationId: orgB.id,
      roleCodes: ["ADMIN"],
    });
    const ctxB = await buildAuthContext(userB.id);

    await expect(getTenderById(ctxB, tender.id)).rejects.toThrow(NotFoundError);
    const listB = await listTenders(ctxB);
    expect(listB.total).toBe(0);

    await expect(
      updateTenderItem(ctxB, "nonexistent-item", {
        itemCode: "X",
        itemName: "X",
        unit: "C",
        contractQuantity: "1",
        unitPriceExcludingTax: "1",
        taxRate: "0",
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it("filters and paginates the tender list", async () => {
    const { pmCtx, customerId } = await setupOrgWithPm();
    for (let index = 1; index <= 5; index += 1) {
      await createTender(pmCtx, {
        code: `GT-LIST-${index}`,
        name: index % 2 === 0 ? `Gói máy tính ${index}` : `Gói thiết bị y tế ${index}`,
        customerId,
      });
    }

    const search = await listTenders(pmCtx, { search: "máy tính" });
    expect(search.total).toBe(2);

    const paged = await listTenders(pmCtx, { page: 2, pageSize: 2 });
    expect(paged.tenders).toHaveLength(2);
    expect(paged.total).toBe(5);
  });

  it("enforces the tender status state machine (CANCELLED is terminal)", async () => {
    const { pmCtx, customerId } = await setupOrgWithPm();
    const tender = await createTender(pmCtx, {
      code: "GT-STATE",
      name: "Gói kiểm thử trạng thái",
      customerId,
    });

    // ACTIVE → COMPLETED → ACTIVE (reopen) are legal
    await setTenderStatus(pmCtx, tender.id, "COMPLETED");
    await setTenderStatus(pmCtx, tender.id, "ACTIVE");

    // COMPLETED → CANCELLED is not a legal transition
    await setTenderStatus(pmCtx, tender.id, "COMPLETED");
    await expect(
      setTenderStatus(pmCtx, tender.id, "CANCELLED"),
    ).rejects.toThrow(InvalidStateError);

    // ACTIVE → CANCELLED is legal…
    await setTenderStatus(pmCtx, tender.id, "ACTIVE");
    await setTenderStatus(pmCtx, tender.id, "CANCELLED");

    // …but CANCELLED never comes back
    await expect(setTenderStatus(pmCtx, tender.id, "ACTIVE")).rejects.toThrow(
      InvalidStateError,
    );
    await expect(
      setTenderStatus(pmCtx, tender.id, "COMPLETED"),
    ).rejects.toThrow(InvalidStateError);

    const reloaded = await getTenderById(pmCtx, tender.id);
    expect(reloaded.status).toBe("CANCELLED");
  });

  it("blocks cancelling a tender while a contract is CONFIRMED", async () => {
    const { pmCtx, customerId } = await setupOrgWithPm();
    const tender = await createTender(pmCtx, {
      code: "GT-HUY-HD",
      name: "Gói có hợp đồng hiệu lực",
      customerId,
    });
    await addTenderItem(pmCtx, tender.id, {
      itemCode: "HH-01",
      itemName: "Thiết bị",
      unit: "Cái",
      contractQuantity: "1",
      unitPriceExcludingTax: "1000000",
      taxRate: "10",
    });
    const contract = await createContract(pmCtx, tender.id, {
      contractNumber: "HĐ-2026/GUARD",
    });
    await confirmContract(pmCtx, contract.id);

    await expect(
      setTenderStatus(pmCtx, tender.id, "CANCELLED"),
    ).rejects.toThrow(InvalidStateError);

    // after the contract is cancelled, the tender can be cancelled
    await cancelContract(pmCtx, contract.id, "Kiểm thử hủy gói");
    await setTenderStatus(pmCtx, tender.id, "CANCELLED");
    const reloaded = await getTenderById(pmCtx, tender.id);
    expect(reloaded.status).toBe("CANCELLED");
  });

  it("blocks deleting an item that has purchasing activity", async () => {
    const { orgId, pmCtx, customerId } = await setupOrgWithPm();
    const tender = await createTender(pmCtx, {
      code: "GT-XOA-HH",
      name: "Gói kiểm thử xóa hàng hóa",
      customerId,
    });
    const busy = await addTenderItem(pmCtx, tender.id, {
      itemCode: "HH-BUSY",
      itemName: "Hàng đã lên kế hoạch mua",
      unit: "Cái",
      contractQuantity: "5",
      unitPriceExcludingTax: "2000000",
      taxRate: "10",
    });
    const idle = await addTenderItem(pmCtx, tender.id, {
      itemCode: "HH-IDLE",
      itemName: "Hàng chưa có hoạt động",
      unit: "Cái",
      contractQuantity: "3",
      unitPriceExcludingTax: "500000",
      taxRate: "8",
    });

    // purchasing user (same org) references the item in a purchase plan —
    // no contract exists, so the old amendment-only check missed this
    const { user: buyer } = await createTestUser({
      organizationId: orgId,
      roleCodes: ["PURCHASING"],
    });
    const buyerCtx = await buildAuthContext(buyer.id);
    const supplier = await createSupplier(buyerCtx, {
      code: "NCC-XOA",
      name: "NCC kiểm thử",
    });
    const plan = await createPlan(buyerCtx, tender.id, {});
    await addPlanItem(buyerCtx, plan.id, {
      tenderItemId: busy.id,
      supplierId: supplier.id,
      plannedQuantity: "5",
      plannedUnitPriceExcludingTax: "1800000",
    });

    await expect(deleteTenderItem(pmCtx, busy.id)).rejects.toThrow(
      InvalidStateError,
    );

    // an untouched item still deletes cleanly
    await deleteTenderItem(pmCtx, idle.id);
    const remaining = await listTenderItems(pmCtx, tender.id);
    expect(remaining.map((item) => item.itemCode)).toEqual(["HH-BUSY"]);
  });
});
