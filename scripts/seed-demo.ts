/**
 * Demo lifecycle seed: builds one tender through the full Phase 1-4 flow
 * USING THE REAL SERVICES (movements, guards, audit — everything real).
 *
 * Run:  pnpm exec tsx scripts/seed-demo.ts
 * Idempotent-ish: skips when the demo tender already exists.
 */
import { prisma } from "../src/lib/db";
import type { AuthContext } from "../src/modules/permissions/service";
import { createCustomer } from "../src/modules/customers/service";
import { createSupplier } from "../src/modules/suppliers/service";
import {
  addTenderItem,
  addTenderLot,
  createTender,
} from "../src/modules/tenders/service";
import {
  addAmendmentItem,
  confirmAmendment,
  confirmContract,
  createAmendment,
  createContract,
} from "../src/modules/contracts/service";
import {
  addPlanItem,
  confirmPlan,
  createPlan,
} from "../src/modules/purchasing/plan-service";
import {
  addOrderItem,
  confirmOrder,
  createOrder,
  setAllocations,
} from "../src/modules/purchasing/order-service";
import {
  addReceiptItem,
  confirmReceipt as confirmGoodsReceipt,
  createReceipt as createGoodsReceipt,
} from "../src/modules/inventory/receipt-service";
import {
  addReturnItem,
  confirmReturn,
  createReturn,
} from "../src/modules/inventory/return-service";
import {
  addDeliveryItem,
  confirmDeliveryOrder,
  createDeliveryOrder,
  createDeliveryPlan,
} from "../src/modules/deliveries/service";
import {
  addCustomerReturnItem,
  confirmCustomerReturn,
  createCustomerReturn,
} from "../src/modules/deliveries/customer-return-service";
import {
  addAcceptanceItem,
  confirmAcceptance,
  confirmAdjustment,
  createAcceptance,
  createAdjustment,
} from "../src/modules/acceptances/service";
import {
  addSalesInvoiceItem,
  confirmSalesInvoice,
  createSalesInvoice,
} from "../src/modules/invoicing/sales-service";
import {
  addSupplierInvoiceItem,
  confirmSupplierInvoice,
  createSupplierInvoice,
} from "../src/modules/invoicing/supplier-service";
import {
  confirmReceipt as confirmCashReceipt,
  createReceipt as createCashReceipt,
  setReceiptAllocations,
} from "../src/modules/payments/receipt-service";
import {
  confirmSupplierPayment,
  createSupplierPayment,
  setPaymentAllocations,
} from "../src/modules/payments/payment-service";
import {
  applyAdvance,
  confirmAdvance,
  createAdvance,
} from "../src/modules/payments/advance-service";
import {
  createGuarantee,
  createRetention,
} from "../src/modules/payments/extras-service";

async function buildCtx(email: string): Promise<AuthContext> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { email },
    include: {
      roles: {
        include: {
          role: { include: { permissions: { include: { permission: true } } } },
        },
      },
    },
  });
  return {
    userId: user.id,
    organizationId: user.organizationId,
    email: user.email,
    fullName: user.fullName,
    roleCodes: user.roles.map((r) => r.role.code),
    permissionCodes: new Set(
      user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.code)),
    ),
    sessionId: "seed-demo",
  };
}

