"use client";

import { useActionState, useState } from "react";
import { createReturnAction } from "@/modules/inventory/actions";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function NewReturnForm({
  suppliers,
  orders,
}: {
  suppliers: { id: string; label: string }[];
  orders: { id: string; supplierId: string; label: string }[];
}) {
  const [state, formAction] = useActionState(createReturnAction, undefined);
  const [supplierId, setSupplierId] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  const supplierOrders = orders.filter(
    (order) => !supplierId || order.supplierId === supplierId,
  );

  return (
    <form action={formAction} className="space-y-4">
      <Field
        label="Nhà cung cấp"
        htmlFor="supplierId"
        required
        error={state?.fieldErrors?.supplierId}
      >
        <select
          id="supplierId"
          name="supplierId"
          value={supplierId}
          onChange={(event) => setSupplierId(event.target.value)}
          className={inputClass}
        >
          <option value="">— Chọn nhà cung cấp —</option>
          {suppliers.map((supplier) => (
            <option key={supplier.id} value={supplier.id}>
              {supplier.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Đơn mua liên quan (không bắt buộc)" htmlFor="purchaseOrderId">
        <select id="purchaseOrderId" name="purchaseOrderId" className={inputClass}>
          <option value="">— Không gắn đơn mua —</option>
          {supplierOrders.map((order) => (
            <option key={order.id} value={order.id}>
              {order.label}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Số phiếu (tự sinh nếu bỏ trống)" htmlFor="returnNumber">
          <input id="returnNumber" name="returnNumber" className={inputClass} placeholder="SR-2026-…" />
        </Field>
        <Field
          label="Ngày trả"
          htmlFor="returnDate"
          required
          error={state?.fieldErrors?.returnDate}
        >
          <input
            id="returnDate"
            name="returnDate"
            type="date"
            defaultValue={today}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="Lý do trả" htmlFor="reason">
        <textarea
          id="reason"
          name="reason"
          rows={2}
          className={inputClass}
          placeholder="VD: Hàng lỗi, sai model so với đơn đặt"
        />
      </Field>

      <FormError message={state?.error} />
      <SubmitButton>Tạo phiếu trả (nháp)</SubmitButton>
    </form>
  );
}
