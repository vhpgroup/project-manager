import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { AuthorizationError, ValidationError } from "@/lib/errors";
import { sumDecimals } from "@/lib/decimal";
import {
  cancelDirectCost,
  confirmDirectCost,
  createCostCategory,
  createDirectCost,
  directCostByTenderItem,
  setManualAllocations,
  totalDirectCost,
} from "@/modules/costs/service";
import {
  buildAuthContext,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";
import { setupStockedTender } from "../helpers/fixtures";
import type { AuthContext } from "@/modules/permissions/service";

async function createCategory(ctx: AuthContext) {
  return createCostCategory(ctx, {
    code: "VAN_CHUYEN",
    name: "Vận chuyển & lắp đặt",
  });
}

describe("direct costs & allocations", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("BY_VALUE allocates by effective line values and sums exactly", async () => {
    const { ctx, tenderId, itemId, serialItemId } = await setupStockedTender();
    const category = await createCategory(ctx);

    // item: 10 × 1,000,000 = 10,000,000; serial: 3 × 50,000,000 = 150,000,000
    // → weights 10M : 150M (1:15)
    const cost = await createDirectCost(ctx, tenderId, {
      costCategoryId: category.id,
      description: "Vận chuyển toàn gói",
      costDate: "2026-07-01",
      amount: "16000000",
      allocationMethod: "BY_VALUE",
    });
    await confirmDirectCost(ctx, cost.id);

    const byItem = await directCostByTenderItem(ctx.organizationId, tenderId);
    expect(byItem.get(itemId)!.toString()).toBe("1000000"); // 16M × 10/160
    expect(byItem.get(serialItemId)!.toString()).toBe("15000000");
    expect((await totalDirectCost(ctx.organizationId, tenderId)).toString()).toBe(
      "16000000",
    );
  });

  it("BY_QUANTITY allocates by effective quantities with exact rounding", async () => {
    const { ctx, tenderId, itemId, serialItemId } = await setupStockedTender();
    const category = await createCategory(ctx);

    // quantities 10 : 3 — 1,000,000 × 10/13 = 769,230.77; remainder on last
    const cost = await createDirectCost(ctx, tenderId, {
      costCategoryId: category.id,
      description: "Bốc xếp",
      costDate: "2026-07-01",
      amount: "1000000",
      allocationMethod: "BY_QUANTITY",
    });
    await confirmDirectCost(ctx, cost.id);

    const byItem = await directCostByTenderItem(ctx.organizationId, tenderId);
    const total = sumDecimals([
      byItem.get(itemId)!,
      byItem.get(serialItemId)!,
    ]);
    expect(total.toString()).toBe("1000000"); // tổng khớp tuyệt đối
    expect(byItem.get(itemId)!.toString()).toBe("769230.77");
    expect(byItem.get(serialItemId)!.toString()).toBe("230769.23");
  });

  it("non-deductible VAT joins the cost; scope=item allocates 100% to it", async () => {
    const { ctx, tenderId, itemId } = await setupStockedTender();
    const category = await createCategory(ctx);

    const cost = await createDirectCost(ctx, tenderId, {
      costCategoryId: category.id,
      description: "Chi phí tiếp khách (VAT không khấu trừ)",
      costDate: "2026-07-02",
      amount: "5000000",
      vatAmount: "500000",
      vatDeductible: "", // unchecked → false
      allocationMethod: "BY_VALUE",
      tenderItemId: itemId, // phạm vi: 1 dòng
    });
    await confirmDirectCost(ctx, cost.id);

    const byItem = await directCostByTenderItem(ctx.organizationId, tenderId);
    expect(byItem.get(itemId)!.toString()).toBe("5500000"); // 5M + 0.5M VAT
    expect(byItem.size).toBe(1);
  });

  it("MANUAL requires allocations summing exactly to the effective amount", async () => {
    const { ctx, tenderId, itemId, serialItemId } = await setupStockedTender();
    const category = await createCategory(ctx);

    const cost = await createDirectCost(ctx, tenderId, {
      costCategoryId: category.id,
      description: "Chi phí nhân công",
      costDate: "2026-07-03",
      amount: "3000000",
      allocationMethod: "MANUAL",
    });

    // chưa nhập phân bổ → chặn
    await expect(confirmDirectCost(ctx, cost.id)).rejects.toThrow(
      /cần nhập phân bổ/,
    );

    // tổng lệch → chặn
    await setManualAllocations(ctx, cost.id, {
      allocations: [
        { tenderItemId: itemId, amount: "1000000" },
        { tenderItemId: serialItemId, amount: "1500000" },
      ],
    });
    await expect(confirmDirectCost(ctx, cost.id)).rejects.toThrow(
      /phải bằng đúng chi phí hiệu dụng/,
    );

    // đúng tổng → OK
    await setManualAllocations(ctx, cost.id, {
      allocations: [
        { tenderItemId: itemId, amount: "1000000" },
        { tenderItemId: serialItemId, amount: "2000000" },
      ],
    });
    await confirmDirectCost(ctx, cost.id);

    const byItem = await directCostByTenderItem(ctx.organizationId, tenderId);
    expect(byItem.get(itemId)!.toString()).toBe("1000000");
    expect(byItem.get(serialItemId)!.toString()).toBe("2000000");
  });

  it("cancelled costs drop out of aggregates (reversal)", async () => {
    const { ctx, tenderId } = await setupStockedTender();
    const category = await createCategory(ctx);

    const cost = await createDirectCost(ctx, tenderId, {
      costCategoryId: category.id,
      description: "Chi phí nhập nhầm",
      costDate: "2026-07-04",
      amount: "9999999",
      allocationMethod: "BY_VALUE",
    });
    await confirmDirectCost(ctx, cost.id);
    expect(
      (await totalDirectCost(ctx.organizationId, tenderId)).toString(),
    ).toBe("9999999");

    await cancelDirectCost(ctx, cost.id, "Nhập nhầm số tiền");
    expect(
      (await totalDirectCost(ctx.organizationId, tenderId)).toString(),
    ).toBe("0");

    // bản ghi vẫn còn để truy vết
    const kept = await prisma.directCost.findFirst({ where: { id: cost.id } });
    expect(kept!.status).toBe("CANCELLED");
  });

  it("RBAC: PROJECT_MANAGER cannot create costs; VIEWER cannot read them", async () => {
    const { ctx, tenderId } = await setupStockedTender();
    const category = await createCategory(ctx);

    const { user: pmUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["PROJECT_MANAGER"],
    });
    const pmCtx = await buildAuthContext(pmUser.id);
    await expect(
      createDirectCost(pmCtx, tenderId, {
        costCategoryId: category.id,
        description: "x",
        costDate: "2026-07-01",
        amount: "1",
        allocationMethod: "BY_VALUE",
      }),
    ).rejects.toThrow(AuthorizationError);

    const { user: viewerUser } = await createTestUser({
      organizationId: ctx.organizationId,
      roleCodes: ["VIEWER"],
    });
    const viewerCtx = await buildAuthContext(viewerUser.id);
    const { listDirectCosts } = await import("@/modules/costs/service");
    await expect(listDirectCosts(viewerCtx, tenderId)).rejects.toThrow(
      AuthorizationError,
    );
  });

  it("validates scope: item of another tender is rejected", async () => {
    const { ctx, tenderId } = await setupStockedTender();
    const category = await createCategory(ctx);
    await expect(
      createDirectCost(ctx, tenderId, {
        costCategoryId: category.id,
        description: "x",
        costDate: "2026-07-01",
        amount: "1000",
        allocationMethod: "BY_VALUE",
        tenderItemId: "khong-ton-tai",
      }),
    ).rejects.toThrow(ValidationError);
  });
});
