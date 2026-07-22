import type { Decimal } from "@/lib/decimal";
import { roundMoney, ZERO } from "@/lib/decimal";

/**
 * Pure allocation math: split an amount across items proportionally to a
 * weight (contract value or quantity). Every row is rounded half-up to 2dp
 * and the LAST row takes the remainder so the sum always equals the input
 * exactly (spec §16 rounding tests).
 */
export interface AllocationBasis {
  tenderItemId: string;
  weight: Decimal; // giá trị hoặc số lượng hiệu lực
}

export interface AllocationResult {
  tenderItemId: string;
  amount: Decimal;
}

export function splitProportionally(
  total: Decimal,
  basis: readonly AllocationBasis[],
): AllocationResult[] {
  const positive = basis.filter((row) => row.weight.greaterThan(0));
  if (positive.length === 0) return [];

  const totalWeight = positive.reduce(
    (acc, row) => acc.plus(row.weight),
    ZERO,
  );
  if (totalWeight.lessThanOrEqualTo(0)) return [];

  const results: AllocationResult[] = [];
  let allocated = ZERO;
  for (let index = 0; index < positive.length; index += 1) {
    const row = positive[index]!;
    const isLast = index === positive.length - 1;
    const amount = isLast
      ? roundMoney(total.minus(allocated)) // remainder — keeps the sum exact
      : roundMoney(total.times(row.weight).dividedBy(totalWeight));
    allocated = allocated.plus(amount);
    results.push({ tenderItemId: row.tenderItemId, amount });
  }
  return results;
}
