"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addSalesInvoiceItem,
  cancelSalesInvoice,
  confirmSalesInvoice,
  createSalesInvoice,
  deleteSalesInvoiceItem,
} from "./sales-service";
import {
  addSupplierInvoiceItem,
  cancelSupplierInvoice,
  confirmSupplierInvoice,
  createSupplierInvoice,
  deleteSupplierInvoiceItem,
} from "./supplier-service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

// ---------- Sales invoices ----------

export async function createSalesInvoiceAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let invoiceId: string;
  try {
    const ctx = await requireCtx();
    const invoice = await createSalesInvoice(ctx, tenderId, {
      invoiceNumber: formString(formData, "invoiceNumber"),
      invoiceSeries: formString(formData, "invoiceSeries"),
      invoiceDate: formString(formData, "invoiceDate"),
      dueDate: formString(formData, "dueDate"),
      notes: formString(formData, "notes"),
    });
    invoiceId = invoice.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/invoicing`);
  redirect(`/invoices/${invoiceId}`);
}

export async function addSalesInvoiceItemAction(
  invoiceId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addSalesInvoiceItem(ctx, invoiceId, {
      tenderItemId: formString(formData, "tenderItemId"),
      description: formString(formData, "description"),
      unit: formString(formData, "unit"),
      quantity: formString(formData, "quantity"),
      unitPriceExcludingTax: formString(formData, "unitPriceExcludingTax"),
      taxRate: formString(formData, "taxRate"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true };
}

export async function deleteSalesInvoiceItemAction(
  invoiceId: string,
  itemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteSalesInvoiceItem(ctx, itemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true };
}

export async function confirmSalesInvoiceAction(
  invoiceId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmSalesInvoice(ctx, invoiceId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true };
}

export async function cancelSalesInvoiceAction(
  invoiceId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelSalesInvoice(ctx, invoiceId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true };
}

// ---------- Supplier invoices ----------

export async function createSupplierInvoiceAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let invoiceId: string;
  try {
    const ctx = await requireCtx();
    const invoice = await createSupplierInvoice(ctx, {
      supplierId: formString(formData, "supplierId"),
      purchaseOrderId: formString(formData, "purchaseOrderId"),
      invoiceNumber: formString(formData, "invoiceNumber"),
      invoiceSeries: formString(formData, "invoiceSeries"),
      invoiceDate: formString(formData, "invoiceDate"),
      dueDate: formString(formData, "dueDate"),
      notes: formString(formData, "notes"),
    });
    invoiceId = invoice.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/purchasing/invoices");
  redirect(`/purchasing/invoices/${invoiceId}`);
}

export async function addSupplierInvoiceItemAction(
  invoiceId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addSupplierInvoiceItem(ctx, invoiceId, {
      tenderItemId: formString(formData, "tenderItemId"),
      description: formString(formData, "description"),
      unit: formString(formData, "unit"),
      quantity: formString(formData, "quantity"),
      unitPriceExcludingTax: formString(formData, "unitPriceExcludingTax"),
      taxRate: formString(formData, "taxRate"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/invoices/${invoiceId}`);
  return { ok: true };
}

export async function deleteSupplierInvoiceItemAction(
  invoiceId: string,
  itemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteSupplierInvoiceItem(ctx, itemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/invoices/${invoiceId}`);
  return { ok: true };
}

export async function confirmSupplierInvoiceAction(
  invoiceId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmSupplierInvoice(ctx, invoiceId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/invoices/${invoiceId}`);
  return { ok: true };
}

export async function cancelSupplierInvoiceAction(
  invoiceId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelSupplierInvoice(ctx, invoiceId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/invoices/${invoiceId}`);
  return { ok: true };
}
