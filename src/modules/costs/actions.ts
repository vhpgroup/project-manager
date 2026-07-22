"use server";

import { revalidatePath } from "next/cache";
import { AuthenticationError, ValidationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  cancelDirectCost,
  confirmDirectCost,
  createCostCategory,
  createDirectCost,
  setManualAllocations,
} from "./service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

export async function createCostCategoryAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createCostCategory(ctx, {
      code: formString(formData, "code"),
      name: formString(formData, "name"),
      description: formString(formData, "description"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/costs`);
  return { ok: true };
}

export async function createDirectCostAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createDirectCost(ctx, tenderId, {
      costCategoryId: formString(formData, "costCategoryId"),
      costNumber: formString(formData, "costNumber"),
      description: formString(formData, "description"),
      costDate: formString(formData, "costDate"),
      amount: formString(formData, "amount"),
      vatAmount: formString(formData, "vatAmount"),
      vatDeductible: formString(formData, "vatDeductible"),
      supplierId: formString(formData, "supplierId"),
      allocationMethod: formString(formData, "allocationMethod") as never,
      tenderLotId: formString(formData, "tenderLotId"),
      tenderItemId: formString(formData, "tenderItemId"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/costs`);
  return { ok: true };
}

export async function setManualAllocationsAction(
  tenderId: string,
  directCostId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    const itemIds = formData.getAll("alloc_tenderItemId").map(String);
    const amounts = formData.getAll("alloc_amount").map(String);
    if (itemIds.length !== amounts.length) {
      throw new ValidationError("Dữ liệu phân bổ không hợp lệ");
    }
    const allocations = itemIds
      .map((tenderItemId, index) => ({
        tenderItemId,
        amount: amounts[index] ?? "",
      }))
      .filter((row) => row.tenderItemId && row.amount.trim() !== "");
    await setManualAllocations(ctx, directCostId, { allocations });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/costs`);
  return { ok: true };
}

export async function confirmDirectCostAction(
  tenderId: string,
  directCostId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmDirectCost(ctx, directCostId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/costs`);
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function cancelDirectCostAction(
  tenderId: string,
  directCostId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelDirectCost(ctx, directCostId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/costs`);
  revalidatePath(`/tenders/${tenderId}/items`);
  return { ok: true };
}
