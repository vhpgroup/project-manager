import { prisma } from "@/lib/db";
import {
  ConflictError,
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { buildAuditDiff, writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { emptyToNull } from "@/modules/customers/validation";
import type { Prisma } from "@/generated/prisma";
import { computeItemMoney } from "./money";
import { assertTenderStatusTransition } from "./status";
import {
  parseDateInput,
  tenderItemSchema,
  tenderLotSchema,
  tenderSchema,
  tenderStatusSchema,
  type TenderItemData,
  type TenderItemInput,
  type TenderLotInput,
  type TenderInput,
} from "./validation";

// ============================================================
// Tender list & detail
// ============================================================

export interface TenderListParams {
  search?: string;
  customerId?: string;
  managerId?: string;
  status?: string;
  sort?: "code" | "name" | "createdAt";
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export async function listTenders(
  ctx: AuthContext,
  params: TenderListParams = {},
) {
  assertPermission(ctx, "tender.read");
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));

  const statusFilter = tenderStatusSchema.safeParse(params.status);

  const where: Prisma.TenderWhereInput = {
    organizationId: ctx.organizationId,
    ...(statusFilter.success ? { status: statusFilter.data } : {}),
    ...(params.customerId ? { customerId: params.customerId } : {}),
    ...(params.managerId ? { managerId: params.managerId } : {}),
    ...(params.search
      ? {
          OR: [
            { code: { contains: params.search, mode: "insensitive" } },
            { name: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.TenderOrderByWithRelationInput =
    params.sort === "code"
      ? { code: params.dir ?? "asc" }
      : params.sort === "name"
        ? { name: params.dir ?? "asc" }
        : { createdAt: params.dir ?? "desc" };

  const [total, tenders] = await Promise.all([
    prisma.tender.count({ where }),
    prisma.tender.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        customer: { select: { id: true, code: true, name: true } },
        manager: { select: { id: true, fullName: true } },
        _count: { select: { items: true, contracts: true } },
      },
    }),
  ]);

  return { tenders, total, page, pageSize };
}

export async function getTenderById(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "tender.read");
  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    include: {
      customer: { select: { id: true, code: true, name: true } },
      manager: { select: { id: true, fullName: true } },
      lots: { orderBy: [{ sortOrder: "asc" }, { code: "asc" }] },
      _count: { select: { items: true, contracts: true, importBatches: true } },
    },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);
  return tender;
}

// ============================================================
// Tender CRUD
// ============================================================

async function assertCustomerInOrg(ctx: AuthContext, customerId: string) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!customer) throw new ValidationError("Khách hàng không hợp lệ");
}

async function assertManagerInOrg(ctx: AuthContext, managerId: string) {
  const manager = await prisma.user.findFirst({
    where: { id: managerId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!manager) throw new ValidationError("Người phụ trách không hợp lệ");
}

export async function createTender(ctx: AuthContext, input: TenderInput) {
  assertPermission(ctx, "tender.write");
  const data = tenderSchema.parse(input);

  await assertCustomerInOrg(ctx, data.customerId);
  const managerId = data.managerId?.trim() ? data.managerId : null;
  if (managerId) await assertManagerInOrg(ctx, managerId);

  const duplicate = await prisma.tender.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: data.code,
      },
    },
    select: { id: true },
  });
  if (duplicate) throw new ConflictError(`Mã gói thầu "${data.code}" đã tồn tại`);

  return prisma.$transaction(async (tx) => {
    const tender = await tx.tender.create({
      data: {
        organizationId: ctx.organizationId,
        code: data.code,
        name: data.name,
        description: emptyToNull(data.description),
        customerId: data.customerId,
        managerId,
        awardDecisionNumber: emptyToNull(data.awardDecisionNumber),
        awardDate: parseDateInput(data.awardDate),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "tender.create",
      entityType: "Tender",
      entityId: tender.id,
      after: { code: tender.code, name: tender.name },
    });
    return tender;
  });
}

