import { describe, expect, it } from "vitest";
import { d } from "@/lib/decimal";
import {
  acceptanceStatusOf,
  deliveryStatusOf,
} from "@/modules/tenders/reconciliation";

describe("deliveryStatusOf", () => {
  const qty = d("10");

  it("NOT_DELIVERED when nothing shipped", () => {
    expect(deliveryStatusOf(qty, d("0"))).toBe("NOT_DELIVERED");
  });

  it("PARTIALLY_DELIVERED for partial shipments", () => {
    expect(deliveryStatusOf(qty, d("4"))).toBe("PARTIALLY_DELIVERED");
  });

  it("FULLY_DELIVERED at or above the effective quantity", () => {
    expect(deliveryStatusOf(qty, d("10"))).toBe("FULLY_DELIVERED");
    expect(deliveryStatusOf(qty, d("11"))).toBe("FULLY_DELIVERED");
  });

  it("drops back after customer returns reduce net delivered", () => {
    expect(deliveryStatusOf(qty, d("8"))).toBe("PARTIALLY_DELIVERED");
  });
});

describe("acceptanceStatusOf", () => {
  const qty = d("10");

  it("NOT_ACCEPTED when nothing accepted", () => {
    expect(acceptanceStatusOf(qty, d("0"))).toBe("NOT_ACCEPTED");
  });

  it("PARTIALLY_ACCEPTED for partial acceptance", () => {
    expect(acceptanceStatusOf(qty, d("9.5"))).toBe("PARTIALLY_ACCEPTED");
  });

  it("FULLY_ACCEPTED at or above the effective quantity", () => {
    expect(acceptanceStatusOf(qty, d("10"))).toBe("FULLY_ACCEPTED");
  });

  it("negative-adjusted quantities fall back to partial", () => {
    expect(acceptanceStatusOf(qty, d("8"))).toBe("PARTIALLY_ACCEPTED");
  });
});
