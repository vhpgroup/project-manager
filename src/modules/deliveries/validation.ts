import { z } from "zod";
import { requiredDecimal } from "@/modules/tenders/validation";

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

export const deliveryPlanSchema = z.object({
  planNumber: optionalString(100),
  name: optionalString(255),
  plannedDate: z.string().optional().or(z.literal("")),
  description: optionalString(2000),
});
export type DeliveryPlanInput = z.input<typeof deliveryPlanSchema>;

export const deliveryOrderSchema = z.object({
  deliveryNumber: optionalString(100),
  deliveryDate: z.string().trim().min(1, "Vui lòng nhập ngày giao"),
  deliveryPlanId: z.string().optional().or(z.literal("")),
  deliveryAddress: optionalString(500),
  receiverName: optionalString(255),
  vehicleInfo: optionalString(255),
  notes: optionalString(2000),
});
export type DeliveryOrderInput = z.input<typeof deliveryOrderSchema>;

export const deliveryItemSchema = z.object({
  tenderItemId: z.string().min(1, "Vui lòng chọn hàng hóa"),
  quantity: requiredDecimal({ label: "số lượng giao", min: "0.001" }),
  serials: z.array(z.string().trim().min(1).max(100)).optional(),
  notes: optionalString(500),
});
export type DeliveryItemInput = z.input<typeof deliveryItemSchema>;

export const customerReturnSchema = z.object({
  returnType: z.enum(["RETURN", "RECALL"]),
  returnNumber: optionalString(100),
  returnDate: z.string().trim().min(1, "Vui lòng nhập ngày"),
  reason: optionalString(1000),
});
export type CustomerReturnInput = z.input<typeof customerReturnSchema>;

export const customerReturnItemSchema = z.object({
  tenderItemId: z.string().min(1, "Vui lòng chọn hàng hóa"),
  quantity: requiredDecimal({ label: "số lượng", min: "0.001" }),
  serials: z.array(z.string().trim().min(1).max(100)).optional(),
  notes: optionalString(500),
});
export type CustomerReturnItemInput = z.input<typeof customerReturnItemSchema>;
