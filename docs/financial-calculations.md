# Financial Calculations — Công thức tài chính quản trị

**Một nơi duy nhất** chứa mọi phép tính tài chính: `src/modules/reporting/financials.ts` (+ `src/modules/costs/allocation.ts` cho phân bổ chi phí, `src/modules/payments/aging.ts` cho tuổi nợ). Không có phép tính tiền nào nằm trong React component.

## Nguyên tắc nền

| Quy tắc | Triển khai |
|---|---|
| Không dùng JS `number` cho tiền | `Prisma.Decimal` toàn bộ; helpers trong `src/lib/decimal.ts` |
| Làm tròn | Half-up; tiền 2 chữ số thập phân; số lượng 3 chữ số |
| Tổng chứng từ | = Σ các dòng ĐÃ làm tròn (không làm tròn trên tổng) |
| Nguồn dữ liệu | Chỉ chứng từ `CONFIRMED`; hủy chứng từ tự đảo số |
| Múi giờ nghiệp vụ | `Asia/Ho_Chi_Minh` (businessToday cho aging/deadline) |

## Quy tắc VAT (spec 8.6)

- **Doanh thu quản trị** = giá trị **chưa VAT đầu ra**.
- **Giá vốn mua** = giá **chưa VAT đầu vào được khấu trừ** (hóa đơn NCC mặc định khấu trừ — assumption).
- **VAT không được khấu trừ của chi phí trực tiếp** → tính vào chi phí:
  `effectiveCost = amount + (vatDeductible ? 0 : vatAmount)`
- Lợi nhuận hiển thị là **lợi nhuận quản trị trước thuế TNDN**.

## Doanh thu hợp đồng (per tender)

```
contractRevenueExcl = Σ_item round(effectiveQty × effectiveUnitPriceExcl)
```
`effectiveQty/Price` = giá trị gốc + các phụ lục CONFIRMED áp theo thứ tự hiệu lực (`contracts/effective.ts`). Giá trị hợp đồng gốc lưu snapshot trên bảng `contracts` — không bị ghi đè.

## Ba lớp lợi nhuận

```
plannedProfit   = contractRevenueExcl − plannedPurchaseCost − directCost
committedProfit = contractRevenueExcl − committedPurchaseCost − directCost
acceptedProfit  = acceptedRevenueExcl − acceptedCost − acceptedDirectCost
```

| Biến | Nguồn |
|---|---|
| `plannedPurchaseCost` | Σ dòng **PurchasePlan CONFIRMED**: qty × giá mua kế hoạch |
| `committedPurchaseCost` | Σ **PurchaseItemAllocation** của PO CONFIRMED: allocQty × đơn giá mua chưa VAT |
| `actualPurchaseCost` | Σ dòng **SupplierInvoice CONFIRMED** gắn tenderItem (hiển thị, chưa thay committed trong công thức) |
| `directCost` | Σ **DirectCost CONFIRMED** (effective, gồm VAT không khấu trừ) |
| `acceptedRevenueExcl` | Σ **AcceptanceItem** (record CONFIRMED) qty×giá + Σ **AcceptanceAdjustment** delta (định giá theo giá bình quân đã nghiệm thu) |
| `acceptedCost` | per item: `(committedCost/orderedQty) × acceptedQty` (làm tròn tiền) |
| `acceptedDirectCost` | per item: `costAllocated(item) × min(acceptedQty/effectiveQty, 1)` |

Ghi chú: MVP không có sổ kế hoạch chi phí trực tiếp riêng — DirectCost CONFIRMED dùng chung cho lớp planned và committed (assumptions #21).

## Phân bổ chi phí trực tiếp (costs/allocation.ts)

- Phạm vi: toàn gói / một lô / một dòng / (tham chiếu phiếu giao).
- `MANUAL`: người dùng nhập từng dòng; **Σ phải đúng bằng effectiveCost** (chặn khi confirm).
- `BY_VALUE`: trọng số = effectiveQty × effectiveUnitPriceExcl từng dòng trong phạm vi.
- `BY_QUANTITY`: trọng số = effectiveQty.
- Làm tròn: từng dòng half-up 2dp, **dòng cuối nhận phần dư** → Σ luôn khớp tuyệt đối (có unit test 10.000.000 ÷ 3).

## Dòng tiền (≠ lợi nhuận)

```
Org-level:  cashIn  = Σ Receipt CONFIRMED + Σ Advance CUSTOMER CONFIRMED
            cashOut = Σ SupplierPayment CONFIRMED + Σ Advance SUPPLIER CONFIRMED
            netCashFlow = cashIn − cashOut
Tender-level: cashIn  = Σ ReceiptAllocation (receipt CONFIRMED, invoice thuộc tender)
                        + Σ Advance CUSTOMER CONFIRMED gắn tender
              cashOut = Σ PaymentAllocation × tỷ trọng dòng-thuộc-tender của hóa đơn NCC
                        + Σ Advance SUPPLIER CONFIRMED gắn tender
```
Lưu ý: áp tạm ứng vào hóa đơn KHÔNG phải sự kiện tiền (tránh đếm đôi) — tạm ứng đã là cash khi CONFIRMED.

## Tuổi nợ (payments/aging.ts)

- Outstanding hóa đơn = totalIncludingTax − Σ phân bổ phiếu thu/chi CONFIRMED − Σ áp tạm ứng CONFIRMED.
- Trạng thái: `PAID | NOT_DUE | DUE_SOON (≤7 ngày) | DUE | OVERDUE` — ngày theo Asia/Ho_Chi_Minh.
- **Khoản giữ lại HELD không tính quá hạn thường**: phần outstanding ≤ retentionHeld → NOT_DUE.
- Buckets: trong hạn / 1–30 / 31–60 / 61–90 / >90 ngày trên phần outstanding − retention.

## Kiểm chứng

- Unit: `decimal.test.ts` (half-up, VAT), `item-money.test.ts` (VAT dòng, tolerance 1đ), `cost-allocation.test.ts` (chia 3 phần dư, VAT không khấu trừ), `debt-status.test.ts`.
- Integration: `financials.test.ts` — kịch bản đầy đủ với **số tay tính chính xác đến đồng** (planned 14.000.000, committed 10.500.000, accepted 393.750, cash 6M/3M); export áp cùng policy quyền.
