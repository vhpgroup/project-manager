"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addDeliveryItem,
  cancelDeliveryOrder,
  confirmDeliveryOrder,
  createDeliveryOrder,
  createDeliveryPlan,
  deleteDeliveryItem,
  deleteDeliveryPlan,
} from "./service";
import {
  addCustomerReturnItem,
  cancelCustomerReturn,
  confirmCustomerReturn,
  createCustomerReturn,
} from "./customer-return-service";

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

// ---------- Delivery plans ----------

export async function createDeliveryPlanAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createDeliveryPlan(ctx, tenderId, {
      planNumber: formString(formData, "planNumber"),
      name: formString(formData, "name"),
      plannedDate: formString(formData, "plannedDate"),
      description: formString(formData, "description"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  return { ok: true };
}

export async function deleteDeliveryPlanAction(
  tenderId: string,
  planId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteDeliveryPlan(ctx, planId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  return { ok: true };
}

// ---------- Delivery orders ----------

export async function createDeliveryOrderAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let orderId: string;
  try {
    const ctx = await requireCtx();
    const order = await createDeliveryOrder(ctx, tenderId, {
      deliveryNumber: formString(formData, "deliveryNumber"),
      deliveryDate: formString(formData, "deliveryDate"),
      deliveryPlanId: formString(formData, "deliveryPlanId"),
      deliveryAddress: formString(formData, "deliveryAddress"),
      receiverName: formString(formData, "receiverName"),
      vehicleInfo: formString(formData, "vehicleInfo"),
      notes: formString(formData, "notes"),
    });
    orderId = order.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  redirect(`/tenders/${tenderId}/deliveries/orders/${orderId}`);
}

export async function addDeliveryItemAction(
  tenderId: string,
  deliveryOrderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addDeliveryItem(ctx, deliveryOrderId, {
      tenderItemId: formString(formData, "tenderItemId"),
      quantity: formString(formData, "quantity"),
      serials: parseSerialsInput(formString(formData, "serials")),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/deliveries/orders/${deliveryOrderId}`);
  return { ok: true };
}

export async function deleteDeliveryItemAction(
  tenderId: string,
  deliveryOrderId: string,
  deliveryItemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteDeliveryItem(ctx, deliveryItemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/deliveries/orders/${deliveryOrderId}`);
  return { ok: true };
}

export async function confirmDeliveryOrderAction(
  tenderId: string,
  deliveryOrderId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmDeliveryOrder(ctx, deliveryOrderId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}`);
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  revalidatePath(`/tenders/${tenderId}/deliveries/orders/${deliveryOrderId}`);
  return { ok: true };
}

export async function cancelDeliveryOrderAction(
  tenderId: string,
  deliveryOrderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelDeliveryOrder(ctx, deliveryOrderId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  revalidatePath(`/tenders/${tenderId}/deliveries/orders/${deliveryOrderId}`);
  return { ok: true };
}

// ---------- Customer returns / recalls ----------

export async function createCustomerReturnAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let returnId: string;
  try {
    const ctx = await requireCtx();
    const customerReturn = await createCustomerReturn(ctx, tenderId, {
      returnType: formString(formData, "returnType") as "RETURN" | "RECALL",
      returnNumber: formString(formData, "returnNumber"),
      returnDate: formString(formData, "returnDate"),
      reason: formString(formData, "reason"),
    });
    returnId = customerReturn.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  redirect(`/tenders/${tenderId}/deliveries/returns/${returnId}`);
}

export async function addCustomerReturnItemAction(
  tenderId: string,
  customerReturnId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addCustomerReturnItem(ctx, customerReturnId, {
      tenderItemId: formString(formData, "tenderItemId"),
      quantity: formString(formData, "quantity"),
      serials: parseSerialsInput(formString(formData, "serials")),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/deliveries/returns/${customerReturnId}`);
  return { ok: true };
}

export async function confirmCustomerReturnAction(
  tenderId: string,
  customerReturnId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmCustomerReturn(ctx, customerReturnId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  revalidatePath(`/tenders/${tenderId}/deliveries/returns/${customerReturnId}`);
  return { ok: true };
}

export async function cancelCustomerReturnAction(
  tenderId: string,
  customerReturnId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelCustomerReturn(
      ctx,
      customerReturnId,
      formString(formData, "reason"),
    );
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/items`);
  revalidatePath(`/tenders/${tenderId}/deliveries`);
  revalidatePath(`/tenders/${tenderId}/deliveries/returns/${customerReturnId}`);
  return { ok: true };
}
