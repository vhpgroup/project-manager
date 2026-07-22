import { Prisma } from "@/generated/prisma";

/**
 * Single entry point for decimal arithmetic.
 *
 * RULE: never use JS `number` for money or quantity math. Always go through
 * Prisma.Decimal (backed by decimal.js). Numbers may appear only at the very
 * edge (display formatting), never in calculations.
 */
export const Decimal = Prisma.Decimal;
export type Decimal = Prisma.Decimal;

export type DecimalInput = Prisma.Decimal | string | number;

/** Construct a Decimal from any supported input. */
export function d(value: DecimalInput): Decimal {
  return new Prisma.Decimal(value);
}

export const ZERO: Decimal = new Prisma.Decimal(0);

/** Money rounding: half-up, 2 decimal places (VND effectively uses integers). */
export function roundMoney(value: Decimal, decimalPlaces = 2): Decimal {
  return value.toDecimalPlaces(decimalPlaces, Prisma.Decimal.ROUND_HALF_UP);
}

/** Quantity rounding: half-up, 3 decimal places. */
export function roundQuantity(value: Decimal, decimalPlaces = 3): Decimal {
  return value.toDecimalPlaces(decimalPlaces, Prisma.Decimal.ROUND_HALF_UP);
}

/** Sum a list of decimals (returns ZERO for an empty list). */
export function sumDecimals(values: readonly DecimalInput[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(d(v)), ZERO);
}

/**
 * Compute tax amount for a base (excluding-tax) amount and a percent rate
 * (e.g. rate 10 means 10%). Rounded half-up to `decimalPlaces`.
 */
export function taxAmountOf(
  baseExcludingTax: DecimalInput,
  ratePercent: DecimalInput,
  decimalPlaces = 2,
): Decimal {
  return roundMoney(
    d(baseExcludingTax).times(d(ratePercent)).dividedBy(100),
    decimalPlaces,
  );
}

/** Format a decimal as Vietnamese currency/number for display only. */
export function formatVnd(value: DecimalInput): string {
  const dec = d(value);
  // Display-only conversion; business math never relies on this.
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(
    Number(dec.toFixed(0)),
  );
}

/** Format a decimal keeping significant fraction digits (quantities). */
export function formatQuantity(value: DecimalInput): string {
  const dec = d(value);
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(
    Number(dec.toFixed(3)),
  );
}

/**
 * Parse a human-entered number that may use Vietnamese formatting:
 *   "1.000.000"    -> "1000000"      (dots as thousand separators)
 *   "1000000,5"    -> "1000000.5"    (comma as decimal separator)
 *   "1,000,000.25" -> "1000000.25"   (US style)
 *   "1234.5"       -> "1234.5"
 * Returns null when the input cannot be parsed unambiguously.
 */
export function parseDecimalString(raw: string): Decimal | null {
  const value = raw.trim().replace(/\s+/g, "");
  if (value === "") return null;

  const hasDot = value.includes(".");
  const hasComma = value.includes(",");
  let normalized = value;

  if (hasDot && hasComma) {
    // The right-most separator is the decimal separator.
    if (value.lastIndexOf(",") > value.lastIndexOf(".")) {
      normalized = value.replace(/\./g, "").replace(",", "."); // VN style
    } else {
      normalized = value.replace(/,/g, ""); // US style
    }
  } else if (hasComma) {
    const parts = value.split(",");
    // "1,000" with exactly 3 trailing digits is ambiguous; treat a single
    // comma followed by exactly 3 digits and a leading group of 1-3 digits
    // as a thousand separator, otherwise as a decimal separator.
    if (
      parts.length > 2 ||
      (parts.length === 2 &&
        parts[1]!.length === 3 &&
        parts[0]!.length <= 3 &&
        !parts[0]!.startsWith("0"))
    ) {
      normalized = value.replace(/,/g, "");
    } else {
      normalized = value.replace(",", ".");
    }
  } else if (hasDot) {
    const parts = value.split(".");
    // Multiple dots -> VN thousand separators ("1.000.000").
    if (parts.length > 2) {
      normalized = value.replace(/\./g, "");
    } else if (
      parts.length === 2 &&
      parts[1]!.length === 3 &&
      parts[0]!.length <= 3 &&
      !parts[0]!.startsWith("0")
    ) {
      // "1.000" — single dot with 3 trailing digits: VN thousands.
      normalized = value.replace(/\./g, "");
    }
    // otherwise keep as decimal point
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  try {
    return new Prisma.Decimal(normalized);
  } catch {
    return null;
  }
}
