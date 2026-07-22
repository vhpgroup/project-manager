"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addSupplierContact,
  createSupplier,
  deleteSupplierContact,
  setSupplierActive,
  updateSupplier,
} from "./service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

function supplierInputFromForm(formData: FormData) {
  return {
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    taxCode: formString(formData, "taxCode"),
    address: formString(formData, "address"),
    phone: formString(formData, "phone"),
    email: formString(formData, "email"),
    notes: formString(formData, "notes"),
  };
}

export async function createSupplierAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let supplierId: string;
  try {
    const ctx = await requireCtx();
    const supplier = await createSupplier(ctx, supplierInputFromForm(formData));
    supplierId = supplier.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/suppliers");
  redirect(`/suppliers/${supplierId}`);
}

export async function updateSupplierAction(
  supplierId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await updateSupplier(ctx, supplierId, supplierInputFromForm(formData));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/suppliers");
  revalidatePath(`/suppliers/${supplierId}`);
  return { ok: true };
}

export async function setSupplierActiveAction(
  supplierId: string,
  isActive: boolean,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await setSupplierActive(ctx, supplierId, isActive);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/suppliers");
  revalidatePath(`/suppliers/${supplierId}`);
  return { ok: true };
}

export async function addSupplierContactAction(
  supplierId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addSupplierContact(ctx, supplierId, {
      fullName: formString(formData, "fullName"),
      position: formString(formData, "position"),
      phone: formString(formData, "phone"),
      email: formString(formData, "email"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/suppliers/${supplierId}`);
  return { ok: true };
}

export async function deleteSupplierContactAction(
  supplierId: string,
  contactId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteSupplierContact(ctx, contactId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/suppliers/${supplierId}`);
  return { ok: true };
}