export async function updateTender(
  ctx: AuthContext,
  tenderId: string,
  input: TenderInput,
) {
  assertPermission(ctx, "tender.write");
  const data = tenderSchema.parse(input);

  const current = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
  });
  if (!current) throw new NotFoundError("Gói thầu", tenderId);

  await assertCustomerInOrg(ctx, data.customerId);
  const managerId = data.managerId?.trim() ? data.managerId : null;
  if (managerId) await assertManagerInOrg(ctx, managerId);

  if (data.code !== current.code) {
    const duplicate = await prisma.tender.findUnique({
      where: {
        organizationId_code: {
          organizationId: ctx.organizationId,
          code: data.code,
        },
      },
      select: { id: true },
    });
    if (duplicate)
      throw new ConflictError(`Mã gói thầu "${data.code}" đã tồn tại`);
  }

  const next = {
    code: data.code,
    name: data.name,
    description: emptyToNull(data.description),
    customerId: data.customerId,
    managerId,
    awardDecisionNumber: emptyToNull(data.awardDecisionNumber),
    awardDate: parseDateInput(data.awardDate),
    notes: emptyToNull(data.notes),
  };

  return prisma.$transaction(async (tx) => {
    const updated = await tx.tender.update({
      where: { id: current.id },
      data: next,
    });
    const diff = buildAuditDiff(
      {
        code: current.code,
        name: current.name,
        description: current.description,
        customerId: current.customerId,
        managerId: current.managerId,
        awardDecisionNumber: current.awardDecisionNumber,
        awardDate: current.awardDate,
        notes: current.notes,
      },
      next,
    );
    await writeAuditLog(tx, ctx, {
      action: "tender.update",
      entityType: "Tender",
      entityId: current.id,
      before: diff.before,
      after: diff.after,
    });
    return updated;
  });
}

export async function setTenderStatus(
  ctx: AuthContext,
  tenderId: string,
  status: string,
) {
  assertPermission(ctx, "tender.confirm");
  const parsed = tenderStatusSchema.parse(status);

  const current = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!current) throw new NotFoundError("Gói thầu", tenderId);
  if (current.status === parsed) return;

  assertTenderStatusTransition(current.status, parsed);

  // Cancelling a tender with a live (CONFIRMED) contract would orphan a
  // contractual obligation — the contract must be cancelled first.
  if (parsed === "CANCELLED") {
    const confirmedContract = await prisma.contract.findFirst({
      where: {
        tenderId: current.id,
        organizationId: ctx.organizationId,
        status: "CONFIRMED",
      },
      select: { contractNumber: true },
    });
    if (confirmedContract) {
      throw new InvalidStateError(
        `Gói thầu còn hợp đồng ${confirmedContract.contractNumber} đang hiệu lực. ` +
          `Hủy hợp đồng trước khi hủy gói thầu.`,
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.tender.update({
      where: { id: current.id },
      data: { status: parsed },
    });
    await writeAuditLog(tx, ctx, {
      action: "tender.status_change",
      entityType: "Tender",
      entityId: current.id,
      before: { status: current.status },
      after: { status: parsed },
    });
  });
}

// ============================================================
// Guard: item structure freezes once a contract is CONFIRMED
// ============================================================

/**
 * Once any contract of the tender is CONFIRMED, the awarded item list is a
 * contractual fact: quantities/prices/models change only through contract
 * amendments — never by editing items directly.
 */
export async function assertItemsMutable(
  db: Prisma.TransactionClient | typeof prisma,
  ctx: AuthContext,
  tenderId: string,
): Promise<void> {
  const confirmedContract = await db.contract.findFirst({
    where: {
      tenderId,
      organizationId: ctx.organizationId,
      status: "CONFIRMED",
    },
    select: { id: true, contractNumber: true },
  });
  if (confirmedContract) {
    throw new InvalidStateError(
      `Gói thầu đã có hợp đồng ${confirmedContract.contractNumber} được xác nhận. ` +
        `Thay đổi danh mục hàng hóa phải thực hiện qua phụ lục hợp đồng.`,
    );
  }
}

// ============================================================
// Lots
// ============================================================

export async function addTenderLot(
  ctx: AuthContext,
  tenderId: string,
  input: TenderLotInput,
) {
  assertPermission(ctx, "tender.write");
  const data = tenderLotSchema.parse(input);
  const tender = await getTenderById(ctx, tenderId);

  const duplicate = await prisma.tenderLot.findUnique({
    where: { tenderId_code: { tenderId: tender.id, code: data.code } },
    select: { id: true },
  });
  if (duplicate) throw new ConflictError(`Mã lô "${data.code}" đã tồn tại trong gói thầu`);

  const maxOrder = await prisma.tenderLot.aggregate({
    where: { tenderId: tender.id },
    _max: { sortOrder: true },
  });

  return prisma.$transaction(async (tx) => {
    const lot = await tx.tenderLot.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        code: data.code,
        name: data.name,
        description: emptyToNull(data.description),
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "tender.lot_add",
      entityType: "TenderLot",
      entityId: lot.id,
      after: { tenderId: tender.id, code: lot.code, name: lot.name },
    });
    return lot;
  });
}