async function main() {
  const ctx = await buildCtx("admin@demo.local");

  const existing = await prisma.tender.findFirst({
    where: { organizationId: ctx.organizationId, code: "GT-2026-001" },
  });
  if (existing) {
    console.log("GT-2026-001 đã tồn tại — chỉ chạy phần bổ sung (chi phí + bộ 2)…");
    await seedSupplements(ctx);
    return;
  }

  console.log("1/9 Khách hàng & nhà cung cấp…");
  const customer = await createCustomer(ctx, {
    code: "KH-BVDK-TW",
    name: "Bệnh viện Đa khoa Trung ương",
    taxCode: "0100150619",
    address: "Số 1 Tràng Thi, Hoàn Kiếm, Hà Nội",
    phone: "024 3825 3531",
  });
  const ge = await createSupplier(ctx, {
    code: "NCC-GEHC",
    name: "Công ty TNHH GE Healthcare Việt Nam",
    taxCode: "0301234567",
  });
  const mediland = await createSupplier(ctx, {
    code: "NCC-MEDILAND",
    name: "Công ty CP Thiết bị Y tế Mediland",
    taxCode: "0109876543",
  });

  console.log("2/9 Gói thầu + danh mục + hợp đồng + phụ lục…");
  const tender = await createTender(ctx, {
    code: "GT-2026-001",
    name: "Cung cấp và lắp đặt thiết bị y tế cho khoa Chẩn đoán hình ảnh và khoa Ngoại năm 2026",
    customerId: customer.id,
    awardDecisionNumber: "1268/QĐ-BVĐKTW",
    awardDate: "2026-02-15",
  });
  const lot1 = await addTenderLot(ctx, tender.id, {
    code: "LO-01",
    name: "Thiết bị chẩn đoán hình ảnh",
  });
  const lot2 = await addTenderLot(ctx, tender.id, {
    code: "LO-02",
    name: "Thiết bị phòng mổ",
  });

  const usItem = await addTenderItem(ctx, tender.id, {
    tenderLotId: lot1.id,
    itemCode: "HH-001",
    itemName: "Máy siêu âm màu 4D",
    brand: "GE",
    contractModel: "Voluson S8",
    origin: "Hàn Quốc",
    manufacturer: "GE Healthcare",
    specifications: "4 đầu dò, màn hình 21.5 inch, phần mềm 4D realtime",
    unit: "Cái",
    contractQuantity: "2",
    unitPriceExcludingTax: "1250000000",
    taxRate: "8",
    warrantyMonths: "24",
    deliveryDeadline: "2026-06-30",
    serialTrackingRequired: "true",
  });
  const xrItem = await addTenderItem(ctx, tender.id, {
    tenderLotId: lot1.id,
    itemCode: "HH-002",
    itemName: "Máy X-quang kỹ thuật số",
    brand: "Siemens",
    contractModel: "Multix Impact",
    origin: "Đức",
    manufacturer: "Siemens Healthineers",
    unit: "Cái",
    contractQuantity: "1",
    unitPriceExcludingTax: "2100000000",
    taxRate: "8",
    warrantyMonths: "24",
    deliveryDeadline: "2026-06-30",
    serialTrackingRequired: "true",
  });
  const monitorItem = await addTenderItem(ctx, tender.id, {
    tenderLotId: lot1.id,
    itemCode: "HH-003",
    itemName: "Monitor theo dõi bệnh nhân 5 thông số",
    brand: "Philips",
    contractModel: "MX450",
    origin: "Hà Lan",
    unit: "Cái",
    contractQuantity: "10",
    unitPriceExcludingTax: "185000000",
    taxRate: "8",
    warrantyMonths: "12",
    deliveryDeadline: "2026-07-15",
  });
  const tableItem = await addTenderItem(ctx, tender.id, {
    tenderLotId: lot2.id,
    itemCode: "HH-004",
    itemName: "Bàn mổ đa năng điện thủy lực",
    brand: "Mindray",
    contractModel: "HyBase 6100",
    origin: "Trung Quốc",
    unit: "Chiếc",
    contractQuantity: "3",
    unitPriceExcludingTax: "450000000",
    taxRate: "10",
    warrantyMonths: "18",
    deliveryDeadline: "2026-07-31",
  });
  const lampItem = await addTenderItem(ctx, tender.id, {
    tenderLotId: lot2.id,
    itemCode: "HH-005",
    itemName: "Đèn mổ treo trần LED hai nhánh",
    brand: "Dr.Mach",
    contractModel: "LED 5+3",
    origin: "Đức",
    unit: "Bộ",
    contractQuantity: "3",
    unitPriceExcludingTax: "380000000",
    taxRate: "10",
    warrantyMonths: "18",
    deliveryDeadline: "2026-07-31",
  });

  const contract = await createContract(ctx, tender.id, {
    contractNumber: "HĐ-2026/015",
    name: "Hợp đồng cung cấp thiết bị y tế",
    signedDate: "2026-02-28",
    effectiveDate: "2026-03-01",
    paymentTerms:
      "Tạm ứng 30% sau ký HĐ; thanh toán 65% sau nghiệm thu từng đợt; giữ lại 5% bảo hành 12 tháng",
  });
  await confirmContract(ctx, contract.id);

  const amendment = await createAmendment(ctx, contract.id, {
    amendmentNumber: "PL-01",
    description: "Điều chỉnh tăng số lượng monitor theo nhu cầu thực tế",
    signedDate: "2026-03-15",
    effectiveDate: "2026-03-20",
  });
  await addAmendmentItem(ctx, amendment.id, {
    tenderItemId: monitorItem.id,
    changeType: "QUANTITY",
    afterQuantity: "12",
  });
  await confirmAmendment(ctx, amendment.id);

  console.log("3/9 Kế hoạch mua + 2 đơn mua…");
  const plan = await createPlan(ctx, tender.id, {
    name: "Kế hoạch mua đầu vào đợt 1",
  });
  const planRows: [string, string, string, string][] = [
    [usItem.id, ge.id, "2", "1050000000"],
    [xrItem.id, ge.id, "1", "1800000000"],
    [monitorItem.id, mediland.id, "12", "150000000"],
    [tableItem.id, mediland.id, "3", "380000000"],
    [lampItem.id, mediland.id, "3", "310000000"],
  ];
  for (const [tenderItemId, supplierId, qty, price] of planRows) {
    await addPlanItem(ctx, plan.id, {
      tenderItemId,
      supplierId,
      plannedQuantity: qty,
      plannedUnitPriceExcludingTax: price,
    });
  }
  await confirmPlan(ctx, plan.id);

  const po1 = await createOrder(ctx, {
    supplierId: ge.id,
    orderDate: "2026-03-25",
    expectedDeliveryDate: "2026-04-15",
    paymentTerms: "Thanh toán 70% khi giao, 30% sau 30 ngày",
  });
  const po1Us = await addOrderItem(ctx, po1.id, {
    itemCode: "VOLUSON-S8",
    itemName: "Máy siêu âm GE Voluson S8 (4 đầu dò)",
    unit: "Cái",
    quantity: "2",
    unitPriceExcludingTax: "1080000000", // vượt kế hoạch 1,050 → cảnh báo
    taxRate: "8",
  });
  await setAllocations(ctx, po1Us.id, {
    allocations: [{ tenderItemId: usItem.id, quantity: "2" }],
  });
  const po1Xr = await addOrderItem(ctx, po1.id, {
    itemCode: "MULTIX",
    itemName: "Máy X-quang Siemens Multix Impact",
    unit: "Cái",
    quantity: "1",
    unitPriceExcludingTax: "1850000000",
    taxRate: "8",
  });
  await setAllocations(ctx, po1Xr.id, {
    allocations: [{ tenderItemId: xrItem.id, quantity: "1" }],
  });
  await confirmOrder(ctx, po1.id);

  const po2 = await createOrder(ctx, {
    supplierId: mediland.id,
    orderDate: "2026-03-28",
    expectedDeliveryDate: "2026-04-30",
  });
  const po2Monitor = await addOrderItem(ctx, po2.id, {
    itemName: "Monitor Philips MX450",
    unit: "Cái",
    quantity: "12",
    unitPriceExcludingTax: "148000000",
    taxRate: "8",
  });
  await setAllocations(ctx, po2Monitor.id, {
    allocations: [{ tenderItemId: monitorItem.id, quantity: "12" }],
  });
  const po2Table = await addOrderItem(ctx, po2.id, {
    itemName: "Bàn mổ Mindray HyBase 6100",
    unit: "Chiếc",
    quantity: "3",
    unitPriceExcludingTax: "375000000",
    taxRate: "10",
  });
  await setAllocations(ctx, po2Table.id, {
    allocations: [{ tenderItemId: tableItem.id, quantity: "3" }],
  });
  const po2Lamp = await addOrderItem(ctx, po2.id, {
    itemName: "Đèn mổ Dr.Mach LED 5+3",
    unit: "Bộ",
    quantity: "3",
    unitPriceExcludingTax: "305000000",
    taxRate: "10",
  });
  await setAllocations(ctx, po2Lamp.id, {
    allocations: [{ tenderItemId: lampItem.id, quantity: "3" }],
  });
  await confirmOrder(ctx, po2.id);

  console.log("4/9 Nhận hàng 3 đợt + trả NCC 1 chiếc…");
  const gr1 = await createGoodsReceipt(ctx, po1.id, {
    receiptDate: "2026-04-10",
    notes: "Nhận đủ thiết bị chẩn đoán hình ảnh từ GE",
  });
  await addReceiptItem(ctx, gr1.id, {
    purchaseOrderItemId: po1Us.id,
    tenderItemId: usItem.id,
    quantity: "2",
    serials: ["SN-US-2026-001", "SN-US-2026-002"],
  });
  await addReceiptItem(ctx, gr1.id, {
    purchaseOrderItemId: po1Xr.id,
    tenderItemId: xrItem.id,
    quantity: "1",
    serials: ["SN-XQ-2026-001"],
  });
  await confirmGoodsReceipt(ctx, gr1.id);

  const gr2 = await createGoodsReceipt(ctx, po2.id, {
    receiptDate: "2026-04-20",
  });
  await addReceiptItem(ctx, gr2.id, {
    purchaseOrderItemId: po2Monitor.id,
    tenderItemId: monitorItem.id,
    quantity: "8",
  });
  await addReceiptItem(ctx, gr2.id, {
    purchaseOrderItemId: po2Table.id,
    tenderItemId: tableItem.id,
    quantity: "3",
  });
  await confirmGoodsReceipt(ctx, gr2.id);

  const gr3 = await createGoodsReceipt(ctx, po2.id, {
    receiptDate: "2026-05-05",
  });
  await addReceiptItem(ctx, gr3.id, {
    purchaseOrderItemId: po2Monitor.id,
    tenderItemId: monitorItem.id,
    quantity: "4",
  });
  await addReceiptItem(ctx, gr3.id, {
    purchaseOrderItemId: po2Lamp.id,
    tenderItemId: lampItem.id,
    quantity: "3",
  });
  await confirmGoodsReceipt(ctx, gr3.id);

  const supplierReturn = await createReturn(ctx, {
    supplierId: mediland.id,
    purchaseOrderId: po2.id,
    returnDate: "2026-05-10",
    reason: "1 monitor lỗi nguồn khi kiểm tra đầu vào",
  });
  await addReturnItem(ctx, supplierReturn.id, {
    tenderItemId: monitorItem.id,
    purchaseOrderItemId: po2Monitor.id,
    quantity: "1",
  });
  await confirmReturn(ctx, supplierReturn.id);

  console.log("5/9 Giao hàng 2 đợt + khách trả lại 1…");
  await createDeliveryPlan(ctx, tender.id, {
    name: "Đợt 1 — Thiết bị chẩn đoán hình ảnh",
    plannedDate: "2026-05-15",
  });
  const do1 = await createDeliveryOrder(ctx, tender.id, {
    deliveryDate: "2026-05-15",
    deliveryAddress: "Khoa CĐHA, BV Đa khoa Trung ương",
    receiverName: "BS. Trần Văn Nam",
  });
  await addDeliveryItem(ctx, do1.id, {
    tenderItemId: usItem.id,
    quantity: "2",
    serials: ["SN-US-2026-001", "SN-US-2026-002"],
  });
  await addDeliveryItem(ctx, do1.id, {
    tenderItemId: xrItem.id,
    quantity: "1",
    serials: ["SN-XQ-2026-001"],
  });
  await addDeliveryItem(ctx, do1.id, {
    tenderItemId: monitorItem.id,
    quantity: "6",
  });
  await confirmDeliveryOrder(ctx, do1.id);

  const do2 = await createDeliveryOrder(ctx, tender.id, {
    deliveryDate: "2026-06-01",
    deliveryAddress: "Khoa Ngoại, BV Đa khoa Trung ương",
    receiverName: "ĐD. Nguyễn Thị Hoa",
  });
  await addDeliveryItem(ctx, do2.id, {
    tenderItemId: monitorItem.id,
    quantity: "5",
  });
  await addDeliveryItem(ctx, do2.id, { tenderItemId: tableItem.id, quantity: "3" });
  await addDeliveryItem(ctx, do2.id, { tenderItemId: lampItem.id, quantity: "3" });
  await confirmDeliveryOrder(ctx, do2.id);

  const customerReturn = await createCustomerReturn(ctx, tender.id, {
    returnType: "RETURN",
    returnDate: "2026-06-10",
    reason: "1 monitor lỗi màn hình sau lắp đặt",
  });
  await addCustomerReturnItem(ctx, customerReturn.id, {
    tenderItemId: monitorItem.id,
    quantity: "1",
  });
  await confirmCustomerReturn(ctx, customerReturn.id);

  console.log("6/9 Nghiệm thu 2 đợt + điều chỉnh giảm…");
  const ac1 = await createAcceptance(ctx, tender.id, {
    acceptanceDate: "2026-06-05",
    description: "Nghiệm thu đợt 1 — thiết bị chẩn đoán hình ảnh",
    participants: "Đại diện BV: BS. Trần Văn Nam; Đại diện nhà thầu: Ô. Lê Minh",
  });
  await addAcceptanceItem(ctx, ac1.id, { tenderItemId: usItem.id, quantity: "2" });
  await addAcceptanceItem(ctx, ac1.id, { tenderItemId: xrItem.id, quantity: "1" });
  await addAcceptanceItem(ctx, ac1.id, {
    tenderItemId: monitorItem.id,
    quantity: "6",
  });
  await confirmAcceptance(ctx, ac1.id);

  const adjustment = await createAdjustment(ctx, ac1.id, {
    tenderItemId: monitorItem.id,
    adjustmentDate: "2026-06-12",
    quantityDelta: "-1",
    reason: "1 monitor lỗi màn hình bị loại khỏi biên bản (khách trả lại)",
  });
  await confirmAdjustment(ctx, adjustment.id);

  const ac2 = await createAcceptance(ctx, tender.id, {
    acceptanceDate: "2026-06-20",
    description: "Nghiệm thu đợt 2 — thiết bị phòng mổ",
  });
  await addAcceptanceItem(ctx, ac2.id, { tenderItemId: tableItem.id, quantity: "3" });
  await addAcceptanceItem(ctx, ac2.id, { tenderItemId: lampItem.id, quantity: "3" });
  await confirmAcceptance(ctx, ac2.id);

  console.log("7/9 Tạm ứng + hóa đơn + thu tiền + giữ lại…");
  const advance = await createAdvance(ctx, {
    direction: "CUSTOMER_ADVANCE",
    customerId: customer.id,
    tenderId: tender.id,
    advanceDate: "2026-03-10",
    amount: "2900000000",
    reference: "UNC-20260310-001",
    notes: "Tạm ứng 30% theo hợp đồng",
  });
  await confirmAdvance(ctx, advance.id);

  const salesInvoice = await createSalesInvoice(ctx, tender.id, {
    invoiceSeries: "1C26TAA",
    invoiceDate: "2026-06-25",
    dueDate: "2026-07-25",
    notes: "Hóa đơn theo khối lượng nghiệm thu đợt 1 + đợt 2",
  });
  await addSalesInvoiceItem(ctx, salesInvoice.id, {
    tenderItemId: usItem.id,
    quantity: "2",
  });
  await addSalesInvoiceItem(ctx, salesInvoice.id, {
    tenderItemId: xrItem.id,
    quantity: "1",
  });
  await addSalesInvoiceItem(ctx, salesInvoice.id, {
    tenderItemId: monitorItem.id,
    quantity: "5",
  });
  await addSalesInvoiceItem(ctx, salesInvoice.id, {
    tenderItemId: tableItem.id,
    quantity: "3",
  });
  await addSalesInvoiceItem(ctx, salesInvoice.id, {
    tenderItemId: lampItem.id,
    quantity: "3",
  });
  const confirmedInvoice = await confirmSalesInvoice(ctx, salesInvoice.id);
  console.log(
    `   → Hóa đơn ${confirmedInvoice.invoiceNumber}: ${confirmedInvoice.totalIncludingTax.toString()} đ (có VAT)`,
  );

  await createRetention(ctx, tender.id, {
    salesInvoiceId: salesInvoice.id,
    description: "Giữ lại 5% chờ hết bảo hành 12 tháng",
    amount: "435300000",
    expectedReleaseDate: "2027-06-30",
  });

  await applyAdvance(ctx, advance.id, {
    salesInvoiceId: salesInvoice.id,
    amount: "2900000000",
  });

  const cashReceipt = await createCashReceipt(ctx, {
    customerId: customer.id,
    receiptDate: "2026-07-10",
    amount: "4000000000",
    reference: "UNC-20260710-035",
  });
  await setReceiptAllocations(ctx, cashReceipt.id, {
    allocations: [{ invoiceId: salesInvoice.id, amount: "4000000000" }],
  });
  await confirmCashReceipt(ctx, cashReceipt.id);

  console.log("8/9 Hóa đơn NCC + phiếu chi (1 hóa đơn quá hạn cho demo aging)…");
  const geInvoice = await createSupplierInvoice(ctx, {
    supplierId: ge.id,
    purchaseOrderId: po1.id,
    invoiceNumber: "0001234",
    invoiceSeries: "1C26TGE",
    invoiceDate: "2026-04-15",
    dueDate: "2026-06-15", // đã quá hạn → OVERDUE trên aging
  });
  await addSupplierInvoiceItem(ctx, geInvoice.id, {
    tenderItemId: usItem.id,
    description: "Máy siêu âm GE Voluson S8",
    unit: "Cái",
    quantity: "2",
    unitPriceExcludingTax: "1080000000",
    taxRate: "8",
  });
  await addSupplierInvoiceItem(ctx, geInvoice.id, {
    tenderItemId: xrItem.id,
    description: "Máy X-quang Siemens Multix Impact",
    unit: "Cái",
    quantity: "1",
    unitPriceExcludingTax: "1850000000",
    taxRate: "8",
  });
  await confirmSupplierInvoice(ctx, geInvoice.id);

  const payment1 = await createSupplierPayment(ctx, {
    supplierId: ge.id,
    paymentDate: "2026-05-20",
    amount: "3000000000",
    reference: "UNC-20260520-018",
  });
  await setPaymentAllocations(ctx, payment1.id, {
    allocations: [{ invoiceId: geInvoice.id, amount: "3000000000" }],
  });
  await confirmSupplierPayment(ctx, payment1.id);

  const mdInvoice = await createSupplierInvoice(ctx, {
    supplierId: mediland.id,
    purchaseOrderId: po2.id,
    invoiceNumber: "MD-5678",
    invoiceDate: "2026-05-25",
    dueDate: "2026-08-25",
  });
  await addSupplierInvoiceItem(ctx, mdInvoice.id, {
    tenderItemId: monitorItem.id,
    description: "Monitor Philips MX450 (12 nhận − 1 trả)",
    unit: "Cái",
    quantity: "11",
    unitPriceExcludingTax: "148000000",
    taxRate: "8",
  });
  await addSupplierInvoiceItem(ctx, mdInvoice.id, {
    tenderItemId: tableItem.id,
    description: "Bàn mổ Mindray HyBase 6100",
    unit: "Chiếc",
    quantity: "3",
    unitPriceExcludingTax: "375000000",
    taxRate: "10",
  });
  await addSupplierInvoiceItem(ctx, mdInvoice.id, {
    tenderItemId: lampItem.id,
    description: "Đèn mổ Dr.Mach LED 5+3",
    unit: "Bộ",
    quantity: "3",
    unitPriceExcludingTax: "305000000",
    taxRate: "10",
  });
  await confirmSupplierInvoice(ctx, mdInvoice.id);

  const payment2 = await createSupplierPayment(ctx, {
    supplierId: mediland.id,
    paymentDate: "2026-06-15",
    amount: "2000000000",
  });
  await setPaymentAllocations(ctx, payment2.id, {
    allocations: [{ invoiceId: mdInvoice.id, amount: "2000000000" }],
  });
  await confirmSupplierPayment(ctx, payment2.id);

  console.log("9/9 Bảo lãnh…");
  await createGuarantee(ctx, tender.id, {
    guaranteeType: "PERFORMANCE",
    guaranteeNumber: "BL-VCB-2026-045",
    issuer: "Vietcombank CN Hà Nội",
    amount: "485000000",
    issueDate: "2026-02-28",
    expiryDate: "2026-12-31",
  });
  await createGuarantee(ctx, tender.id, {
    guaranteeType: "ADVANCE_REFUND",
    guaranteeNumber: "BL-VCB-2026-046",
    issuer: "Vietcombank CN Hà Nội",
    amount: "2900000000",
    issueDate: "2026-03-05",
    expiryDate: "2026-08-15",
  });

  await seedSupplements(ctx);

  console.log("\n✅ Seed demo hoàn tất!");
  console.log(`   Tender 1: GT-2026-001 (id: ${tender.id})`);
  console.log(`   PO1: ${po1.id} | Sales invoice: ${salesInvoice.id}`);
}

