# Database Schema — Tổng quan

Nguồn chuẩn: `prisma/schema.prisma` (+ migrations trong `prisma/migrations/`). Tài liệu này là bản đồ đọc nhanh.

## Quy ước chung

- Bảng snake_case (`@@map`); mọi bảng nghiệp vụ có `organizationId` (multi-tenant sẵn).
- Tiền `NUMERIC(18,2)`, số lượng `NUMERIC(18,3)`, thuế suất `NUMERIC(5,2)`.
- Chứng từ dùng chung enum `DocumentStatus` (DRAFT/CONFIRMED/CANCELLED) + `confirmedAt/ById`, `cancelledAt/ById/Reason` — đã CONFIRMED thì bất biến, không hard delete.
- Số chứng từ unique per organization, tự sinh `{PREFIX}-{YYYY}-{seq}` khi bỏ trống: PO, PP, GR, SR, DP, DO, CR, AC, AA, SI, RC, PM, AD, DC.

## Nhóm bảng theo phase

| Nhóm | Bảng | Ghi chú |
|---|---|---|
| Nền tảng (P0) | organizations, users, roles, permissions, role_permissions, user_roles, sessions, audit_logs | session lưu SHA-256 token; audit diff đã che secret |
| Gói thầu (P1) | customers(+contacts), tenders, tender_lots, **tender_items**, contracts, contract_amendments(+items), import_batches | tender_items = trục đối soát, unique [tenderId, itemCode]; phụ lục lưu before/after |
| Mua & nhận (P2) | suppliers(+contacts), purchase_plans(+items), purchase_orders(+items), **purchase_item_allocations**, goods_receipts(+items), supplier_returns(+items), **item_movements**, serial_numbers, serial_movements | movement = nguồn chuẩn số lượng, status CONFIRMED/CANCELLED, không xóa |
| Giao & nghiệm thu (P3) | delivery_plans, delivery_orders(+items), customer_returns(+items, RETURN\|RECALL), acceptance_records(+items), acceptance_adjustments | nghiệm thu độc lập giao hàng, không sinh movement |
| Hóa đơn & tiền (P4) | sales_invoices(+items), supplier_invoices(+items), receipts + receipt_allocations, supplier_payments + supplier_payment_allocations, advances + advance_allocations, retentions, guarantees | thanh toán ↔ hóa đơn nhiều-nhiều; outstanding luôn derived |
| Chi phí (P5) | cost_categories, direct_costs, **cost_allocations** | phân bổ MANUAL/BY_VALUE/BY_QUANTITY, VAT không khấu trừ vào chi phí |
| Chứng từ file (P6) | documents, document_links | download qua route authorized, audit từng lượt tải |

## Các bất biến quan trọng (enforced ở service + constraint)

1. Không có cột tổng sửa tay — mọi aggregate = SUM từ giao dịch CONFIRMED.
2. `[tenderId, itemCode]` unique — đồng thời là business key chống trùng import (kèm `[tenderId, fileHash]` trên import_batches).
3. Tender có hợp đồng CONFIRMED → danh mục items khóa (sửa qua phụ lục).
4. Σ allocation ≤ số lượng dòng PO; nhận ≤ phân bổ; trả NCC ≤ nhận ròng; giao ≤ đang giữ; trả lại/thu hồi ≤ giao ròng.
5. Σ phân bổ phiếu thu/chi ≤ số tiền phiếu; từng phân bổ ≤ outstanding hóa đơn tại confirm.
6. Retention HELD không vào aging quá hạn thường.
