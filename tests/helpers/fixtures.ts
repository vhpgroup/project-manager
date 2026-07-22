import { createCustomer } from "@/modules/customers/service";
import { createSupplier } from "@/modules/suppliers/service";
import { addTenderItem, createTender } from "@/modules/tenders/service";
import {
  addOrderItem,
  confirmOrder,
  createOrder,
  setAllocations,
} from "@/modules/purchasing/order-service";
import {
  addReceiptItem,
  confirmReceipt,
  createReceipt,
} from "@/modules/inventory/receipt-service";
import type { AuthContext } from "@/modules/permissions/service";
import { buildAuthContext, createTestOrganization, createTestUser } from "./db";

/**
 * Business fixtures shared by Phase 3+ tests: a tender with received stock,
 * ready for deliveries and acceptances.
 */

export interface StockedTender {
  ctx: AuthContext; // ADMIN của org
  orgId: string;
  customerId: string;
  tenderId: string;
  itemId: string; // hàng thường — hợp đồng 10, đã nhận 10
  serialItemId: string; // hàng serial — hợp đồng 3, đã nhận 3 (SN-1..SN-3)
  supplierId: string;
  purchaseOrderId: string;
}

export const FIXTURE_SERIALS = ["SN-1", "SN-2", "SN-3"];

export async function setupStockedTender(): Promise<StockedTender> {
  const org = await createTestOrganization();
  const { user } = await createTestUser({
    organizationId: org.id,
    roleCodes: ["ADMIN"],
  });
  const ctx = await buildAuthContext(user.id);

  const customer = await createCustomer(ctx, { code: "KH", name: "KH Fixture" });
  const tender = await createTender(ctx, {
    code: "GT-STOCK",
    name: "Gói có hàng trong kho",
    customerId: customer.id,
  });

  const item = await addTenderItem(ctx, tender.id, {
    itemCode: "HH-T",
    itemName: "Thiết bị thường",
    unit: "Cái",
    contractQuantity: "10",
    unitPriceExcludingTax: "1000000",
    taxRate: "10",
  });
  const serialItem = await addTenderItem(ctx, tender.id, {
    itemCode: "HH-S",
    itemName: "Thiết bị serial",
    unit: "Cái",
    contractQuantity: "3",
    unitPriceExcludingTax: "50000000",
    taxRate: "8",
    serialTrackingRequired: "true",
  });

  const supplier = await createSupplier(ctx, { code: "NCC", name: "NCC Fixture" });
  const order = await createOrder(ctx, {
    supplierId: supplier.id,
    orderDate: "2026-07-01",
  });
  const line = await addOrderItem(ctx, order.id, {
    itemName: "Thiết bị thường",
    unit: "Cái",
    quantity: "10",
    unitPriceExcludingTax: "900000",
    taxRate: "10",
  });
  await setAllocations(ctx, line.id, {
    allocations: [{ tenderItemId: item.id, quantity: "10" }],
  });
  const serialLine = await addOrderItem(ctx, order.id, {
    itemName: "Thiết bị serial",
    unit: "Cái",
    quantity: "3",
    unitPriceExcludingTax: "45000000",
    taxRate: "8",
  });
  await setAllocations(ctx, serialLine.id, {
    allocations: [{ tenderItemId: serialItem.id, quantity: "3" }],
  });
  await confirmOrder(ctx, order.id);

  const receipt = await createReceipt(ctx, order.id, {
    receiptDate: "2026-07-05",
  });
  await addReceiptItem(ctx, receipt.id, {
    purchaseOrderItemId: line.id,
    tenderItemId: item.id,
    quantity: "10",
  });
  await addReceiptItem(ctx, receipt.id, {
    purchaseOrderItemId: serialLine.id,
    tenderItemId: serialItem.id,
    quantity: "3",
    serials: FIXTURE_SERIALS,
  });
  await confirmReceipt(ctx, receipt.id);

  return {
    ctx,
    orgId: org.id,
    customerId: customer.id,
    tenderId: tender.id,
    itemId: item.id,
    serialItemId: serialItem.id,
    supplierId: supplier.id,
    purchaseOrderId: order.id,
  };
}
