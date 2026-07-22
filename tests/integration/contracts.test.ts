import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { InvalidStateError } from "@/lib/errors";
import { createCustomer } from "@/modules/customers/service";
import {
  addTenderItem,
  createTender,
  deleteTenderItem,
  updateTenderItem,
} from "@/modules/tenders/service";
import {
  addAmendmentItem,
  cancelAmendment,
  confirmAmendment,
  confirmContract,
  createAmendment,
  createContract,
  updateContract,
} from "@/modules/contracts/service";
import { getEffectiveItemValues } from "@/modules/contracts/effective";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import type { AuthContext } from "@/modules/permissions/service";

async function setupTenderWithItem(): Promise<{
  ctx: AuthContext;
  tenderId: string;
  itemId: string;
}> {
  const org = await createTestOrganization();
  const { user } = await createTestUser({
    organizationId: org.id,
    roleCodes: ["PROJECT_MANAGER"],
  });
  const ctx = await buildAuthContext(user.id);
  const customer = await createCustomer(ctx, { code: "KH", name: "KH Test" });
  const tender = await createTender(ctx, {
    code: "GT-HD",
    name: "Gói có hợp đồng",
    customerId: customer.id,
  });
  const item = await addTenderItem(ctx, tender.id, {
    itemCode: "HH-001",
    itemName: "Thiết bị A",
    unit: "Cái",
    contractQuantity: "10",
    unitPriceExcludingTax: "1000000",
    taxRate: "10",
  });
  return { ctx, tenderId: tender.id, itemId: item.id };
}

