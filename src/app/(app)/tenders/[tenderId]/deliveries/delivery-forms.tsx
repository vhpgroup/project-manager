"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function DeliveryPlanForm({
  action,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Thêm đợt giao dự kiến
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Số kế hoạch (tự sinh)" htmlFor="dp-number">
          <input id="dp-number" name="planNumber" className={inputClass} />
        </Field>
        <Field label="Tên đợt giao" htmlFor="dp-name" className="sm:col-span-2">
          <input id="dp-name" name="name" className={inputClass} placeholder="VD: Đợt 1 — thiết bị chẩn đoán" />
        </Field>
        <Field label="Ngày dự kiến" htmlFor="dp-date">
          <input id="dp-date" name="plannedDate" type="date" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Thêm đợt giao</SubmitButton>
    </form>
  );
}

export function DeliveryOrderForm({
  action,
  plans,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  plans: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Tạo phiếu giao hàng
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Số phiếu (tự sinh)" htmlFor="do-number">
          <input id="do-number" name="deliveryNumber" className={inputClass} placeholder="DO-2026-…" />
        </Field>
        <Field
          label="Ngày giao"
          htmlFor="do-date"
          required
          error={state?.fieldErrors?.deliveryDate}
        >
          <input
            id="do-date"
            name="deliveryDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field label="Thuộc đợt giao" htmlFor="do-plan" className="sm:col-span-2">
          <select id="do-plan" name="deliveryPlanId" className={inputClass}>
            <option value="">— Không thuộc đợt nào —</option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Địa điểm giao" htmlFor="do-address">
          <input id="do-address" name="deliveryAddress" className={inputClass} />
        </Field>
        <Field label="Người nhận" htmlFor="do-receiver">
          <input id="do-receiver" name="receiverName" className={inputClass} />
        </Field>
        <Field label="Phương tiện" htmlFor="do-vehicle">
          <input id="do-vehicle" name="vehicleInfo" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Tạo phiếu giao (nháp)</SubmitButton>
    </form>
  );
}

export function CustomerReturnForm({
  action,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Tạo phiếu trả lại / thu hồi
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Loại" htmlFor="cr-type">
          <select id="cr-type" name="returnType" className={inputClass}>
            <option value="RETURN">Khách hàng trả lại</option>
            <option value="RECALL">Doanh nghiệp thu hồi</option>
          </select>
        </Field>
        <Field label="Số phiếu (tự sinh)" htmlFor="cr-number">
          <input id="cr-number" name="returnNumber" className={inputClass} />
        </Field>
        <Field
          label="Ngày"
          htmlFor="cr-date"
          required
          error={state?.fieldErrors?.returnDate}
        >
          <input
            id="cr-date"
            name="returnDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
        <Field label="Lý do" htmlFor="cr-reason">
          <input id="cr-reason" name="reason" className={inputClass} />
        </Field>
      </div>
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Tạo phiếu (nháp)</SubmitButton>
    </form>
  );
}

/** Shared line form for delivery orders and customer returns. */
export function QuantitySerialItemForm({
  action,
  itemOptions,
  quantityLabel,
  submitLabel,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  itemOptions: { id: string; label: string }[];
  quantityLabel: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);

  return (
    <form
      action={formAction}
      className="rounded-lg border border-dashed border-slate-300 p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field
          label="Hàng hóa"
          htmlFor="qs-item"
          required
          error={state?.fieldErrors?.tenderItemId}
          className="sm:col-span-2"
        >
          <select id="qs-item" name="tenderItemId" className={inputClass}>
            <option value="">— Chọn hàng hóa —</option>
            {itemOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={quantityLabel}
          htmlFor="qs-quantity"
          required
          error={state?.fieldErrors?.quantity}
        >
          <input
            id="qs-quantity"
            name="quantity"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
      </div>
      <Field
        label="Serial (mỗi dòng một serial — chỉ với hàng bắt buộc serial)"
        htmlFor="qs-serials"
        className="mt-3"
      >
        <textarea id="qs-serials" name="serials" rows={2} className={inputClass} />
      </Field>
      <div className="mt-3 space-y-2">
        <FormError message={state?.error} />
        <SubmitButton variant="secondary">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
