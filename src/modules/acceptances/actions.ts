"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addAcceptanceItem,
  cancelAcceptance,
  cancelAdjustment,
  confirmAcceptance,
  confirmAdjustment,
  createAcceptance,
  createAdjustment,
  deleteAcceptanceItem,
} from "./service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

export async function createAcceptanceAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let recordId: string;
  try {
    const ctx = await requireCtx();
    const record = await createAcceptance(ctx, tenderId, {
      acceptanceNumber: formString(formData, "acceptanceNumber"),
      acceptanceDate: formString(formData, "acceptanceDate"),
      description: formString(formData, "description"),
      participants: formString(formData, "participants"),
    });
    recordId = record.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/acceptances`);
  redirect(`/tenders/${tenderId}/acceptances/${recordId}`);
}

export async function addAcceptanceItemAction(
  tenderId: string,
  recordId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addAcceptanceItem(ctx, recordId, {
      tenderItemId: formString(formData, "tenderItemId"),
      quantity: formString(formData, "quantity"),
      unitPriceExcludingTax: formString(formData, "unitPriceExcludingTax"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/acceptances/${recordId}`);
  return { ok: true };
}

export async function deleteAcceptanceItemAction(
  tenderId: string,
  recordId: string,
  itemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteAcceptanceItem(ctx, itemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/acceptances/${recordId}`);
  return { ok: true };
}

export async function confirmAcceptanceAction(
  tenderId: string,
  recordId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmAcceptance(ctx, recordId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}`);
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/acceptances`);
  revalidatePath(`/tenders/${tenderId}/acceptances/${recordId}`);
  return { ok: true };
}

export async function cancelAcceptanceAction(
  tenderId: string,
  recordId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelAcceptance(ctx, recordId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/acceptances`);
  revalidatePath(`/tenders/${tenderId}/acceptances/${recordId}`);
  return { ok: true };
}

export async function createAdjustmentAction(
  tenderId: string,
  recordId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createAdjustment(ctx, recordId, {
      tenderItemId: formString(formData, "tenderItemId"),
      adjustmentNumber: formString(formData, "adjustmentNumber"),
      adjustmentDate: formString(formData, "adjustmentDate"),
      quantityDelta: formString(formData, "quantityDelta"),
      reason: formString(formData, "reason"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/acceptances/${recordId}`);
  return { ok: true };
}

export async function confirmAdjustmentAction(
  tenderId: string,
  recordId: string,
  adjustmentId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmAdjustment(ctx, adjustmentId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/acceptances/${recordId}`);
  return { ok: true };
}

export async function cancelAdjustmentAction(
  tenderId: string,
  recordId: string,
  adjustmentId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelAdjustment(ctx, adjustmentId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/acceptances/${recordId}`);
  return { ok: true };
}
