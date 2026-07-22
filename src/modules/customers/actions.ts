"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addCustomerContact,
  createCustomer,
  deleteCustomerContact,
  setCustomerActive,
  updateCustomer,
} from "./service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

function customerInputFromForm(formData: FormData) {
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

export async function createCustomerAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let customerId: string;
  try {
    const ctx = await requireCtx();
    const customer = await createCustomer(ctx, customerInputFromForm(formData));
    customerId = customer.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/customers");
  redirect(`/customers/${customerId}`);
}

export async function updateCustomerAction(
  customerId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await updateCustomer(ctx, customerId, customerInputFromForm(formData));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  return { ok: true };
}

export async function setCustomerActiveAction(
  customerId: string,
  isActive: boolean,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await setCustomerActive(ctx, customerId, isActive);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  return { ok: true };
}

export async function addCustomerContactAction(
  customerId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addCustomerContact(ctx, customerId, {
      fullName: formString(formData, "fullName"),
      position: formString(formData, "position"),
      phone: formString(formData, "phone"),
      email: formString(formData, "email"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/customers/${customerId}`);
  return { ok: true };
}

export async function deleteCustomerContactAction(
  customerId: string,
  contactId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteCustomerContact(ctx, contactId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/customers/${customerId}`);
  return { ok: true };
}
