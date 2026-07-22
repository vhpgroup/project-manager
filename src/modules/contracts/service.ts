import { prisma } from "@/lib/db";
import {
  ConflictError,
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { d } from "@/lib/decimal";
import { buildAuditDiff, writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { emptyToNull } from "@/modules/customers/validation";
import { parseDateInput } from "@/modules/tenders/validation";
import { sumItemTotals } from "@/modules/tenders/money";
import {
  amendmentItemSchema,
  amendmentSchema,
  contractSchema,
  type AmendmentInput,
  type AmendmentItemInput,
  type ContractInput,
} from "./validation";

// ============================================================
// Contracts
// ============================================================

export async function listContracts(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "tender.read");
  return prisma.contract.findMany({
    where: { tenderId, organizationId: ctx.organizationId },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { amendments: true } } },
  });
}

export async function getContractById(ctx: AuthContext, contractId: string) {
  assertPermission(ctx, "tender.read");
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, organizationId: ctx.organizationId },
    include: {
      tender: { select: { id: true, code: true, name: true } },
      amendments: {
        orderBy: [{ effectiveDate: "asc" }, { createdAt: "asc" }],
        include: {
          items: {
            include: {
              tenderItem: {
                select: { id: true, itemCode: true, itemName: true },
              },
            },
          },
        },
      },
    },
  });
  if (!contract) throw new NotFoundError("Hợp đồng", contractId);
  return contract;
}

/**
 * Create a contract for a tender. Contract values snapshot the current item
 * totals so the original contract value stays intact even after amendments.
 */
