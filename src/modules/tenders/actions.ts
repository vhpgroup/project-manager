"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addTenderItem,
  addTenderLot,
  createTender,
  deleteTenderItem,
  deleteTenderLot,
  setTenderStatus,
  updateTender,
  updateTenderItem,
} from "./service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

function tenderInputFromForm(formData: FormData) {
  return {
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    description: formString(formData, "description"),
    customerId: formString(formData, "customerId"),
    managerId: formString(formData, "managerId"),
    awardDecisionNumber: formString(formData, "awardDecisionNumber"),
    awardDate: formString(formData, "awardDate"),
    notes: formString(formData, "notes"),
  };
}

function itemInputFromForm(formData: FormData) {
  return {
    tenderLotId: formString(formData, "tenderLotId"),
    itemCode: formString(formData, "itemCode"),
    itemName: formString(formData, "itemName"),
    description: formString(formData, "description"),
    contractModel: formString(formData, "contractModel"),
    approvedAlternativeModel: formString(formData, "approvedAlternativeModel"),
    brand: formString(formData, "brand"),
    origin: formString(formData, "origin"),
    manufacturer: formString(formData, "manufacturer"),
    specifications: formString(formData, "specifications"),
    unit: formString(formData, "unit"),
    contractQuantity: formString(formData, "contractQuantity"),
    unitPriceExcludingTax: formString(formData, "unitPriceExcludingTax"),
    taxRate: formString(formData, "taxRate"),
    unitPriceIncludingTax: formString(formData, "unitPriceIncludingTax"),
    deliveryDeadline: formString(formData, "deliveryDeadline"),
    warrantyMonths: formString(formData, "warrantyMonths"),
    serialTrackingRequired: formString(formData, "serialTrackingRequired"),
  };
}

export async function createTenderAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let tenderId: string;
  try {
    const ctx = await requireCtx();
    const tender = await createTender(ctx, tenderInputFromForm(formData));
    tenderId = tender.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/tenders");
  redirect(`/tenders/${tenderId}`);
}

export async function updateTenderAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await updateTender(ctx, tenderId, tenderInputFromForm(formData));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/tenders");
  revalidatePath(`/tenders/${tenderId}`);
  redirect(`/tenders/${tenderId}`);
}

export async function setTenderStatusAction(
  tenderId: string,
  status: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await setTenderStatus(ctx, tenderId, status);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/tenders");
  revalidatePath(`/tenders/${tenderId}`);
  return { ok: true };
}

export async function addLotAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addTenderLot(ctx, tenderId, {
      code: formString(formData, "code"),
      name: formString(formData, "name"),
      description: formString(formData, "description"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  return { ok: true };
}

export async function deleteLotAction(
  tenderId: string,
  lotId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteTenderLot(ctx, lotId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  return { ok: true };
}

export async function addItemAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addTenderItem(ctx, tenderId, itemInputFromForm(formData));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  redirect(`/tenders/${tenderId}/items`);
}

export async function updateItemAction(
  tenderId: string,
  itemId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await updateTenderItem(ctx, itemId, itemInputFromForm(formData));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  redirect(`/tenders/${tenderId}/items`);
}

export async function deleteItemAction(
  tenderId: string,
  itemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteTenderItem(ctx, itemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  return { ok: true };
}
