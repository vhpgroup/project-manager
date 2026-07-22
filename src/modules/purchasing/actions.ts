"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthenticationError, ValidationError } from "@/lib/errors";
import { actionError, formString, type ActionState } from "@/lib/action-state";
import { getAuthContext } from "@/modules/auth/session";
import {
  addOrderItem,
  cancelOrder,
  confirmOrder,
  createOrder,
  deleteOrderItem,
  setAllocations,
} from "./order-service";
import {
  addPlanItem,
  cancelPlan,
  confirmPlan,
  createPlan,
  deletePlanItem,
} from "./plan-service";

async function requireCtx() {
  const ctx = await getAuthContext();
  if (!ctx) throw new AuthenticationError();
  return ctx;
}

// ---------- Purchase orders ----------

export async function createOrderAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let orderId: string;
  try {
    const ctx = await requireCtx();
    const order = await createOrder(ctx, {
      supplierId: formString(formData, "supplierId"),
      orderNumber: formString(formData, "orderNumber"),
      orderDate: formString(formData, "orderDate"),
      expectedDeliveryDate: formString(formData, "expectedDeliveryDate"),
      paymentTerms: formString(formData, "paymentTerms"),
      notes: formString(formData, "notes"),
    });
    orderId = order.id;
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/purchasing");
  redirect(`/purchasing/${orderId}`);
}

export async function addOrderItemAction(
  orderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addOrderItem(ctx, orderId, {
      itemCode: formString(formData, "itemCode"),
      itemName: formString(formData, "itemName"),
      description: formString(formData, "description"),
      unit: formString(formData, "unit"),
      quantity: formString(formData, "quantity"),
      unitPriceExcludingTax: formString(formData, "unitPriceExcludingTax"),
      taxRate: formString(formData, "taxRate"),
      unitPriceIncludingTax: formString(formData, "unitPriceIncludingTax"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}`);
  return { ok: true };
}

export async function deleteOrderItemAction(
  orderId: string,
  orderItemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deleteOrderItem(ctx, orderItemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}`);
  return { ok: true };
}

/**
 * Allocation rows arrive as parallel form arrays:
 * alloc_tenderItemId[] + alloc_quantity[] (blank quantity rows are skipped).
 */
export async function setAllocationsAction(
  orderId: string,
  orderItemId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    const tenderItemIds = formData
      .getAll("alloc_tenderItemId")
      .map((value) => String(value));
    const quantities = formData
      .getAll("alloc_quantity")
      .map((value) => String(value));
    if (tenderItemIds.length !== quantities.length) {
      throw new ValidationError("Dữ liệu phân bổ không hợp lệ");
    }
    const allocations = tenderItemIds
      .map((tenderItemId, index) => ({
        tenderItemId,
        quantity: quantities[index] ?? "",
      }))
      .filter((row) => row.tenderItemId && row.quantity.trim() !== "");
    await setAllocations(ctx, orderItemId, { allocations });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/purchasing/${orderId}`);
  return { ok: true };
}

export async function confirmOrderAction(orderId: string): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmOrder(ctx, orderId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/purchasing");
  revalidatePath(`/purchasing/${orderId}`);
  return { ok: true };
}

export async function cancelOrderAction(
  orderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelOrder(ctx, orderId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/purchasing");
  revalidatePath(`/purchasing/${orderId}`);
  return { ok: true };
}

// ---------- Purchase plans ----------

export async function createPlanAction(
  tenderId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await createPlan(ctx, tenderId, {
      planNumber: formString(formData, "planNumber"),
      name: formString(formData, "name"),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/purchasing`);
  return { ok: true };
}

export async function addPlanItemAction(
  tenderId: string,
  planId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await addPlanItem(ctx, planId, {
      tenderItemId: formString(formData, "tenderItemId"),
      supplierId: formString(formData, "supplierId"),
      plannedQuantity: formString(formData, "plannedQuantity"),
      plannedUnitPriceExcludingTax: formString(
        formData,
        "plannedUnitPriceExcludingTax",
      ),
      notes: formString(formData, "notes"),
    });
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/purchasing`);
  return { ok: true };
}

export async function deletePlanItemAction(
  tenderId: string,
  planItemId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await deletePlanItem(ctx, planItemId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/purchasing`);
  return { ok: true };
}

export async function confirmPlanAction(
  tenderId: string,
  planId: string,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await confirmPlan(ctx, planId);
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/purchasing`);
  revalidatePath(`/tenders/${tenderId}/items`);
  return { ok: true };
}

export async function cancelPlanAction(
  tenderId: string,
  planId: string,
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const ctx = await requireCtx();
    await cancelPlan(ctx, planId, formString(formData, "reason"));
  } catch (error) {
    return actionError(error);
  }
  revalidatePath(`/tenders/${tenderId}/purchasing`);
  revalidatePath(`/tenders/${tenderId}/items`);
  return { ok: true };
}
