import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, sumDecimals, ZERO } from "@/lib/decimal";
import {
  ConflictError,
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { nextDocumentNumber } from "@/lib/document-number";
import { writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { emptyToNull } from "@/modules/customers/validation";
import { parseDateInput } from "@/modules/tenders/validation";
import { getEffectiveItemValues } from "@/modules/contracts/effective";
import { splitProportionally, type AllocationBasis } from "./allocation";
import {
  costCategorySchema,
  directCostSchema,
  setManualAllocationsSchema,
  type CostCategoryInput,
  type DirectCostInput,
  type SetManualAllocationsInput,
} from "./validation";

/**
 * Direct costs. The EFFECTIVE amount of a cost is:
 *   amount (excl. VAT) + (vatDeductible ? 0 : vatAmount)
 * — non-deductible VAT is a real cost (spec 8.6). Effective amounts are
 * distributed to tender items as CostAllocation rows at CONFIRM time:
 *   MANUAL      — rows entered by the user (must sum to the effective amount)
 *   BY_VALUE    — proportional to effective contract line values
 *   BY_QUANTITY — proportional to effective quantities
 * Scope narrows the BY_* basis: item → 100% that item; lot → items of that lot.
 */

export function effectiveCostAmount(cost: {
  amount: unknown;
  vatAmount: unknown;
  vatDeductible: boolean;
}): Decimal {
  const base = d(cost.amount as never);
  return cost.vatDeductible ? base : base.plus(d(cost.vatAmount as never));
}

// ---------- Categories ----------

export async function listCostCategories(ctx: AuthContext) {
  assertPermission(ctx, "cost.read");
  return prisma.costCategory.findMany({
    where: { organizationId: ctx.organizationId, isActive: true },
    orderBy: { code: "asc" },
  });
}

export async function createCostCategory(
  ctx: AuthContext,
  input: CostCategoryInput,
) {
  assertPermission(ctx, "cost.write");
  const data = costCategorySchema.parse(input);

  const duplicate = await prisma.costCategory.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: data.code,
      },
    },
    select: { id: true },
  });
  if (duplicate) throw new ConflictError(`Mã loại chi phí "${data.code}" đã tồn tại`);

  return prisma.$transaction(async (tx) => {
    const category = await tx.costCategory.create({
      data: {
        organizationId: ctx.organizationId,
        code: data.code,
        name: data.name,
        description: emptyToNull(data.description),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "cost.category_create",
      entityType: "CostCategory",
      entityId: category.id,
      after: { code: category.code, name: category.name },
    });
    return category;
  });
}

// ---------- Direct costs ----------

export async function listDirectCosts(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "cost.read");
  return prisma.directCost.findMany({
    where: { tenderId, organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    include: {
      costCategory: { select: { id: true, code: true, name: true } },
      supplier: { select: { id: true, name: true } },
      tenderItem: { select: { id: true, itemCode: true } },
      tenderLot: { select: { id: true, code: true } },
      allocations: {
        include: { tenderItem: { select: { id: true, itemCode: true } } },
      },
    },
  });
}

