import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d } from "@/lib/decimal";
import { NotFoundError } from "@/lib/errors";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";

/**
 * Effective (current) contract values per tender item.
 *
 * Rule 5.5: original contract data is never overwritten. Effective values are
 * derived by applying CONFIRMED amendments in (effectiveDate, createdAt)
 * order on top of the original item values. Each amendment item stores the
 * full "after" value (not a delta), so the latest applicable change wins.
 */
export interface EffectiveItemValues {
  tenderItemId: string;
  quantity: Decimal;
  unitPriceExcludingTax: Decimal;
  taxRate: Decimal;
  model: string | null;
  deliveryDeadline: Date | null;
  /** True when at least one confirmed amendment touched this item. */
  amended: boolean;
}

export async function getEffectiveItemValues(
  ctx: AuthContext,
  tenderId: string,
): Promise<Map<string, EffectiveItemValues>> {
  assertPermission(ctx, "tender.read");

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const items = await prisma.tenderItem.findMany({
    where: { tenderId: tender.id },
    select: {
      id: true,
      contractQuantity: true,
      unitPriceExcludingTax: true,
      taxRate: true,
      contractModel: true,
      deliveryDeadline: true,
    },
  });

  const result = new Map<string, EffectiveItemValues>();
  for (const item of items) {
    result.set(item.id, {
      tenderItemId: item.id,
      quantity: d(item.contractQuantity),
      unitPriceExcludingTax: d(item.unitPriceExcludingTax),
      taxRate: d(item.taxRate),
      model: item.contractModel,
      deliveryDeadline: item.deliveryDeadline,
      amended: false,
    });
  }

  const amendmentItems = await prisma.contractAmendmentItem.findMany({
    where: {
      organizationId: ctx.organizationId,
      tenderItemId: { not: null },
      amendment: {
        status: "CONFIRMED",
        contract: { tenderId: tender.id, status: "CONFIRMED" },
      },
    },
    include: {
      amendment: { select: { effectiveDate: true, createdAt: true } },
    },
  });

  amendmentItems.sort((a, b) => {
    const dateDiff =
      a.amendment.effectiveDate.getTime() - b.amendment.effectiveDate.getTime();
    if (dateDiff !== 0) return dateDiff;
    return a.amendment.createdAt.getTime() - b.amendment.createdAt.getTime();
  });

  for (const change of amendmentItems) {
    if (!change.tenderItemId) continue;
    const current = result.get(change.tenderItemId);
    if (!current) continue;

    if (change.afterQuantity !== null) {
      current.quantity = d(change.afterQuantity);
      current.amended = true;
    }
    if (change.afterUnitPriceExcludingTax !== null) {
      current.unitPriceExcludingTax = d(change.afterUnitPriceExcludingTax);
      current.amended = true;
    }
    if (change.afterModel !== null) {
      current.model = change.afterModel;
      current.amended = true;
    }
    if (change.afterDeliveryDeadline !== null) {
      current.deliveryDeadline = change.afterDeliveryDeadline;
      current.amended = true;
    }
  }

  return result;
}
