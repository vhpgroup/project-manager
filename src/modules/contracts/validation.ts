import { z } from "zod";
import { optionalDecimal } from "@/modules/tenders/validation";

const optionalString = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

export const contractSchema = z.object({
  contractNumber: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập số hợp đồng")
    .max(100),
  name: optionalString(500),
  signedDate: z.string().optional().or(z.literal("")),
  effectiveDate: z.string().optional().or(z.literal("")),
  expiryDate: z.string().optional().or(z.literal("")),
  paymentTerms: optionalString(4000),
  deliveryTerms: optionalString(4000),
  warrantyTerms: optionalString(4000),
  notes: optionalString(2000),
});

export type ContractInput = z.infer<typeof contractSchema>;

export const amendmentSchema = z.object({
  amendmentNumber: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập số phụ lục")
    .max(100),
  description: optionalString(2000),
  signedDate: z.string().optional().or(z.literal("")),
  effectiveDate: z.string().trim().min(1, "Vui lòng nhập ngày hiệu lực"),
});

export type AmendmentInput = z.infer<typeof amendmentSchema>;

export const amendmentChangeTypeSchema = z.enum([
  "QUANTITY",
  "UNIT_PRICE",
  "MODEL",
  "DEADLINE",
  "PAYMENT_TERMS",
  "OTHER",
]);

export const amendmentItemSchema = z
  .object({
    tenderItemId: z.string().optional().or(z.literal("")),
    changeType: amendmentChangeTypeSchema,
    afterQuantity: optionalDecimal({
      label: "số lượng sau điều chỉnh",
      min: "0",
    }),
    afterUnitPriceExcludingTax: optionalDecimal({
      label: "đơn giá sau điều chỉnh",
      min: "0",
    }),
    afterModel: z.string().trim().max(255).optional().or(z.literal("")),
    afterDeliveryDeadline: z.string().optional().or(z.literal("")),
    afterText: z.string().trim().max(4000).optional().or(z.literal("")),
    notes: z.string().trim().max(1000).optional().or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    const needsItem = ["QUANTITY", "UNIT_PRICE", "MODEL", "DEADLINE"].includes(
      data.changeType,
    );
    if (needsItem && !data.tenderItemId?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tenderItemId"],
        message: "Loại điều chỉnh này phải gắn với một dòng hàng hóa",
      });
    }
    if (data.changeType === "QUANTITY" && data.afterQuantity === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["afterQuantity"],
        message: "Vui lòng nhập số lượng sau điều chỉnh",
      });
    }
    if (
      data.changeType === "UNIT_PRICE" &&
      data.afterUnitPriceExcludingTax === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["afterUnitPriceExcludingTax"],
        message: "Vui lòng nhập đơn giá sau điều chỉnh",
      });
    }
    if (data.changeType === "MODEL" && !data.afterModel?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["afterModel"],
        message: "Vui lòng nhập model sau điều chỉnh",
      });
    }
    if (
      data.changeType === "DEADLINE" &&
      !data.afterDeliveryDeadline?.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["afterDeliveryDeadline"],
        message: "Vui lòng nhập thời hạn giao sau điều chỉnh",
      });
    }
  });

/** Raw (pre-parse) input shape — what forms/actions provide. */
export type AmendmentItemInput = z.input<typeof amendmentItemSchema>;
