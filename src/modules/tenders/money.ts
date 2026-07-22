import type { Decimal } from "@/lib/decimal";
import { d, roundMoney, ZERO } from "@/lib/decimal";

/**
 * Line-level money math for tender items. Single place where VAT fields are
 * derived — used by manual item entry, Excel import and amendment
 * recalculation. All math is Decimal; rounding is half-up to 2dp.
 */

export interface ItemMoneyInput {
  quantity: Decimal;
  unitPriceExcludingTax: Decimal;
  taxRate: Decimal; // percent, e.g. 8 or 10
  /** Optional user/source-provided unit price including tax (cross-checked). */
  providedUnitPriceIncludingTax?: Decimal | null;
}

export interface ItemMoneyResult {
  taxAmount: Decimal; // line-level VAT amount
  unitPriceIncludingTax: Decimal;
  lineValueExcludingTax: Decimal;
  lineValueIncludingTax: Decimal;
  /** Set when the provided including-tax price differs from the computed one by more than 1 VND. */
  inclusivePriceMismatch: boolean;
}

/** Tolerance (VND) when cross-checking a provided including-tax unit price. */
const INCLUSIVE_PRICE_TOLERANCE = d("1");

export function computeItemMoney(input: ItemMoneyInput): ItemMoneyResult {
  const lineValueExcludingTax = roundMoney(
    input.quantity.times(input.unitPriceExcludingTax),
  );
  const taxAmount = roundMoney(
    lineValueExcludingTax.times(input.taxRate).dividedBy(100),
  );
  const computedInclusive = roundMoney(
    input.unitPriceExcludingTax
      .times(input.taxRate.plus(100))
      .dividedBy(100),
  );

  const provided = input.providedUnitPriceIncludingTax ?? null;
  const unitPriceIncludingTax = provided ?? computedInclusive;
  const inclusivePriceMismatch =
    provided !== null &&
    provided.minus(computedInclusive).abs().greaterThan(INCLUSIVE_PRICE_TOLERANCE);

  return {
    taxAmount,
    unitPriceIncludingTax,
    lineValueExcludingTax,
    lineValueIncludingTax: lineValueExcludingTax.plus(taxAmount),
    inclusivePriceMismatch,
  };
}

export interface ItemTotals {
  totalExcludingTax: Decimal;
  totalTaxAmount: Decimal;
  totalIncludingTax: Decimal;
}

/**
 * Document totals = sum of already-rounded line values (never re-derived from
 * a grand total) so totals always reconcile line-by-line.
 */
export function sumItemTotals(
  lines: readonly {
    quantity: Decimal;
    unitPriceExcludingTax: Decimal;
    taxRate: Decimal;
  }[],
): ItemTotals {
  let totalExcludingTax = ZERO;
  let totalTaxAmount = ZERO;
  for (const line of lines) {
    const money = computeItemMoney({
      quantity: line.quantity,
      unitPriceExcludingTax: line.unitPriceExcludingTax,
      taxRate: line.taxRate,
    });
    totalExcludingTax = totalExcludingTax.plus(money.lineValueExcludingTax);
    totalTaxAmount = totalTaxAmount.plus(money.taxAmount);
  }
  return {
    totalExcludingTax,
    totalTaxAmount,
    totalIncludingTax: totalExcludingTax.plus(totalTaxAmount),
  };
}