export async function createDirectCost(
  ctx: AuthContext,
  tenderId: string,
  input: DirectCostInput,
) {
  assertPermission(ctx, "cost.write");
  const data = directCostSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const category = await prisma.costCategory.findFirst({
    where: { id: data.costCategoryId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!category) throw new ValidationError("Loại chi phí không hợp lệ");

  const costDate = parseDateInput(data.costDate);
  if (!costDate) throw new ValidationError("Ngày chi phí không hợp lệ");

  const tenderItemId = data.tenderItemId?.trim() || null;
  const tenderLotId = data.tenderLotId?.trim() || null;
  const deliveryOrderId = data.deliveryOrderId?.trim() || null;
  const supplierId = data.supplierId?.trim() || null;

  if (tenderItemId) {
    const item = await prisma.tenderItem.findFirst({
      where: { id: tenderItemId, tenderId: tender.id },
      select: { id: true },
    });
    if (!item) throw new ValidationError("Hàng hóa không thuộc gói thầu");
  }
  if (tenderLotId) {
    const lot = await prisma.tenderLot.findFirst({
      where: { id: tenderLotId, tenderId: tender.id },
      select: { id: true },
    });
    if (!lot) throw new ValidationError("Lô không thuộc gói thầu");
  }
  if (deliveryOrderId) {
    const order = await prisma.deliveryOrder.findFirst({
      where: { id: deliveryOrderId, tenderId: tender.id },
      select: { id: true },
    });
    if (!order) throw new ValidationError("Phiếu giao không thuộc gói thầu");
  }
  if (supplierId) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, organizationId: ctx.organizationId },
      select: { id: true },
    });
    if (!supplier) throw new ValidationError("Nhà cung cấp không hợp lệ");
  }

  const providedCostNumber = data.costNumber?.trim() || null;

  if (providedCostNumber) {
    const duplicate = await prisma.directCost.findUnique({
      where: {
        organizationId_costNumber: {
          organizationId: ctx.organizationId,
          costNumber: providedCostNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số chi phí "${providedCostNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const costNumber =
      providedCostNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "DC", (start, end) =>
        tx.directCost.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const cost = await tx.directCost.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        costCategoryId: category.id,
        costNumber,
        description: data.description,
        costDate,
        amount: data.amount,
        vatAmount: data.vatAmount ?? ZERO,
        vatDeductible: data.vatDeductible,
        supplierId,
        allocationMethod: data.allocationMethod,
        tenderLotId,
        tenderItemId,
        deliveryOrderId,
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "cost.create",
      entityType: "DirectCost",
      entityId: cost.id,
      after: {
        tenderCode: tender.code,
        costNumber,
        amount: data.amount,
        allocationMethod: data.allocationMethod,
      },
    });
    return cost;
  });
}

/** MANUAL method: replace allocation rows on a DRAFT cost. */
export async function setManualAllocations(
  ctx: AuthContext,
  directCostId: string,
  input: SetManualAllocationsInput,
) {
  assertPermission(ctx, "cost.write");
  const data = setManualAllocationsSchema.parse(input);

  const cost = await prisma.directCost.findFirst({
    where: { id: directCostId, organizationId: ctx.organizationId },
  });
  if (!cost) throw new NotFoundError("Chi phí", directCostId);
  if (cost.status !== "DRAFT") {
    throw new InvalidStateError("Chi phí đã xác nhận/hủy — không sửa được phân bổ");
  }
  if (cost.allocationMethod !== "MANUAL") {
    throw new ValidationError(
      "Chi phí này phân bổ tự động — chuyển sang MANUAL nếu muốn nhập tay",
    );
  }

  const itemIds = data.allocations.map((row) => row.tenderItemId);
  if (new Set(itemIds).size !== itemIds.length) {
    throw new ValidationError("Một hàng hóa xuất hiện nhiều lần trong phân bổ");
  }
  const items = await prisma.tenderItem.findMany({
    where: { id: { in: itemIds }, tenderId: cost.tenderId },
    select: { id: true },
  });
  if (items.length !== itemIds.length) {
    throw new ValidationError("Hàng hóa phân bổ không thuộc gói thầu");
  }

  return prisma.$transaction(async (tx) => {
    await tx.costAllocation.deleteMany({ where: { directCostId: cost.id } });
    for (const row of data.allocations) {
      await tx.costAllocation.create({
        data: {
          organizationId: ctx.organizationId,
          directCostId: cost.id,
          tenderItemId: row.tenderItemId,
          amount: row.amount,
        },
      });
    }
    await writeAuditLog(tx, ctx, {
      action: "cost.allocate_manual",
      entityType: "DirectCost",
      entityId: cost.id,
      after: {
        allocations: data.allocations.map((row) => ({
          tenderItemId: row.tenderItemId,
          amount: row.amount,
        })),
      },
    });
  });
}

/**
 * Confirm the cost. MANUAL: existing rows must sum exactly to the effective
 * amount. BY_VALUE / BY_QUANTITY: allocations are computed here from the
 * current effective contract values, scoped by lot/item when set.
 */
