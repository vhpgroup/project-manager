"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addReceiptItem,
  cancelReceipt,
  confirmReceipt,
  createReceipt,
  deleteReceiptItem,
} from "./receipt-service";
import {
  addReturnItem,
  cancelReturn,
  confirmReturn,
  createReturn,
} from "./return-service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

function parseSerialsInput(raw: string): string[] | undefined {
  const serials = raw
    .split(/[\n,;]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  return serials.length > 0 ? serials : undefined;
}

// ---------- Goods receipts ----------

export async function createReceiptAction(
  orderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let receiptId: string;
  try {
    const ctx = await requireCtx();
    const receipt = await createReceipt(ctx, orderId, {
      receiptNumber: formString(formData, "receiptNumber"),
      receiptDate: formString(formData, "receiptDate"),
      notes: formString(formData, "notes"),
    });
    receiptId = receipt.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}`);
  redirect(`/purchasing/${orderId}/receipts/${receiptId}`);
}

export async function addReceiptItemAction(
  orderId: string,
  receiptId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    // pairKey = "<purchaseOrderItemId>:<tenderItemId>"
    const pairKey = formString(formData, "pairKey");
    const [purchaseOrderItemId = "", tenderItemId = ""] = pairKey.split(":");
    await addReceiptItem(ctx, receiptId, {
      purchaseOrderItemId,
      tenderItemId,
      quantity: formString(formData, "quantity"),
      serials: parseSerialsInput(formString(formData, "serials")),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}/receipts/${receiptId}`);
  return { ok: true };
}

export async function deleteReceiptItemAction(
  orderId: string,
  receiptId: string,
  receiptItemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteReceiptItem(ctx, receiptItemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}/receipts/${receiptId}`);
  return { ok: true };
}

export async function confirmReceiptAction(
  orderId: string,
  receiptId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmReceipt(ctx, receiptId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}`);
  revalidatePath(`/purchasing/${orderId}/receipts/${receiptId}`);
  return { ok: true };
}

export async function cancelReceiptAction(
  orderId: string,
  receiptId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelReceipt(ctx, receiptId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}`);
  revalidatePath(`/purchasing/${orderId}/receipts/${receiptId}`);
  return { ok: true };
}

// ---------- Supplier returns ----------

export async function createReturnAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let returnId: string;
  try {
    const ctx = await requireCtx();
    const supplierReturn = await createReturn(ctx, {
      supplierId: formString(formData, "supplierId"),
      purchaseOrderId: formString(formData, "purchaseOrderId"),
      returnNumber: formString(formData, "returnNumber"),
      returnDate: formString(formData, "returnDate"),
      reason: formString(formData, "reason"),
    });
    returnId = supplierReturn.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/purchasing/returns");
  redirect(`/purchasing/returns/${returnId}`);
}

export async function addReturnItemAction(
  returnId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addReturnItem(ctx, returnId, {
      tenderItemId: formString(formData, "tenderItemId"),
      purchaseOrderItemId: formString(formData, "purchaseOrderItemId"),
      quantity: formString(formData, "quantity"),
      serials: parseSerialsInput(formString(formData, "serials")),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/returns/${returnId}`);
  return { ok: true };
}

export async function confirmReturnAction(
  returnId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmReturn(ctx, returnId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/purchasing/returns");
  revalidatePath(`/purchasing/returns/${returnId}`);
  return { ok: true };
}

export async function cancelReturnAction(
  returnId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelReturn(ctx, returnId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/purchasing/returns");
  revalidatePath(`/purchasing/returns/${returnId}`);
  return { ok: true };
}