export async function deleteTenderLot(ctx: AuthContext, lotId: string) {
  assertPermission(ctx, "tender.write");
  const lot = await prisma.tenderLot.findFirst({
    where: { id: lotId, organizationId: ctx.organizationId },
    include: { _count: { select: { items: true } } },
  });
  if (!lot) throw new NotFoundError("Lô", lotId);
  if (lot._count.items > 0) {
    throw new InvalidStateError(
      "Không thể xóa lô đang chứa hàng hóa. Chuyển hàng hóa sang lô khác trước.",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.tenderLot.delete({ where: { id: lot.id } });
    await writeAuditLog(tx, ctx, {
      action: "tender.lot_delete",
      entityType: "TenderLot",
      entityId: lot.id,
      before: { tenderId: lot.tenderId, code: lot.code, name: lot.name },
    });
  });
}

// ============================================================
// Items
// ============================================================

function buildItemData(ctx: AuthContext, tenderId: string, data: TenderItemData) {
  const money = computeItemMoney({
    quantity: data.contractQuantity,
    unitPriceExcludingTax: data.unitPriceExcludingTax,
    taxRate: data.taxRate,
    providedUnitPriceIncludingTax: data.unitPriceIncludingTax,
  });
  if (money.inclusivePriceMismatch) {
    throw new ValidationError(
      "Đơn giá có VAT không khớp với đơn giá chưa VAT × (1 + thuế suất). " +
        "Kiểm tra lại dữ liệu hoặc để trống để hệ thống tự tính.",
    );
  }
  return {
    organizationId: ctx.organizationId,
    tenderId,
    tenderLotId: data.tenderLotId?.trim() ? data.tenderLotId : null,
    itemCode: data.itemCode,
    itemName: data.itemName,
    description: emptyToNull(data.description),
    contractModel: emptyToNull(data.contractModel),
    approvedAlternativeModel: emptyToNull(data.approvedAlternativeModel),
    brand: emptyToNull(data.brand),
    origin: emptyToNull(data.origin),
    manufacturer: emptyToNull(data.manufacturer),
    specifications: emptyToNull(data.specifications),
    unit: data.unit,
    contractQuantity: data.contractQuantity,
    unitPriceExcludingTax: data.unitPriceExcludingTax,
    taxRate: data.taxRate,
    taxAmount: money.taxAmount,
    unitPriceIncludingTax: money.unitPriceIncludingTax,
    deliveryDeadline: parseDateInput(data.deliveryDeadline),
    warrantyMonths: data.warrantyMonths,
    serialTrackingRequired: data.serialTrackingRequired,
  };
}