describe("contracts & amendments", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("snapshots contract values from items and freezes items after confirm", async () => {
    const { ctx, tenderId, itemId } = await setupTenderWithItem();

    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-2026/001",
    });
    expect(contract.contractValueExcludingTax.toString()).toBe("10000000");
    expect(contract.contractTaxAmount.toString()).toBe("1000000");
    expect(contract.contractValueIncludingTax.toString()).toBe("11000000");
    expect(contract.status).toBe("DRAFT");

    // items still mutable while contract is DRAFT
    await updateTenderItem(ctx, itemId, {
      itemCode: "HH-001",
      itemName: "Thiết bị A (rev)",
      unit: "Cái",
      contractQuantity: "12",
      unitPriceExcludingTax: "1000000",
      taxRate: "10",
    });

    const confirmed = await confirmContract(ctx, contract.id);
    expect(confirmed.status).toBe("CONFIRMED");
    // value re-snapshotted at confirm: 12 × 1,000,000
    expect(confirmed.contractValueExcludingTax.toString()).toBe("12000000");

    // items now frozen: direct edits / deletes / additions blocked
    await expect(
      updateTenderItem(ctx, itemId, {
        itemCode: "HH-001",
        itemName: "Thử sửa sau xác nhận",
        unit: "Cái",
        contractQuantity: "99",
        unitPriceExcludingTax: "1",
        taxRate: "0",
      }),
    ).rejects.toThrow(InvalidStateError);
    await expect(deleteTenderItem(ctx, itemId)).rejects.toThrow(
      InvalidStateError,
    );
    await expect(
      addTenderItem(ctx, tenderId, {
        itemCode: "HH-002",
        itemName: "Thêm sau xác nhận",
        unit: "Cái",
        contractQuantity: "1",
        unitPriceExcludingTax: "1",
        taxRate: "0",
      }),
    ).rejects.toThrow(InvalidStateError);

    // confirmed contract cannot be edited directly
    await expect(
      updateContract(ctx, contract.id, { contractNumber: "HĐ-SỬA" }),
    ).rejects.toThrow(InvalidStateError);
  });

  it("amendments change effective values while original data stays intact", async () => {
    const { ctx, tenderId, itemId } = await setupTenderWithItem();
    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-PL",
    });
    await confirmContract(ctx, contract.id);

    // amendment: quantity 10 -> 15
    const amendment = await createAmendment(ctx, contract.id, {
      amendmentNumber: "PL-01",
      effectiveDate: "2026-08-01",
    });
    await addAmendmentItem(ctx, amendment.id, {
      tenderItemId: itemId,
      changeType: "QUANTITY",
      afterQuantity: "15",
    });

    // DRAFT amendment has no effect yet
    let effective = await getEffectiveItemValues(ctx, tenderId);
    expect(effective.get(itemId)!.quantity.toString()).toBe("10");

    await confirmAmendment(ctx, amendment.id);

    effective = await getEffectiveItemValues(ctx, tenderId);
    expect(effective.get(itemId)!.quantity.toString()).toBe("15");
    expect(effective.get(itemId)!.amended).toBe(true);

    // original contract data preserved
    const item = await prisma.tenderItem.findUniqueOrThrow({
      where: { id: itemId },
    });
    expect(item.contractQuantity.toString()).toBe("10");

    // before value captured on the amendment line
    const amendmentItem = await prisma.contractAmendmentItem.findFirstOrThrow({
      where: { amendmentId: amendment.id },
    });
    expect(amendmentItem.beforeQuantity!.toString()).toBe("10");
    expect(amendmentItem.afterQuantity!.toString()).toBe("15");

    // reconciliation reflects effective quantity and revenue
    const reconciliation = await getReconciliationTable(ctx, tenderId);
    const row = reconciliation.rows.find((r) => r.itemId === itemId)!;
    expect(row.contractQuantity.toString()).toBe("10");
    expect(row.effectiveQuantity.toString()).toBe("15");
    expect(row.revenueExcludingTax!.toString()).toBe("15000000");
  });

  it("supports model-change amendments and cancel reverts effect", async () => {
    const { ctx, tenderId, itemId } = await setupTenderWithItem();
    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-MODEL",
    });
    await confirmContract(ctx, contract.id);

    const amendment = await createAmendment(ctx, contract.id, {
      amendmentNumber: "PL-MODEL",
      effectiveDate: "2026-09-01",
    });
    await addAmendmentItem(ctx, amendment.id, {
      tenderItemId: itemId,
      changeType: "MODEL",
      afterModel: "Model-XYZ-2026",
    });
    await confirmAmendment(ctx, amendment.id);

    let effective = await getEffectiveItemValues(ctx, tenderId);
    expect(effective.get(itemId)!.model).toBe("Model-XYZ-2026");

    // cancelling the amendment reverses its effect on effective values
    await cancelAmendment(ctx, amendment.id, "Ký nhầm model");
    effective = await getEffectiveItemValues(ctx, tenderId);
    expect(effective.get(itemId)!.model).toBeNull();
    expect(effective.get(itemId)!.amended).toBe(false);
  });

  it("applies multiple confirmed amendments in effective-date order", async () => {
    const { ctx, tenderId, itemId } = await setupTenderWithItem();
    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-MULTI",
    });
    await confirmContract(ctx, contract.id);

    const first = await createAmendment(ctx, contract.id, {
      amendmentNumber: "PL-A",
      effectiveDate: "2026-08-01",
    });
    await addAmendmentItem(ctx, first.id, {
      tenderItemId: itemId,
      changeType: "QUANTITY",
      afterQuantity: "20",
    });
    await confirmAmendment(ctx, first.id);

    const second = await createAmendment(ctx, contract.id, {
      amendmentNumber: "PL-B",
      effectiveDate: "2026-10-01",
    });
    await addAmendmentItem(ctx, second.id, {
      tenderItemId: itemId,
      changeType: "QUANTITY",
      afterQuantity: "18",
    });
    await confirmAmendment(ctx, second.id);

    const effective = await getEffectiveItemValues(ctx, tenderId);
    // later effective date wins
    expect(effective.get(itemId)!.quantity.toString()).toBe("18");

    // the second amendment captured the then-current value (20) as "before"
    const secondItem = await prisma.contractAmendmentItem.findFirstOrThrow({
      where: { amendmentId: second.id },
    });
    expect(secondItem.beforeQuantity!.toString()).toBe("20");
  });

  it("audit log records confirm transitions", async () => {
    const { ctx, tenderId } = await setupTenderWithItem();
    const contract = await createContract(ctx, tenderId, {
      contractNumber: "HĐ-AUDIT",
    });
    await confirmContract(ctx, contract.id);

    const audit = await prisma.auditLog.findFirst({
      where: { action: "contract.confirm", entityId: contract.id },
    });
    expect(audit).not.toBeNull();
    expect(audit!.userId).toBe(ctx.userId);
  });
});
