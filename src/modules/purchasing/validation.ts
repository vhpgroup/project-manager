import { z } from "zod";
import {
  optionalDecimal,
  requiredDecimal,
} from "@/modules/tenders/validation";

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

// ---------- Purchase plan ----------

export const purchasePlanSchema = z.object({
  planNumber: optionalString(100), // auto-generated when blank
  name: optionalString(255),
  notes: optionalString(2000),
});
export type PurchasePlanInput = z.input<typeof purchasePlanSchema>;

export const purchasePlanItemSchema = z.object({
  tenderItemId: z.string().min(1, "Vui lòng chọn hàng hóa"),
  supplierId: z.string().optional().or(z.literal("")),
  plannedQuantity: requiredDecimal({ label: "số lượng kế hoạch", min: "0.001" }),
  plannedUnitPriceExcludingTax: requiredDecimal({
    label: "đơn giá mua kế hoạch (chưa VAT)",
    min: "0",
  }),
  notes: optionalString(1000),
});
export type PurchasePlanItemInput = z.input<typeof purchasePlanItemSchema>;

// ---------- Purchase order ----------

export const purchaseOrderSchema = z.object({
  supplierId: z.string().min(1, "Vui lòng chọn nhà cung cấp"),
  orderNumber: optionalString(100), // auto-generated when blank
  orderDate: z.string().trim().min(1, "Vui lòng nhập ngày đặt hàng"),
  expectedDeliveryDate: z.string().optional().or(z.literal("")),
  paymentTerms: optionalString(2000),
  notes: optionalString(2000),
});
export type PurchaseOrderInput = z.input<typeof purchaseOrderSchema>;

export const purchaseOrderItemSchema = z.object({
  itemCode: optionalString(100),
  itemName: z.string().trim().min(1, "Vui lòng nhập tên hàng hóa").max(500),
  description: optionalString(2000),
  unit: z.string().trim().min(1, "Vui lòng nhập đơn vị tính").max(50),
  quantity: requiredDecimal({ label: "số lượng", min: "0.001" }),
  unitPriceExcludingTax: requiredDecimal({
    label: "đơn giá chưa VAT",
    min: "0",
  }),
  taxRate: requiredDecimal({ label: "thuế suất VAT", min: "0" }),
  unitPriceIncludingTax: optionalDecimal({
    label: "đơn giá có VAT",
    min: "0",
  }),
});
export type PurchaseOrderItemInput = z.input<typeof purchaseOrderItemSchema>;

/** One allocation row: tender item + quantity. */
export const allocationRowSchema = z.object({
  tenderItemId: z.string().min(1),
  quantity: requiredDecimal({ label: "số lượng phân bổ", min: "0.001" }),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export const setAllocationsSchema = z.object({
  allocations: z.array(allocationRowSchema),
});
export type SetAllocationsInput = z.input<typeof setAllocationsSchema>;

// ---------- Goods receipt ----------

export const goodsReceiptSchema = z.object({
  receiptNumber: optionalString(100),
  receiptDate: z.string().trim().min(1, "Vui lòng nhập ngày nhận hàng"),
  notes: optionalString(2000),
});
export type GoodsReceiptInput = z.input<typeof goodsReceiptSchema>;

export const goodsReceiptItemSchema = z.object({
  purchaseOrderItemId: z.string().min(1),
  tenderItemId: z.string().min(1),
  quantity: requiredDecimal({ label: "số lượng nhận", min: "0.001" }),
  serials: z.array(z.string().trim().min(1).max(100)).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});
export type GoodsReceiptItemInput = z.input<typeof goodsReceiptItemSchema>;

// ---------- Supplier return ----------

export const supplierReturnSchema = z.object({
  supplierId: z.string().min(1, "Vui lòng chọn nhà cung cấp"),
  purchaseOrderId: z.string().optional().or(z.literal("")),
  returnNumber: optionalString(100),
  returnDate: z.string().trim().min(1, "Vui lòng nhập ngày trả hàng"),
  reason: optionalString(1000),
});
export type SupplierReturnInput = z.input<typeof supplierReturnSchema>;

export const supplierReturnItemSchema = z.object({
  tenderItemId: z.string().min(1),
  purchaseOrderItemId: z.string().optional().or(z.literal("")),
  quantity: requiredDecimal({ label: "số lượng trả", min: "0.001" }),
  serials: z.array(z.string().trim().min(1).max(100)).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});
export type SupplierReturnItemInput = z.input<typeof supplierReturnItemSchema>;
