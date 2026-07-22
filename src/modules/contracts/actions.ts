"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addAmendmentItem,
  cancelAmendment,
  cancelContract,
  confirmAmendment,
  confirmContract,
  createAmendment,
  createContract,
  updateContract,
} from "./service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

function contractInputFromForm(formData: FormData) {
  return {
    contractNumber: formString(formData, "contractNumber"),
    name: formString(formData, "name"),
    signedDate: formString(formData, "signedDate"),
    effectiveDate: formString(formData, "effectiveDate"),
    expiryDate: formString(formData, "expiryDate"),
    paymentTerms: formString(formData, "paymentTerms"),
    deliveryTerms: formString(formData, "deliveryTerms"),
    warrantyTerms: formString(formData, "warrantyTerms"),
    notes: formString(formData, "notes"),
  };
}

export async function createContractAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let contractId: string;
  try {
    const ctx = await requireCtx();
    const contract = await createContract(
      ctx,
      tenderId,
      contractInputFromForm(formData),
    );
    contractId = contract.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/contracts`);
  redirect(`/tenders/${tenderId}/contracts/${contractId}`);
}

export async function updateContractAction(
  tenderId: string,
  contractId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await updateContract(ctx, contractId, contractInputFromForm(formData));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/contracts/${contractId}`);
  return { ok: true };
}

export async function confirmContractAction(
  tenderId: string,
  contractId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmContract(ctx, contractId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}`);
  revalidatePath(`/tenders/${tenderId}/contracts`);
  revalidatePath(`/tenders/${tenderId}/contracts/${contractId}`);
  return { ok: true };
}

export async function cancelContractAction(
  tenderId: string,
  contractId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelContract(ctx, contractId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/contracts`);
  revalidatePath(`/tenders/${tenderId}/contracts/${contractId}`);
  return { ok: true };
}

export async function createAmendmentAction(
  tenderId: string,
  contractId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createAmendment(ctx, contractId, {
      amendmentNumber: formString(formData, "amendmentNumber"),
      description: formString(formData, "description"),
      signedDate: formString(formData, "signedDate"),
      effectiveDate: formString(formData, "effectiveDate"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/contracts/${contractId}`);
  return { ok: true };
}

export async function addAmendmentItemAction(
  tenderId: string,
  contractId: string,
  amendmentId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addAmendmentItem(ctx, amendmentId, {
      tenderItemId: formString(formData, "tenderItemId"),
      changeType: formString(
        formData,
        "changeType",
      ) as import("./validation").AmendmentItemInput["changeType"],
      afterQuantity: formString(formData, "afterQuantity"),
      afterUnitPriceExcludingTax: formString(
        formData,
        "afterUnitPriceExcludingTax",
      ),
      afterModel: formString(formData, "afterModel"),
      afterDeliveryDeadline: formString(formData, "afterDeliveryDeadline"),
      afterText: formString(formData, "afterText"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/contracts/${contractId}`);
  return { ok: true };
}

export async function confirmAmendmentAction(
  tenderId: string,
  contractId: string,
  amendmentId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmAmendment(ctx, amendmentId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}`);
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/contracts/${contractId}`);
  return { ok: true };
}

export async function cancelAmendmentAction(
  tenderId: string,
  contractId: string,
  amendmentId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelAmendment(ctx, amendmentId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/contracts/${contractId}`);
  return { ok: true };
}
