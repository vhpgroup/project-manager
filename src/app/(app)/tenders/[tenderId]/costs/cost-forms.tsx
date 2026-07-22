"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/lib/action-state";
import { Field, FormError, SubmitButton, inputClass } from "@/components/form";

export function CostCategoryForm({
  action,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <div className="w-36">
        <label className="block text-xs font-medium text-slate-600">Mã loại</label>
        <input name="code" className={inputClass} placeholder="VAN_CHUYEN" />
      </div>
      <div className="min-w-56 flex-1">
        <label className="block text-xs font-medium text-slate-600">Tên loại chi phí</label>
        <input name="name" className={inputClass} placeholder="Vận chuyển & bốc xếp" />
      </div>
      <SubmitButton variant="secondary">Thêm loại</SubmitButton>
      {state?.error ? (
        <p className="w-full text-xs text-red-600">{state.error}</p>
      ) : null}
    </form>
  );
}

export function DirectCostForm({
  action,
  categories,
  suppliers,
  lots,
  items,
}: {
  action: (
    prev: ActionState | undefined,
    formData: FormData,
  ) => Promise<ActionState>;
  categories: { id: string; label: string }[];
  suppliers: { id: string; label: string }[];
  lots: { id: string; label: string }[];
  items: { id: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [method, setMethod] = useState("BY_VALUE");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Ghi nhận chi phí trực tiếp
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field
          label="Loại chi phí"
          htmlFor="dc-category"
          required
          error={state?.fieldErrors?.costCategoryId}
        >
          <select id="dc-category" name="costCategoryId" className={inputClass}>
            <option value="">— Chọn loại —</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Diễn giải"
          htmlFor="dc-description"
          required
          error={state?.fieldErrors?.description}
          className="sm:col-span-2"
        >
          <input id="dc-description" name="description" className={inputClass} placeholder="VD: Vận chuyển thiết bị đợt 1" />
        </Field>
        <Field
          label="Ngày"
          htmlFor="dc-date"
          required
          error={state?.fieldErrors?.costDate}
        >
          <input id="dc-date" name="costDate" type="date" defaultValue={today} className={inputClass} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field
          label="Số tiền chưa VAT"
          htmlFor="dc-amount"
          required
          error={state?.fieldErrors?.amount}
        >
          <input id="dc-amount" name="amount" inputMode="decimal" className={inputClass} />
        </Field>
        <Field label="Tiền VAT" htmlFor="dc-vat" error={state?.fieldErrors?.vatAmount}>
          <input id="dc-vat" name="vatAmount" inputMode="decimal" className={inputClass} />
        </Field>
        <Field label="VAT được khấu trừ?" htmlFor="dc-deductible">
          <label className="flex h-9 items-center gap-2 text-sm text-slate-600">
            <input
              id="dc-deductible"
              name="vatDeductible"
              type="checkbox"
              defaultChecked
              className="h-4 w-4 rounded border-slate-300"
            />
            Được khấu trừ (không tính vào chi phí)
          </label>
        </Field>
        <Field label="Bên cung cấp" htmlFor="dc-supplier">
          <select id="dc-supplier" name="supplierId" className={inputClass}>
            <option value="">— Không —</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Phương thức phân bổ" htmlFor="dc-method">
          <select
            id="dc-method"
            name="allocationMethod"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            className={inputClass}
          >
            <option value="BY_VALUE">Theo giá trị (BY_VALUE)</option>
            <option value="BY_QUANTITY">Theo số lượng (BY_QUANTITY)</option>
            <option value="MANUAL">Nhập tay (MANUAL)</option>
          </select>
        </Field>
        <Field label="Phạm vi: lô (tùy chọn)" htmlFor="dc-lot">
          <select id="dc-lot" name="tenderLotId" className={inputClass}>
            <option value="">— Toàn gói —</option>
            {lots.map((lot) => (
              <option key={lot.id} value={lot.id}>
                {lot.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Phạm vi: dòng hàng (tùy chọn)" htmlFor="dc-item">
          <select id="dc-item" name="tenderItemId" className={inputClass}>
            <option value="">— Không giới hạn —</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {method === "MANUAL" ? (
        <p className="text-xs text-amber-700">
          Với MANUAL: tạo chi phí (nháp) xong nhập phân bổ từng dòng bên dưới,
          tổng phân bổ phải đúng bằng chi phí hiệu dụng.
        </p>
      ) : null}
      <FormError message={state?.error} />
      <SubmitButton variant="secondary">Ghi nhận chi phí (nháp)</SubmitButton>
    </form>
  );
}