export async function confirmDirectCost(ctx: AuthContext, directCostId: string) {
  assertPermission(ctx, "cost.write"); // ACCOUNTANT giữ cost.write; không có cost.confirm riêng trong catalog

  const cost = await prisma.directCost.findFirst({
    where: { id: directCostId, organizationId: ctx.organizationId },
    include: { allocations: true },
  });
  if (!cost) throw new NotFoundError("Chi phí", directCostId);
  if (cost.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ chi phí ở trạng thái nháp mới xác nhận được");
  }

  const effective = effectiveCostAmount(cost);

  let allocationRows: { tenderItemId: string; amount: Decimal }[] = [];

  if (cost.allocationMethod === "MANUAL") {
    if (cost.allocations.length === 0) {
      throw new ValidationError("Chi phí MANUAL cần nhập phân bổ trước khi xác nhận");
    }
    const total = sumDecimals(cost.allocations.map((row) => row.amount));
    if (!total.equals(effective)) {
      throw new ValidationError(
        `Tổng phân bổ (${total.toString()}) phải bằng đúng chi phí hiệu dụng (${effective.toString()} = chưa VAT${cost.vatDeductible ? "" : " + VAT không khấu trừ"})`,
      );
    }
    allocationRows = cost.allocations.map((row) => ({
      tenderItemId: row.tenderItemId,
      amount: d(row.amount),
    }));
  } else {
    // Determine the scope's items and their weights.
    const effectiveMap = await getEffectiveItemValues(ctx, cost.tenderId);
    const scopeItems = await prisma.tenderItem.findMany({
      where: {
        tenderId: cost.tenderId,
        ...(cost.tenderItemId
          ? { id: cost.tenderItemId }
          : cost.tenderLotId
            ? { tenderLotId: cost.tenderLotId }
            : {}),
      },
      select: { id: true },
    });
    if (scopeItems.length === 0) {
      throw new ValidationError("Phạm vi phân bổ không có hàng hóa nào");
    }

    const basis: AllocationBasis[] = scopeItems.map((item) => {
      const values = effectiveMap.get(item.id);
      const quantity = values?.quantity ?? ZERO;
      const price = values?.unitPriceExcludingTax ?? ZERO;
      return {
        tenderItemId: item.id,
        weight:
          cost.allocationMethod === "BY_QUANTITY"
            ? quantity
            : quantity.times(price),
      };
    });

    allocationRows = splitProportionally(effective, basis);
    if (allocationRows.length === 0) {
      throw new ValidationError(
        "Không phân bổ được: các hàng hóa trong phạm vi có giá trị/số lượng bằng 0",
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    // Recreate allocations to the computed rows (BY_*), or keep MANUAL rows.
    if (cost.allocationMethod !== "MANUAL") {
      await tx.costAllocation.deleteMany({ where: { directCostId: cost.id } });
      for (const row of allocationRows) {
        await tx.costAllocation.create({
          data: {
            organizationId: ctx.organizationId,
            directCostId: cost.id,
            tenderItemId: row.tenderItemId,
            amount: row.amount,
          },
        });
      }
    }

    const confirmed = await tx.directCost.update({
      where: { id: cost.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "cost.confirm",
      entityType: "DirectCost",
      entityId: cost.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        effectiveAmount: effective,
        allocations: allocationRows.map((row) => ({
          tenderItemId: row.tenderItemId,
          amount: row.amount,
        })),
      },
    });
    return confirmed;
  });
}

export async function cancelDirectCost(
  ctx: AuthContext,
  directCostId: string,
  reason: string,
) {
  assertPermission(ctx, "cost.write");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const cost = await prisma.directCost.findFirst({
    where: { id: directCostId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!cost) throw new NotFoundError("Chi phí", directCostId);
  if (cost.status === "CANCELLED") {
    throw new InvalidStateError("Chi phí đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.directCost.update({
      where: { id: cost.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "cost.cancel",
      entityType: "DirectCost",
      entityId: cost.id,
      before: { status: cost.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

// ---------- Aggregates ----------

/** Effective direct cost per tender item (CONFIRMED costs only). */
export async function directCostByTenderItem(
  organizationId: string,
  tenderId: string,
): Promise<Map<string, Decimal>> {
  const allocations = await prisma.costAllocation.findMany({
    where: {
      organizationId,
      directCost: { tenderId, status: "CONFIRMED" },
    },
    select: { tenderItemId: true, amount: true },
  });
  const result = new Map<string, Decimal>();
  for (const allocation of allocations) {
    result.set(
      allocation.tenderItemId,
      (result.get(allocation.tenderItemId) ?? ZERO).plus(d(allocation.amount)),
    );
  }
  return result;
}

/** Total effective direct cost of a tender (CONFIRMED costs only). */
export async function totalDirectCost(
  organizationId: string,
  tenderId: string,
): Promise<Decimal> {
  const costs = await prisma.directCost.findMany({
    where: { organizationId, tenderId, status: "CONFIRMED" },
    select: { amount: true, vatAmount: true, vatDeductible: true },
  });
  return costs.reduce(
    (acc, cost) => acc.plus(effectiveCostAmount(cost)),
    ZERO,
  );
}