async function assertLotBelongsToTender(
  ctx: AuthContext,
  tenderId: string,
  lotId: string,
) {
  const lot = await prisma.tenderLot.findFirst({
    where: { id: lotId, tenderId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!lot) throw new ValidationError("Lô không thuộc gói thầu này");
}

export async function addTenderItem(
  ctx: AuthContext,
  tenderId: string,
  input: TenderItemInput,
) {
  assertPermission(ctx, "tender.write");
  const data = tenderItemSchema.parse(input);
  const tender = await getTenderById(ctx, tenderId);
  await assertItemsMutable(prisma, ctx, tender.id);

  if (data.tenderLotId?.trim()) {
    await assertLotBelongsToTender(ctx, tender.id, data.tenderLotId);
  }

  const duplicate = await prisma.tenderItem.findUnique({
    where: {
      tenderId_itemCode: { tenderId: tender.id, itemCode: data.itemCode },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError(
      `Mã hàng hóa "${data.itemCode}" đã tồn tại trong gói thầu`,
    );
  }

  const maxOrder = await prisma.tenderItem.aggregate({
    where: { tenderId: tender.id },
    _max: { sortOrder: true },
  });

  return prisma.$transaction(async (tx) => {
    const item = await tx.tenderItem.create({
      data: {
        ...buildItemData(ctx, tender.id, data),
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "tender.item_add",
      entityType: "TenderItem",
      entityId: item.id,
      after: {
        tenderId: tender.id,
        itemCode: item.itemCode,
        itemName: item.itemName,
        contractQuantity: item.contractQuantity,
        unitPriceExcludingTax: item.unitPriceExcludingTax,
      },
    });
    return item;
  });
}

export async function updateTenderItem(
  ctx: AuthContext,
  itemId: string,
  input: TenderItemInput,
) {
  assertPermission(ctx, "tender.write");
  const data = tenderItemSchema.parse(input);

  const current = await prisma.tenderItem.findFirst({
    where: { id: itemId, organizationId: ctx.organizationId },
  });
  if (!current) throw new NotFoundError("Hàng hóa", itemId);
  await assertItemsMutable(prisma, ctx, current.tenderId);

  if (data.tenderLotId?.trim()) {
    await assertLotBelongsToTender(ctx, current.tenderId, data.tenderLotId);
  }

  if (data.itemCode !== current.itemCode) {
    const duplicate = await prisma.tenderItem.findUnique({
      where: {
        tenderId_itemCode: {
          tenderId: current.tenderId,
          itemCode: data.itemCode,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(
        `Mã hàng hóa "${data.itemCode}" đã tồn tại trong gói thầu`,
      );
    }
  }

  const next = buildItemData(ctx, current.tenderId, data);

  return prisma.$transaction(async (tx) => {
    const updated = await tx.tenderItem.update({
      where: { id: current.id },
      data: next,
    });
    const diff = buildAuditDiff(
      {
        itemCode: current.itemCode,
        itemName: current.itemName,
        tenderLotId: current.tenderLotId,
        contractModel: current.contractModel,
        unit: current.unit,
        contractQuantity: current.contractQuantity,
        unitPriceExcludingTax: current.unitPriceExcludingTax,
        taxRate: current.taxRate,
        deliveryDeadline: current.deliveryDeadline,
        warrantyMonths: current.warrantyMonths,
        serialTrackingRequired: current.serialTrackingRequired,
      },
      {
        itemCode: next.itemCode,
        itemName: next.itemName,
        tenderLotId: next.tenderLotId,
        contractModel: next.contractModel,
        unit: next.unit,
        contractQuantity: next.contractQuantity,
        unitPriceExcludingTax: next.unitPriceExcludingTax,
        taxRate: next.taxRate,
        deliveryDeadline: next.deliveryDeadline,
        warrantyMonths: next.warrantyMonths,
        serialTrackingRequired: next.serialTrackingRequired,
      },
    );
    await writeAuditLog(tx, ctx, {
      action: "tender.item_update",
      entityType: "TenderItem",
      entityId: current.id,
      before: diff.before,
      after: diff.after,
    });
    return updated;
  });
}

/**
 * Hard-delete is only allowed while the item has no business activity.
 * Checks EVERY relation that references the item (single query via _count):
 * amendments, purchase plans/allocations, receipts, returns, movements,
 * serials, deliveries, acceptances, invoices, cost allocations. If a new
 * relation is added to `TenderItem` in schema.prisma, add it here too
 * (renames are caught by the compiler — the select is typed).
 */
async function itemHasActivity(itemId: string): Promise<boolean> {
  const item = await prisma.tenderItem.findUnique({
    where: { id: itemId },
    select: {
      _count: {
        select: {
          amendmentItems: true,
          planItems: true,
          allocations: true,
          receiptItems: true,
          returnItems: true,
          movements: true,
          serialNumbers: true,
          deliveryItems: true,
          customerReturnItems: true,
          acceptanceItems: true,
          acceptanceAdjustments: true,
          salesInvoiceItems: true,
          supplierInvoiceItems: true,
          costAllocations: true,
          directCosts: true,
        },
      },
    },
  });
  if (!item) return false;
  return Object.values(item._count).some((count) => count > 0);
}

export async function deleteTenderItem(ctx: AuthContext, itemId: string) {
  assertPermission(ctx, "tender.write");
  const current = await prisma.tenderItem.findFirst({
    where: { id: itemId, organizationId: ctx.organizationId },
  });
  if (!current) throw new NotFoundError("Hàng hóa", itemId);
  await assertItemsMutable(prisma, ctx, current.tenderId);

  if (await itemHasActivity(current.id)) {
    throw new InvalidStateError(
      "Hàng hóa đã phát sinh giao dịch/điều chỉnh nên không thể xóa. " +
        "Dùng phụ lục hợp đồng để điều chỉnh số lượng về 0 nếu cần.",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.tenderItem.delete({ where: { id: current.id } });
    await writeAuditLog(tx, ctx, {
      action: "tender.item_delete",
      entityType: "TenderItem",
      entityId: current.id,
      before: {
        tenderId: current.tenderId,
        itemCode: current.itemCode,
        itemName: current.itemName,
        contractQuantity: current.contractQuantity,
      },
    });
  });
}

export async function listTenderItems(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "tender.read");
  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  return prisma.tenderItem.findMany({
    where: { tenderId: tender.id },
    orderBy: [{ sortOrder: "asc" }, { itemCode: "asc" }],
    include: { lot: { select: { id: true, code: true, name: true } } },
  });
}
