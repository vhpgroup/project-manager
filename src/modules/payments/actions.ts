"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError, ValidationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  cancelReceipt,
  confirmReceipt,
  createReceipt,
  setReceiptAllocations,
} from "./receipt-service";
import {
  cancelSupplierPayment,
  confirmSupplierPayment,
  createSupplierPayment,
  setPaymentAllocations,
} from "./payment-service";
import {
  applyAdvance,
  cancelAdvance,
  confirmAdvance,
  createAdvance,
  removeAdvanceApplication,
} from "./advance-service";
import {
  cancelRetention,
  createGuarantee,
  createRetention,
  releaseRetention,
  setGuaranteeStatus,
} from "./extras-service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

/** Parse parallel arrays alloc_invoiceId[] / alloc_amount[] into rows. */
function allocationsFromForm(formData: FormData) {
  const invoiceIds = formData.getAll("alloc_invoiceId").map(String);
  const amounts = formData.getAll("alloc_amount").map(String);
  if (invoiceIds.length !== amounts.length) {
    throw new ValidationError("Dữ liệu phân bổ không hợp lệ");
  }
  return invoiceIds
    .map((invoiceId, index) => ({ invoiceId, amount: amounts[index] ?? "" }))
    .filter((row) => row.invoiceId && row.amount.trim() !== "");
}

// ---------- Receipts ----------

export async function createReceiptAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let receiptId: string;
  try {
    const ctx = await requireCtx();
    const receipt = await createReceipt(ctx, {
      customerId: formString(formData, "customerId"),
      receiptNumber: formString(formData, "receiptNumber"),
      receiptDate: formString(formData, "receiptDate"),
      amount: formString(formData, "amount"),
      method: (formString(formData, "method") || "BANK_TRANSFER") as never,
      reference: formString(formData, "reference"),
      notes: formString(formData, "notes"),
    });
    receiptId = receipt.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance");
  redirect(`/finance/receipts/${receiptId}`);
}

export async function setReceiptAllocationsAction(
  receiptId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await setReceiptAllocations(ctx, receiptId, {
      allocations: allocationsFromForm(formData),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/finance/receipts/${receiptId}`);
  return { ok: true };
}

export async function confirmReceiptAction(
  receiptId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmReceipt(ctx, receiptId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance");
  revalidatePath(`/finance/receipts/${receiptId}`);
  return { ok: true };
}

export async function cancelReceiptAction(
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
  revalidatePath("/finance");
  revalidatePath(`/finance/receipts/${receiptId}`);
  return { ok: true };
}

// ---------- Supplier payments ----------

export async function createSupplierPaymentAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let paymentId: string;
  try {
    const ctx = await requireCtx();
    const payment = await createSupplierPayment(ctx, {
      supplierId: formString(formData, "supplierId"),
      paymentNumber: formString(formData, "paymentNumber"),
      paymentDate: formString(formData, "paymentDate"),
      amount: formString(formData, "amount"),
      method: (formString(formData, "method") || "BANK_TRANSFER") as never,
      reference: formString(formData, "reference"),
      notes: formString(formData, "notes"),
    });
    paymentId = payment.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance");
  redirect(`/finance/payments/${paymentId}`);
}

export async function setPaymentAllocationsAction(
  paymentId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await setPaymentAllocations(ctx, paymentId, {
      allocations: allocationsFromForm(formData),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/finance/payments/${paymentId}`);
  return { ok: true };
}

export async function confirmSupplierPaymentAction(
  paymentId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmSupplierPayment(ctx, paymentId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance");
  revalidatePath(`/finance/payments/${paymentId}`);
  return { ok: true };
}

export async function cancelSupplierPaymentAction(
  paymentId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelSupplierPayment(ctx, paymentId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance");
  revalidatePath(`/finance/payments/${paymentId}`);
  return { ok: true };
}

// ---------- Advances ----------

export async function createAdvanceAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let advanceId: string;
  try {
    const ctx = await requireCtx();
    const advance = await createAdvance(ctx, {
      direction: formString(formData, "direction") as never,
      customerId: formString(formData, "customerId"),
      supplierId: formString(formData, "supplierId"),
      tenderId: formString(formData, "tenderId"),
      advanceNumber: formString(formData, "advanceNumber"),
      advanceDate: formString(formData, "advanceDate"),
      amount: formString(formData, "amount"),
      method: (formString(formData, "method") || "BANK_TRANSFER") as never,
      reference: formString(formData, "reference"),
      notes: formString(formData, "notes"),
    });
    advanceId = advance.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance/advances");
  redirect(`/finance/advances/${advanceId}`);
}

export async function confirmAdvanceAction(
  advanceId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmAdvance(ctx, advanceId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance/advances");
  revalidatePath(`/finance/advances/${advanceId}`);
  return { ok: true };
}

export async function cancelAdvanceAction(
  advanceId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelAdvance(ctx, advanceId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/finance/advances");
  revalidatePath(`/finance/advances/${advanceId}`);
  return { ok: true };
}

export async function applyAdvanceAction(
  advanceId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await applyAdvance(ctx, advanceId, {
      salesInvoiceId: formString(formData, "salesInvoiceId"),
      supplierInvoiceId: formString(formData, "supplierInvoiceId"),
      amount: formString(formData, "amount"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/finance/advances/${advanceId}`);
  return { ok: true };
}

export async function removeAdvanceApplicationAction(
  advanceId: string,
  allocationId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await removeAdvanceApplication(ctx, allocationId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/finance/advances/${advanceId}`);
  return { ok: true };
}

// ---------- Retentions & guarantees ----------

export async function createRetentionAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createRetention(ctx, tenderId, {
      salesInvoiceId: formString(formData, "salesInvoiceId"),
      description: formString(formData, "description"),
      amount: formString(formData, "amount"),
      expectedReleaseDate: formString(formData, "expectedReleaseDate"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/invoicing`);
  return { ok: true };
}

export async function releaseRetentionAction(
  tenderId: string,
  retentionId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await releaseRetention(ctx, retentionId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/invoicing`);
  return { ok: true };
}

export async function cancelRetentionAction(
  tenderId: string,
  retentionId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelRetention(ctx, retentionId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/invoicing`);
  return { ok: true };
}

export async function createGuaranteeAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createGuarantee(ctx, tenderId, {
      guaranteeType: formString(formData, "guaranteeType") as never,
      guaranteeNumber: formString(formData, "guaranteeNumber"),
      issuer: formString(formData, "issuer"),
      amount: formString(formData, "amount"),
      issueDate: formString(formData, "issueDate"),
      expiryDate: formString(formData, "expiryDate"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/invoicing`);
  return { ok: true };
}

export async function setGuaranteeStatusAction(
  tenderId: string,
  guaranteeId: string,
  status: "ACTIVE" | "RELEASED" | "CANCELLED",
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await setGuaranteeStatus(ctx, guaranteeId, status);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/invoicing`);
  return { ok: true };
}