/** Phần bổ sung idempotent: chi phí Phase 5 cho GT-2026-001 + bộ dữ liệu 2. */
async function seedSupplements(ctx: AuthContext) {
  const tender = await prisma.tender.findFirstOrThrow({
    where: { organizationId: ctx.organizationId, code: "GT-2026-001" },
  });
  const usItem = await prisma.tenderItem.findFirstOrThrow({
    where: { tenderId: tender.id, itemCode: "HH-001" },
  });
  const xrItem = await prisma.tenderItem.findFirstOrThrow({
    where: { tenderId: tender.id, itemCode: "HH-002" },
  });
  const mediland = await prisma.supplier.findFirstOrThrow({
    where: { organizationId: ctx.organizationId, code: "NCC-MEDILAND" },
  });

  console.log("10/12 Chi phí trực tiếp (Phase 5)…");
  const { createCostCategory, createDirectCost, confirmDirectCost, setManualAllocations } =
    await import("../src/modules/costs/service");

  const hasCosts = await prisma.directCost.findFirst({
    where: { tenderId: tender.id },
    select: { id: true },
  });
  if (hasCosts) {
    console.log("   Chi phí đã có — bỏ qua.");
  } else {
    const shippingCategory = await createCostCategory(ctx, {
      code: "VAN_CHUYEN",
      name: "Vận chuyển & bốc xếp",
    });
    const installCategory = await createCostCategory(ctx, {
      code: "LAP_DAT",
      name: "Lắp đặt & hướng dẫn sử dụng",
    });
    await createCostCategory(ctx, {
      code: "BAO_LANH_PHI",
      name: "Phí bảo lãnh ngân hàng",
    });

    const shippingCost = await createDirectCost(ctx, tender.id, {
      costCategoryId: shippingCategory.id,
      description: "Vận chuyển thiết bị 2 đợt về bệnh viện",
      costDate: "2026-06-02",
      amount: "86000000",
      vatAmount: "8600000",
      vatDeductible: "true",
      allocationMethod: "BY_VALUE",
    });
    await confirmDirectCost(ctx, shippingCost.id);

    const installCost = await createDirectCost(ctx, tender.id, {
      costCategoryId: installCategory.id,
      description:
        "Lắp đặt, hiệu chuẩn máy siêu âm và X-quang (VAT không khấu trừ)",
      costDate: "2026-06-08",
      amount: "45000000",
      vatAmount: "4500000",
      vatDeductible: "",
      allocationMethod: "MANUAL",
    });
    await setManualAllocations(ctx, installCost.id, {
      allocations: [
        { tenderItemId: usItem.id, amount: "30000000" },
        { tenderItemId: xrItem.id, amount: "19500000" },
      ],
    });
    await confirmDirectCost(ctx, installCost.id);
  }

  console.log("11/12 Bộ dữ liệu mẫu thứ hai (GT-2026-002, đầu vòng đời)…");
  const existing2 = await prisma.tender.findFirst({
    where: { organizationId: ctx.organizationId, code: "GT-2026-002" },
  });
  if (existing2) {
    console.log("   GT-2026-002 đã tồn tại — bỏ qua.");
    return;
  }
  const customer2 = await createCustomer(ctx, {
    code: "KH-SYT-BG",
    name: "Sở Y tế tỉnh Bắc Giang",
    taxCode: "2400123456",
  });
  const tender2 = await createTender(ctx, {
    code: "GT-2026-002",
    name: "Mua sắm hệ thống xét nghiệm sinh hóa cho tuyến huyện",
    customerId: customer2.id,
    awardDecisionNumber: "356/QĐ-SYT",
    awardDate: "2026-06-20",
  });
  const analyzerItem = await addTenderItem(ctx, tender2.id, {
    itemCode: "XN-001",
    itemName: "Máy xét nghiệm sinh hóa tự động 400 test/giờ",
    brand: "Beckman Coulter",
    contractModel: "AU480",
    origin: "Mỹ",
    unit: "Cái",
    contractQuantity: "4",
    unitPriceExcludingTax: "850000000",
    taxRate: "8",
    warrantyMonths: "24",
    deliveryDeadline: "2026-09-30",
    serialTrackingRequired: "true",
  });
  const centrifugeItem = await addTenderItem(ctx, tender2.id, {
    itemCode: "XN-002",
    itemName: "Máy ly tâm lạnh",
    brand: "Hettich",
    contractModel: "Rotina 380R",
    origin: "Đức",
    unit: "Cái",
    contractQuantity: "8",
    unitPriceExcludingTax: "120000000",
    taxRate: "8",
    warrantyMonths: "12",
    deliveryDeadline: "2026-09-30",
  });
  await addTenderItem(ctx, tender2.id, {
    itemCode: "XN-003",
    itemName: "Tủ lạnh bảo quản hóa chất 2-8°C",
    brand: "Haier",
    contractModel: "HYC-390",
    origin: "Trung Quốc",
    unit: "Cái",
    contractQuantity: "8",
    unitPriceExcludingTax: "45000000",
    taxRate: "10",
    warrantyMonths: "12",
    deliveryDeadline: "2026-10-15",
  });

  const contract2 = await createContract(ctx, tender2.id, {
    contractNumber: "HĐ-2026/023",
    signedDate: "2026-07-01",
    effectiveDate: "2026-07-05",
    paymentTerms: "Tạm ứng 20%; thanh toán 75% sau nghiệm thu; giữ lại 5%",
  });
  await confirmContract(ctx, contract2.id);

  // Mới đặt mua một phần — đầu vòng đời
  const po3 = await createOrder(ctx, {
    supplierId: mediland.id,
    orderDate: "2026-07-15",
    expectedDeliveryDate: "2026-08-30",
  });
  const po3Line = await addOrderItem(ctx, po3.id, {
    itemName: "Máy xét nghiệm sinh hóa AU480",
    unit: "Cái",
    quantity: "4",
    unitPriceExcludingTax: "790000000",
    taxRate: "8",
  });
  await setAllocations(ctx, po3Line.id, {
    allocations: [{ tenderItemId: analyzerItem.id, quantity: "4" }],
  });
  const po3Line2 = await addOrderItem(ctx, po3.id, {
    itemName: "Máy ly tâm lạnh Rotina 380R",
    unit: "Cái",
    quantity: "8",
    unitPriceExcludingTax: "108000000",
    taxRate: "8",
  });
  await setAllocations(ctx, po3Line2.id, {
    allocations: [{ tenderItemId: centrifugeItem.id, quantity: "8" }],
  });
  await confirmOrder(ctx, po3.id);

  const advance2 = await createAdvance(ctx, {
    direction: "CUSTOMER_ADVANCE",
    customerId: customer2.id,
    tenderId: tender2.id,
    advanceDate: "2026-07-10",
    amount: "1030000000",
    notes: "Tạm ứng 20% hợp đồng HĐ-2026/023",
  });
  await confirmAdvance(ctx, advance2.id);

  console.log(`12/12 Xong bộ thứ hai: GT-2026-002 (id: ${tender2.id}).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
