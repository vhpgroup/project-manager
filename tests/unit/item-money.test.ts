import { describe, expect, it } from "vitest";
import { d } from "@/lib/decimal";
import { computeItemMoney, sumItemTotals } from "@/modules/tenders/money";

describe("computeItemMoney", () => {
  it("computes line value, VAT and inclusive price", () => {
    const money = computeItemMoney({
      quantity: d("10"),
      unitPriceExcludingTax: d("1000000"),
      taxRate: d("10"),
    });
    expect(money.lineValueExcludingTax.toString()).toBe("10000000");
    expect(money.taxAmount.toString()).toBe("1000000");
    expect(money.unitPriceIncludingTax.toString()).toBe("1100000");
    expect(money.lineValueIncludingTax.toString()).toBe("11000000");
    expect(money.inclusivePriceMismatch).toBe(false);
  });

  it("rounds VAT half-up on odd prices (8%)", () => {
    // 3 × 123456.79 = 370370.37; VAT 8% = 29629.6296 -> 29629.63
    const money = computeItemMoney({
      quantity: d("3"),
      unitPriceExcludingTax: d("123456.79"),
      taxRate: d("8"),
    });
    expect(money.lineValueExcludingTax.toString()).toBe("370370.37");
    expect(money.taxAmount.toString()).toBe("29629.63");
    expect(money.lineValueIncludingTax.toString()).toBe("400000");
  });

  it("accepts a provided inclusive price within 1 VND tolerance", () => {
    const money = computeItemMoney({
      quantity: d("1"),
      unitPriceExcludingTax: d("999999"),
      taxRate: d("8"),
      // computed: 999999 × 1.08 = 1079998.92 — provided within 1 dong
      providedUnitPriceIncludingTax: d("1079999"),
    });
    expect(money.inclusivePriceMismatch).toBe(false);
    expect(money.unitPriceIncludingTax.toString()).toBe("1079999");
  });

  it("flags a provided inclusive price that mismatches beyond tolerance", () => {
    const money = computeItemMoney({
      quantity: d("1"),
      unitPriceExcludingTax: d("1000000"),
      taxRate: d("10"),
      providedUnitPriceIncludingTax: d("1200000"), // should be 1100000
    });
    expect(money.inclusivePriceMismatch).toBe(true);
  });

  it("handles 0% VAT", () => {
    const money = computeItemMoney({
      quantity: d("5"),
      unitPriceExcludingTax: d("200000"),
      taxRate: d("0"),
    });
    expect(money.taxAmount.toString()).toBe("0");
    expect(money.unitPriceIncludingTax.toString()).toBe("200000");
  });

  it("handles fractional quantities exactly", () => {
    // 2.5 × 0.1 must be exactly 0.25 (no float artifacts)
    const money = computeItemMoney({
      quantity: d("2.5"),
      unitPriceExcludingTax: d("0.1"),
      taxRate: d("10"),
    });
    expect(money.lineValueExcludingTax.toString()).toBe("0.25");
    expect(money.taxAmount.toString()).toBe("0.03"); // 0.025 -> half-up 0.03
  });
});

describe("sumItemTotals", () => {
  it("sums rounded line values so totals reconcile line-by-line", () => {
    const totals = sumItemTotals([
      { quantity: d("3"), unitPriceExcludingTax: d("33333.33"), taxRate: d("10") },
      { quantity: d("7"), unitPriceExcludingTax: d("14285.71"), taxRate: d("8") },
    ]);
    // line1: 99999.99, vat 10000.00 (9999.999 -> 10000.00)
    // line2: 99999.97, vat 8000.00 (7999.9976 -> 8000.00)
    expect(totals.totalExcludingTax.toString()).toBe("199999.96");
    expect(totals.totalTaxAmount.toString()).toBe("18000");
    expect(totals.totalIncludingTax.toString()).toBe("217999.96");
  });

  it("returns zeros for an empty list", () => {
    const totals = sumItemTotals([]);
    expect(totals.totalExcludingTax.isZero()).toBe(true);
    expect(totals.totalIncludingTax.isZero()).toBe(true);
  });
});
