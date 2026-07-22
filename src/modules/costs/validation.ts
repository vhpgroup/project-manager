import { z } from "zod";
import { requiredDecimal, optionalDecimal } from "@/modules/tenders/validation";

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

export const costCategorySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập mã loại chi phí")
    .max(50)
    .regex(/^[A-Za-z0-9_.-]+$/, "Mã chỉ gồm chữ, số, gạch ngang/gạch dưới"),
  name: z.string().trim().min(1, "Vui lòng nhập tên loại chi phí").max(255),
  description: optionalString(500),
});
export type CostCategoryInput = z.input<typeof costCategorySchema>;

export const directCostSchema = z.object({
  costCategoryId: z.string().min(1, "Vui lòng chọn loại chi phí"),
  costNumber: optionalString(100),
  description: z.string().trim().min(1, "Vui lòng nhập diễn giải").max(500),
  costDate: z.string().trim().min(1, "Vui lòng nhập ngày chi phí"),
  amount: requiredDecimal({ label: "số tiền chưa VAT", min: "0.01" }),
  vatAmount: optionalDecimal({ label: "tiền VAT", min: "0" }),
  vatDeductible: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((value) => value === true || value === "true" || value === "on"),
  supplierId: z.string().optional().or(z.literal("")),
  allocationMethod: z.enum(["MANUAL", "BY_VALUE", "BY_QUANTITY"]),
  tenderLotId: z.string().optional().or(z.literal("")),
  tenderItemId: z.string().optional().or(z.literal("")),
  deliveryOrderId: z.string().optional().or(z.literal("")),
  notes: optionalString(1000),
});
export type DirectCostInput = z.input<typeof directCostSchema>;

export const manualAllocationRowSchema = z.object({
  tenderItemId: z.string().min(1),
  amount: requiredDecimal({ label: "số tiền phân bổ", min: "0.01" }),
});
export const setManualAllocationsSchema = z.object({
  allocations: z.array(manualAllocationRowSchema),
});
export type SetManualAllocationsInput = z.input<
  typeof setManualAllocationsSchema
>;
