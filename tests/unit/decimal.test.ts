import { describe, expect, it } from "vitest";
import {
  d,
  roundMoney,
  roundQuantity,
  sumDecimals,
  taxAmountOf,
  ZERO,
} from "@/lib/decimal";

describe("decimal helpers", () => {
  it("avoids floating point artifacts", () => {
    // 0.1 + 0.2 !== 0.3 in JS numbers; must be exact with Decimal
    expect(d("0.1").plus(d("0.2")).equals(d("0.3"))).toBe(true);
  });

  it("rounds money half-up at 2 decimal places", () => {
    expect(roundMoney(d("2.345")).toString()).toBe("2.35");
    expect(roundMoney(d("2.344")).toString()).toBe("2.34");
    expect(roundMoney(d("2.005")).toString()).toBe("2.01");
    expect(roundMoney(d("-2.345")).toString()).toBe("-2.35");
  });

  it("rounds VND to whole dong when asked for 0 decimal places", () => {
    expect(roundMoney(d("1000.5"), 0).toString()).toBe("1001");
    expect(roundMoney(d("1000.4"), 0).toString()).toBe("1000");
  });

  it("rounds quantities half-up at 3 decimal places", () => {
    expect(roundQuantity(d("1.2345")).toString()).toBe("1.235");
    expect(roundQuantity(d("1.2344")).toString()).toBe("1.234");
  });

  it("computes VAT amounts with percent rates", () => {
    expect(taxAmountOf("1000000", "10").toString()).toBe("100000");
    expect(taxAmountOf("1000000", "8").toString()).toBe("80000");
    // rounding case: 333333 * 10% = 33333.3 -> 33333.30 (2dp)
    expect(taxAmountOf("333333", "10").toString()).toBe("33333.3");
    // hard rounding case at 0 dp
    expect(taxAmountOf("333335", "10", 0).toString()).toBe("33334");
  });

  it("sums decimal lists exactly", () => {
    expect(sumDecimals(["0.1", "0.2", "0.3"]).toString()).toBe("0.6");
    expect(sumDecimals([]).equals(ZERO)).toBe(true);
  });
});
