import { describe, expect, it } from "vitest";
import { d, sumDecimals } from "@/lib/decimal";
import { splitProportionally } from "@/modules/costs/allocation";
import { effectiveCostAmount } from "@/modules/costs/service";

describe("splitProportionally", () => {
  it("splits by weight and keeps the exact total (remainder on last row)", () => {
    // 10,000,000 chia 3 phần bằng nhau → 3,333,333.33 ×2 + phần dư
    const result = splitProportionally(d("10000000"), [
      { tenderItemId: "a", weight: d("1") },
      { tenderItemId: "b", weight: d("1") },
      { tenderItemId: "c", weight: d("1") },
    ]);
    expect(result).toHaveLength(3);
    expect(result[0]!.amount.toString()).toBe("3333333.33");
    expect(result[1]!.amount.toString()).toBe("3333333.33");
    expect(result[2]!.amount.toString()).toBe("3333333.34"); // remainder
    expect(
      sumDecimals(result.map((row) => row.amount)).toString(),
    ).toBe("10000000");
  });

  it("splits proportionally to values", () => {
    // weights 2.5B vs 1.35B — tổng 3.85B
    const result = splitProportionally(d("7700000"), [
      { tenderItemId: "us", weight: d("2500000000") },
      { tenderItemId: "table", weight: d("1350000000") },
    ]);
    expect(result[0]!.amount.toString()).toBe("5000000"); // 7.7M × 2.5/3.85
    expect(result[1]!.amount.toString()).toBe("2700000");
  });

  it("skips zero-weight items and handles empty bases", () => {
    const result = splitProportionally(d("100"), [
      { tenderItemId: "a", weight: d("0") },
      { tenderItemId: "b", weight: d("5") },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.tenderItemId).toBe("b");
    expect(result[0]!.amount.toString()).toBe("100");

    expect(splitProportionally(d("100"), [])).toHaveLength(0);
    expect(
      splitProportionally(d("100"), [{ tenderItemId: "a", weight: d("0") }]),
    ).toHaveLength(0);
  });
});

describe("effectiveCostAmount — VAT rules (spec 8.6)", () => {
  it("deductible VAT is NOT part of the cost", () => {
    expect(
      effectiveCostAmount({
        amount: "5000000",
        vatAmount: "500000",
        vatDeductible: true,
      }).toString(),
    ).toBe("5000000");
  });

  it("non-deductible VAT IS part of the cost", () => {
    expect(
      effectiveCostAmount({
        amount: "5000000",
        vatAmount: "500000",
        vatDeductible: false,
      }).toString(),
    ).toBe("5500000");
  });
});