export async function createContract(
  ctx: AuthContext,
  tenderId: string,
  input: ContractInput,
) {
  assertPermission(ctx, "tender.write");
  const data = contractSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    include: { items: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const duplicate = await prisma.contract.findUnique({
    where: {
      organizationId_contractNumber: {
        organizationId: ctx.organizationId,
        contractNumber: data.contractNumber,
      },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError(`Số hợp đồng "${data.contractNumber}" đã tồn tại`);
  }

  const totals = sumItemTotals(
    tender.items.map((item) => ({
      quantity: d(item.contractQuantity),
      unitPriceExcludingTax: d(item.unitPriceExcludingTax),
      taxRate: d(item.taxRate),
    })),
  );

  return prisma.$transaction(async (tx) => {
    const contract = await tx.contract.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        contractNumber: data.contractNumber,
        name: emptyToNull(data.name),
        signedDate: parseDateInput(data.signedDate),
        effectiveDate: parseDateInput(data.effectiveDate),
        expiryDate: parseDateInput(data.expiryDate),
        contractValueExcludingTax: totals.totalExcludingTax,
        contractTaxAmount: totals.totalTaxAmount,
        contractValueIncludingTax: totals.totalIncludingTax,
        paymentTerms: emptyToNull(data.paymentTerms),
        deliveryTerms: emptyToNull(data.deliveryTerms),
        warrantyTerms: emptyToNull(data.warrantyTerms),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "contract.create",
      entityType: "Contract",
      entityId: contract.id,
      after: {
        tenderId: tender.id,
        contractNumber: contract.contractNumber,
        contractValueExcludingTax: contract.contractValueExcludingTax,
        contractValueIncludingTax: contract.contractValueIncludingTax,
      },
    });
    return contract;
  });
}

export async function updateContract(
  ctx: AuthContext,
  contractId: string,
  input: ContractInput,
) {
  assertPermission(ctx, "tender.write");
  const data = contractSchema.parse(input);

  const current = await prisma.contract.findFirst({
    where: { id: contractId, organizationId: ctx.organizationId },
  });
  if (!current) throw new NotFoundError("Hợp đồng", contractId);
  if (current.status !== "DRAFT") {
    throw new InvalidStateError(
      "Hợp đồng đã xác nhận/hủy không thể sửa trực tiếp. Dùng phụ lục để điều chỉnh.",
    );
  }

  if (data.contractNumber !== current.contractNumber) {
    const duplicate = await prisma.contract.findUnique({
      where: {
        organizationId_contractNumber: {
          organizationId: ctx.organizationId,
          contractNumber: data.contractNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(
        `Số hợp đồng "${data.contractNumber}" đã tồn tại`,
      );
    }
  }

  const next = {
    contractNumber: data.contractNumber,
    name: emptyToNull(data.name),
    signedDate: parseDateInput(data.signedDate),
    effectiveDate: parseDateInput(data.effectiveDate),
    expiryDate: parseDateInput(data.expiryDate),
    paymentTerms: emptyToNull(data.paymentTerms),
    deliveryTerms: emptyToNull(data.deliveryTerms),
    warrantyTerms: emptyToNull(data.warrantyTerms),
    notes: emptyToNull(data.notes),
  };

  return prisma.$transaction(async (tx) => {
    const updated = await tx.contract.update({
      where: { id: current.id },
      data: next,
    });
    const diff = buildAuditDiff(
      {
        contractNumber: current.contractNumber,
        name: current.name,
        signedDate: current.signedDate,
        effectiveDate: current.effectiveDate,
        expiryDate: current.expiryDate,
        paymentTerms: current.paymentTerms,
        deliveryTerms: current.deliveryTerms,
        warrantyTerms: current.warrantyTerms,
        notes: current.notes,
      },
      next,
    );
    await writeAuditLog(tx, ctx, {
      action: "contract.update",
      entityType: "Contract",
      entityId: current.id,
      before: diff.before,
      after: diff.after,
    });
    return updated;
  });
}

/**
 * Confirm a contract: re-snapshots values from current items (still DRAFT
 * until now), freezes the item list (see assertItemsMutable) and locks the
 * document against direct edits.
 */
export async function confirmContract(ctx: AuthContext, contractId: string) {
  assertPermission(ctx, "tender.confirm");

  const current = await prisma.contract.findFirst({
    where: { id: contractId, organizationId: ctx.organizationId },
    include: { tender: { include: { items: true } } },
  });
  if (!current) throw new NotFoundError("Hợp đồng", contractId);
  if (current.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ hợp đồng ở trạng thái nháp mới xác nhận được");
  }
  if (current.tender.items.length === 0) {
    throw new ValidationError(
      "Gói thầu chưa có danh mục hàng hóa — nhập hàng hóa trước khi xác nhận hợp đồng",
    );
  }

  const totals = sumItemTotals(
    current.tender.items.map((item) => ({
      quantity: d(item.contractQuantity),
      unitPriceExcludingTax: d(item.unitPriceExcludingTax),
      taxRate: d(item.taxRate),
    })),
  );

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.contract.update({
      where: { id: current.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
        contractValueExcludingTax: totals.totalExcludingTax,
        contractTaxAmount: totals.totalTaxAmount,
        contractValueIncludingTax: totals.totalIncludingTax,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "contract.confirm",
      entityType: "Contract",
      entityId: current.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        contractValueExcludingTax: confirmed.contractValueExcludingTax,
        contractValueIncludingTax: confirmed.contractValueIncludingTax,
      },
    });
    return confirmed;
  });
}

export async function cancelContract(
  ctx: AuthContext,
  contractId: string,
  reason: string,
) {
  assertPermission(ctx, "tender.confirm");
  if (!reason.trim()) {
    throw new ValidationError("Vui lòng nhập lý do hủy hợp đồng");
  }

  const current = await prisma.contract.findFirst({
    where: { id: contractId, organizationId: ctx.organizationId },
    include: {
      amendments: { where: { status: "CONFIRMED" }, select: { id: true } },
    },
  });
  if (!current) throw new NotFoundError("Hợp đồng", contractId);
  if (current.status === "CANCELLED") {
    throw new InvalidStateError("Hợp đồng đã ở trạng thái hủy");
  }
  if (current.amendments.length > 0) {
    throw new InvalidStateError(
      "Hợp đồng còn phụ lục đã xác nhận. Hủy các phụ lục trước khi hủy hợp đồng.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.contract.update({
      where: { id: current.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "contract.cancel",
      entityType: "Contract",
      entityId: current.id,
      before: { status: current.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

// ============================================================
// Amendments (phụ lục)
// ============================================================

export async function createAmendment(
  ctx: AuthContext,
  contractId: string,
  input: AmendmentInput,
) {
  assertPermission(ctx, "tender.write");
  const data = amendmentSchema.parse(input);

  const contract = await prisma.contract.findFirst({
    where: { id: contractId, organizationId: ctx.organizationId },
    select: { id: true, status: true, contractNumber: true },
  });
  if (!contract) throw new NotFoundError("Hợp đồng", contractId);
  if (contract.status !== "CONFIRMED") {
    throw new InvalidStateError(
      "Chỉ tạo được phụ lục cho hợp đồng đã xác nhận. Hợp đồng nháp thì sửa trực tiếp.",
    );
  }

  const duplicate = await prisma.contractAmendment.findUnique({
    where: {
      contractId_amendmentNumber: {
        contractId: contract.id,
        amendmentNumber: data.amendmentNumber,
      },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ConflictError(`Số phụ lục "${data.amendmentNumber}" đã tồn tại`);
  }

  const effectiveDate = parseDateInput(data.effectiveDate);
  if (!effectiveDate) throw new ValidationError("Ngày hiệu lực không hợp lệ");

  return prisma.$transaction(async (tx) => {
    const amendment = await tx.contractAmendment.create({
      data: {
        organizationId: ctx.organizationId,
        contractId: contract.id,
        amendmentNumber: data.amendmentNumber,
        description: emptyToNull(data.description),
        signedDate: parseDateInput(data.signedDate),
        effectiveDate,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "contract.amendment_create",
      entityType: "ContractAmendment",
      entityId: amendment.id,
      after: {
        contractId: contract.id,
        amendmentNumber: amendment.amendmentNumber,
        effectiveDate: amendment.effectiveDate,
      },
    });
    return amendment;
  });
}

/**
 * Add a change line to a DRAFT amendment. The "before" values are captured
 * automatically from the CURRENT effective values so the original data is
 * preserved and the change is fully auditable.
 */
export async function addAmendmentItem(
  ctx: AuthContext,
  amendmentId: string,
  input: AmendmentItemInput,
) {
  assertPermission(ctx, "tender.write");
  const data = amendmentItemSchema.parse(input);

  const amendment = await prisma.contractAmendment.findFirst({
    where: { id: amendmentId, organizationId: ctx.organizationId },
    include: { contract: { select: { tenderId: true } } },
  });
  if (!amendment) throw new NotFoundError("Phụ lục", amendmentId);
  if (amendment.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ thêm được nội dung vào phụ lục ở trạng thái nháp");
  }

  const tenderItemId = data.tenderItemId?.trim() || null;
  let before: {
    quantity?: string;
    unitPrice?: string;
    model?: string | null;
    deadline?: Date | null;
  } = {};

  if (tenderItemId) {
    const item = await prisma.tenderItem.findFirst({
      where: {
        id: tenderItemId,
        tenderId: amendment.contract.tenderId,
        organizationId: ctx.organizationId,
      },
    });
    if (!item) throw new ValidationError("Hàng hóa không thuộc hợp đồng này");

    // Current effective values = original + previously CONFIRMED amendments.
    const { getEffectiveItemValues } = await import("./effective");
    const effectiveMap = await getEffectiveItemValues(
      ctx,
      amendment.contract.tenderId,
    );
    const effective = effectiveMap.get(item.id);
    before = {
      quantity: (effective?.quantity ?? d(item.contractQuantity)).toString(),
      unitPrice: (
        effective?.unitPriceExcludingTax ?? d(item.unitPriceExcludingTax)
      ).toString(),
      model: effective?.model ?? item.contractModel,
      deadline: effective?.deliveryDeadline ?? item.deliveryDeadline,
    };
  }

  return prisma.$transaction(async (tx) => {
    const amendmentItem = await tx.contractAmendmentItem.create({
      data: {
        organizationId: ctx.organizationId,
        amendmentId: amendment.id,
        tenderItemId,
        changeType: data.changeType,
        beforeQuantity:
          data.changeType === "QUANTITY" && before.quantity !== undefined
            ? before.quantity
            : null,
        afterQuantity:
          data.changeType === "QUANTITY" ? data.afterQuantity : null,
        beforeUnitPriceExcludingTax:
          data.changeType === "UNIT_PRICE" && before.unitPrice !== undefined
            ? before.unitPrice
            : null,
        afterUnitPriceExcludingTax:
          data.changeType === "UNIT_PRICE"
            ? data.afterUnitPriceExcludingTax
            : null,
        beforeModel: data.changeType === "MODEL" ? (before.model ?? null) : null,
        afterModel:
          data.changeType === "MODEL" ? data.afterModel?.trim() || null : null,
        beforeDeliveryDeadline:
          data.changeType === "DEADLINE" ? (before.deadline ?? null) : null,
        afterDeliveryDeadline:
          data.changeType === "DEADLINE"
            ? parseDateInput(data.afterDeliveryDeadline)
            : null,
        beforeText: null,
        afterText:
          data.changeType === "PAYMENT_TERMS" || data.changeType === "OTHER"
            ? data.afterText?.trim() || null
            : null,
        notes: data.notes?.trim() || null,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "contract.amendment_item_add",
      entityType: "ContractAmendmentItem",
      entityId: amendmentItem.id,
      after: {
        amendmentId: amendment.id,
        tenderItemId,
        changeType: data.changeType,
      },
    });
    return amendmentItem;
  });
}

export async function confirmAmendment(ctx: AuthContext, amendmentId: string) {
  assertPermission(ctx, "tender.confirm");

  const amendment = await prisma.contractAmendment.findFirst({
    where: { id: amendmentId, organizationId: ctx.organizationId },
    include: { _count: { select: { items: true } } },
  });
  if (!amendment) throw new NotFoundError("Phụ lục", amendmentId);
  if (amendment.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ phụ lục ở trạng thái nháp mới xác nhận được");
  }
  if (amendment._count.items === 0) {
    throw new ValidationError("Phụ lục chưa có nội dung điều chỉnh");
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.contractAmendment.update({
      where: { id: amendment.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "contract.amendment_confirm",
      entityType: "ContractAmendment",
      entityId: amendment.id,
      before: { status: "DRAFT" },
      after: { status: "CONFIRMED" },
    });
    return confirmed;
  });
}

export async function cancelAmendment(
  ctx: AuthContext,
  amendmentId: string,
  reason: string,
) {
  assertPermission(ctx, "tender.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy phụ lục");

  const amendment = await prisma.contractAmendment.findFirst({
    where: { id: amendmentId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!amendment) throw new NotFoundError("Phụ lục", amendmentId);
  if (amendment.status === "CANCELLED") {
    throw new InvalidStateError("Phụ lục đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.contractAmendment.update({
      where: { id: amendment.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "contract.amendment_cancel",
      entityType: "ContractAmendment",
      entityId: amendment.id,
      before: { status: amendment.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}
