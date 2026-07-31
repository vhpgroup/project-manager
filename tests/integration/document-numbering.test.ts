import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "@/lib/errors";
import { createOrder } from "@/modules/purchasing/order-service";
import { createSupplier } from "@/modules/suppliers/service";
import type { AuthContext } from "@/modules/permissions/service";
import {
  buildAuthContext,
  createTestOrganization,
  createTestUser,
  ensureRbacSynced,
  resetBusinessData,
} from "../helpers/db";

/**
 * Regression tests for the count→insert race in document numbering.
 * Before the advisory-lock fix, parallel creates could draw the same
 * number and fail on the unique constraint.
 */

async function setupPurchasingOrg(): Promise<{
  ctx: AuthContext;
  supplierId: string;
}> {
  const org = await createTestOrganization();
  const { user } = await createTestUser({
    organizationId: org.id,
    roleCodes: ["PURCHASING"],
  });
  const ctx = await buildAuthContext(user.id);
  const supplier = await createSupplier(ctx, {
    code: "NCC-01",
    name: "Nhà cung cấp kiểm thử",
  });
  return { ctx, supplierId: supplier.id };
}

describe("document numbering under concurrency", () => {
  beforeAll(async () => {
    await ensureRbacSynced();
  });

  beforeEach(async () => {
    await resetBusinessData();
  });

  it("gives parallel creates unique, gapless sequential numbers", async () => {
    const { ctx, supplierId } = await setupPurchasingOrg();
    const year = new Date().getFullYear();

    const orders = await Promise.all(
      Array.from({ length: 6 }, () =>
        createOrder(ctx, { supplierId, orderDate: "2026-07-31" }),
      ),
    );

    const numbers = orders.map((order) => order.orderNumber).sort();
    expect(new Set(numbers).size).toBe(6);
    expect(numbers).toEqual(
      Array.from(
        { length: 6 },
        (_, i) => `PO-${year}-${String(i + 1).padStart(4, "0")}`,
      ),
    );
  });

  it("continues the sequence after existing documents", async () => {
    const { ctx, supplierId } = await setupPurchasingOrg();
    const year = new Date().getFullYear();

    await createOrder(ctx, { supplierId, orderDate: "2026-07-31" });
    const second = await createOrder(ctx, {
      supplierId,
      orderDate: "2026-07-31",
    });
    expect(second.orderNumber).toBe(`PO-${year}-0002`);
  });

  it("numbers each organization independently", async () => {
    const [a, b] = await Promise.all([
      setupPurchasingOrg(),
      setupPurchasingOrg(),
    ]);
    const year = new Date().getFullYear();

    const [orderA, orderB] = await Promise.all([
      createOrder(a.ctx, { supplierId: a.supplierId, orderDate: "2026-07-31" }),
      createOrder(b.ctx, { supplierId: b.supplierId, orderDate: "2026-07-31" }),
    ]);

    expect(orderA.orderNumber).toBe(`PO-${year}-0001`);
    expect(orderB.orderNumber).toBe(`PO-${year}-0001`);
  });

  it("still accepts and de-duplicates user-provided numbers", async () => {
    const { ctx, supplierId } = await setupPurchasingOrg();

    const custom = await createOrder(ctx, {
      supplierId,
      orderDate: "2026-07-31",
      orderNumber: "PO-TAY-001",
    });
    expect(custom.orderNumber).toBe("PO-TAY-001");

    await expect(
      createOrder(ctx, {
        supplierId,
        orderDate: "2026-07-31",
        orderNumber: "PO-TAY-001",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
