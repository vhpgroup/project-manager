# Progress Log

## Phase 0 — Khảo sát và nền tảng ✅ HOÀN THÀNH (2026-07-22)

### Hạng mục đã hoàn thành
- Khảo sát repository (trống) + môi trường; khởi tạo git branch `main`.
- PostgreSQL 15 chạy local (sandbox); database `tender_dev` + `tender_test`.
- Dự án Next.js 15 App Router + TypeScript strict (`noUncheckedIndexedAccess`) + Tailwind v4 + ESLint 9 + Vitest 3 + Prisma 6.19.
- Schema + migration `20260722022453_init_foundation`: `organizations`, `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `sessions`, `audit_logs`.
- Auth: scrypt password (node:crypto), session token hash SHA-256, cookie httpOnly, sliding expiry, revoke server-side.
- RBAC: catalog 37 permissions + 7 roles hệ thống; guard `requireAuth`/`requirePermission`; `AuthContext` mang organizationId từ session.
- Audit log: sanitize (che password/token/secret), diff before/after, ghi cùng transaction.
- UI: login, app shell điều hướng theo quyền, dashboard, audit log viewer (phân trang), danh sách người dùng, trang 403; middleware redirect.
- Seed: org DEMO + 7 tài khoản demo (mật khẩu `Demo@2026`).
- Docker: `Dockerfile` multi-stage (standalone + migration runner, entrypoint hỗ trợ `RUN_MIGRATIONS=1`), `docker-compose.dev.yml`.

### File / module đã tạo
- `docs/`: implementation-plan, assumptions, architecture-decisions, permissions, progress.
- `src/lib/`: db, env, errors, decimal.
- `src/modules/`: permissions (catalog/service/sync), auth (password/token/service/session/actions/validation), audit (service/query), users (service), organizations (service).
- `src/app/`: (auth)/login, (app)/{dashboard, audit, admin/users}, forbidden, middleware.
- `prisma/`: schema.prisma, migrations/20260722022453_init_foundation, seed.ts.
- `tests/`: helpers (global-setup, db factories), 5 unit files, 3 integration files.

### Migration đã chạy
- `20260722022453_init_foundation` (dev + test DB).

### Test đã viết
- Unit 25 tests: password (scrypt, NFKC, malformed), token, permission catalog + guards, audit sanitize/diff, decimal rounding half-up + VAT.
- Integration 16 tests: login đúng/sai/inactive + audit trail, session expiry/revoke/deactivate-user, RBAC denial (VIEWER vs ADMIN), audit masking end-to-end, org isolation (list/read/mutate/audit theo organizationId).

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ (kể cả sau khi cài sạch từ lockfile)
- `pnpm typecheck` ✅
- `pnpm test:unit` ✅ 25/25
- `pnpm test:integration` ✅ 16/16 (migrate deploy tự động vào tender_test)
- `pnpm build` ✅ (Next.js production, standalone)
- Smoke test standalone server: `/` → 307 `/login`; `/login` render đúng ✅

### Hạng mục chưa hoàn thành
- Phase 1–6 (bắt đầu Phase 1 ngay sau commit này).
- Trang tạo user qua UI (hiện qua seed/service — có service + test; UI form ở phase hoàn thiện).

### Rủi ro / giả định đang tồn tại
- Docker image build chưa verify trong sandbox (không có Docker daemon) — cần verify trên CI/VPS.
- `next/font/google` không dùng được trong sandbox (chặn mạng lúc build) → dùng system font stack.
- pnpm 10 chặn build scripts mặc định → đã khai báo `pnpm.onlyBuiltDependencies` trong package.json.

---

## Phase 1 — Gói thầu ✅ HOÀN THÀNH (2026-07-22)

### Hạng mục đã hoàn thành
- Schema + migration `20260722023148_phase1_tenders_contracts`: `customers`, `customer_contacts`, `tenders`, `tender_lots`, `tender_items`, `contracts`, `contract_amendments`, `contract_amendment_items`, `import_batches` + enums `DocumentStatus`, `TenderStatus`, `AmendmentChangeType`.
- Module `customers`: CRUD + contacts + activate/deactivate, org-scoped, audit đầy đủ.
- Module `tenders`: CRUD gói thầu (search/lọc/sort/pagination), lô, mặt hàng; VAT dòng tính server-side bằng Decimal (`money.ts`); kiểm tra đơn giá có VAT khớp thuế suất (sai số ≤ 1 đồng); quy tắc đóng băng items khi hợp đồng CONFIRMED (`assertItemsMutable`).
- Module `contracts`: hợp đồng DRAFT→CONFIRMED→CANCELLED, giá trị snapshot từ items lúc xác nhận; phụ lục với before/after tự chụp từ giá trị hiệu lực; `effective.ts` tính giá trị hiện hành (gốc + phụ lục CONFIRMED theo effectiveDate) — dữ liệu gốc không bị ghi đè.
- Bảng đối soát (`reconciliation.ts`): SL hợp đồng, SL hiệu lực, các cột giao dịch (đặt/nhận/giao/nghiệm thu) đã đánh dấu nguồn dữ liệu Phase 2/3, doanh thu theo dòng + tổng, cảnh báo vượt số lượng.
- Import Excel (`import/`): parser exceljs (formula/richtext/date), auto-mapping header tiếng Việt (bỏ dấu + alias ưu tiên), validate từng dòng (thiếu trường, kiểu sai, thuế 0–100, "8%"/0.08, ngày dd/mm/yyyy, bảo hành "24 tháng"), chống trùng 3 lớp (hash file, mã trong file, mã đã tồn tại), import nguyên khối trong transaction, lưu ImportBatch + audit.
- UI: /customers (list/new/detail+contacts), /tenders (list+filter), /tenders/new, chi tiết gói thầu dạng tab (Tổng quan | Hàng hóa & đối soát | Hợp đồng | Nhập Excel), form mặt hàng, quản lý lô, chi tiết hợp đồng + xác nhận/hủy + phụ lục, wizard import 4 bước, lịch sử import. Nav cập nhật.
- File mẫu: `samples/danh-muc-hang-hoa-mau.xlsx` (+ script `scripts/generate-sample-excel.ts`).
- Docs: `domain-model.md` (Phase 0+1).

### Test đã viết
- Unit (+19): `item-money` (VAT rounding half-up, tolerance 1 đồng, 0%, số lẻ), `parse-decimal` (định dạng VN/US), `import-mapping` (header tiếng Việt, ưu tiên alias).
- Integration (+18): `tenders` (CRUD, trùng mã, VAT server-side, RBAC PURCHASING bị chặn write, cách ly org, search/pagination), `contracts` (snapshot giá trị, đóng băng items sau confirm, phụ lục before/after, nhiều phụ lục theo effectiveDate, hủy phụ lục đảo hiệu lực, audit confirm), `import` (file đúng, nhập lại cùng file bị chặn, mã trùng trong file, mã đã tồn tại, thiếu cột bắt buộc, 5 loại lỗi kiểu dữ liệu, chặn import sau khi hợp đồng xác nhận).

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 44/44 — `pnpm test:integration` ✅ 34/34 — `pnpm build` ✅ (14 routes)
- Smoke test standalone server: route bảo vệ redirect login ✅

### Hạng mục chưa hoàn thành
- Phase 2–6 theo kế hoạch.
- Export Excel danh sách gói thầu (gộp vào Phase 5 cùng hạ tầng export chung có authorization).
- UI sửa/xóa contact khách hàng chỉ có thêm/xóa (sửa inline để phase hoàn thiện).

### Rủi ro / giả định mở
- File staging import lưu local `storage/imports/{orgId}/` — trên môi trường multi-instance cần chuyển sang object storage (đã cô lập trong service, đổi một chỗ).
- Header row mặc định dòng 1; file có tiêu đề gộp nhiều dòng cần chọn lại (tham số headerRow đã hỗ trợ ở backend, UI chưa expose).

---

## Phase 2 — Mua và nhận hàng ✅ HOÀN THÀNH (2026-07-22)

### Hạng mục đã hoàn thành
- Schema + migration `20260722030750_phase2_purchasing_inventory`: `suppliers`, `supplier_contacts`, `purchase_plans(+items)`, `purchase_orders(+items)`, `purchase_item_allocations`, `goods_receipts(+items)`, `supplier_returns(+items)`, `item_movements`, `serial_numbers`, `serial_movements` + enums `MovementType`, `MovementStatus`, `SerialStatus`.
- Module `suppliers`: CRUD + contacts (đối xứng customers, permission supplier.*).
- Module `purchasing`:
  - Kế hoạch mua (plan) với vòng đời DRAFT→CONFIRMED→CANCELLED; giá vốn kế hoạch = Σ plan items CONFIRMED.
  - Đơn mua: dòng hàng tự do + **PurchaseItemAllocation** (1 dòng PO → n dòng thầu, Σ allocation ≤ SL dòng); chặn hủy PO còn phiếu nhận CONFIRMED; orderedQty + committedCost chỉ tính từ PO CONFIRMED.
  - Sinh số chứng từ tự động PO-/PP-/GR-/SR-{năm}-{seq} khi bỏ trống.
- Module `inventory`:
  - `stock.ts` — nguồn chuẩn aggregate: netReceived/netDelivered/onHand từ movements CONFIRMED, nhận theo cặp phân bổ.
  - Phiếu nhận: nhận nhiều lần, chặn nhận vượt phân bổ, confirm ghi movement SUPPLIER_RECEIPT + kích hoạt serial; cancel đánh dấu movement CANCELLED (không xóa) + guard serial đã dùng/đã trả.
  - Phiếu trả NCC: chặn trả vượt net received; serial validation (IN_STOCK, đúng số lượng); confirm/cancel đảo trạng thái serial + movement.
  - Serial: unique per item, bắt buộc đúng số lượng nguyên, lịch sử SerialMovement.
- Bảng đối soát cập nhật: Đã đặt mua/Đã nhận (ròng)/Đang giữ/đã trả NCC là số thật; trạng thái mua tự động (5 mức); giá vốn KH + cam kết (chỉ hiện với purchasing.read/finance.read); cảnh báo "Giá vốn cam kết vượt kế hoạch", "Đặt mua vượt số lượng hợp đồng"; thẻ tổng giá vốn KH/cam kết/chênh lệch.
- UI: /suppliers (3 trang), /purchasing (list/new/detail với allocation editor + phiếu nhận), /purchasing/[orderId]/receipts/[receiptId] (thêm dòng nhận + serial + confirm/cancel), /purchasing/returns (list/new/detail), tab "Mua hàng" trong tender (kế hoạch mua + đơn mua liên quan); nav thêm Mua hàng/Trả hàng NCC/Nhà cung cấp.

### Test đã viết
- Unit (+8): purchasingStatusOf (6 ca gồm tụt trạng thái sau khi trả hàng), movement math (netReceived/netDelivered/onHand), document numbering.
- Integration (+15): purchasing (mua 1 mặt hàng từ 2 NCC cộng dồn ordered+committed, chia 1 dòng PO cho 2 dòng thầu + chặn phân bổ vượt, committed vượt planned → warning, PO nháp không tính, RBAC warehouse không tạo PO + VIEWER không thấy cost, chặn confirm PO rỗng), inventory (nhận 3 lần đạt FULLY_RECEIVED với 3 movements, chặn nhận vượt phân bổ, trả một phần đảo aggregate + chặn trả vượt, hủy phiếu nhận đánh dấu movement CANCELLED + đảo số, chặn hủy PO có phiếu nhận, serial đủ ca (thiếu/trùng/đã tồn tại/trả/hủy trả + lịch sử), RBAC purchasing không confirm receipt, dòng nhận phải khớp phân bổ, cách ly org).

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 52/52 — `pnpm test:integration` ✅ 49/49 — `pnpm build` ✅ (24 routes)

### Hạng mục chưa hoàn thành
- SupplierInvoice (hóa đơn NCC) — theo kế hoạch thuộc Phase 4 cùng công nợ.
- Giá vốn thực tế (actual cost) — Phase 4+ từ hóa đơn NCC/phiếu nhận có giá.
- Drill-down UI từ số đối soát về danh sách movement (backend `listMovementsForItem` đã có; UI Phase 5 cùng dashboard).

### Rủi ro / giả định mở
- Serial của dòng trả NCC lưu tạm dạng JSON trong trường notes của SupplierReturnItem — hoạt động đúng nhưng nên tách bảng nối khi mở rộng (ghi chú trong code).
- Sinh số chứng từ đếm-theo-năm có thể trùng khi 2 người tạo đồng thời — unique constraint chặn, user thử lại; đủ cho 2–10 người dùng.

---

## Phase 3 — Giao và nghiệm thu ✅ HOÀN THÀNH (2026-07-22)

### Hạng mục đã hoàn thành
- Schema + migration `20260722033403_phase3_deliveries_acceptances`: `delivery_plans`, `delivery_orders`, `delivery_items`, `customer_returns(+items)` (enum `CustomerReturnType` RETURN/RECALL), `acceptance_records`, `acceptance_items`, `acceptance_adjustments`.
- Module `deliveries`:
  - Kế hoạch giao (mục lịch, CRUD nhẹ, chặn xóa khi có phiếu giao).
  - Phiếu giao: confirm chặn cứng **giao vượt hàng đang giữ** (onHand); movement `CUSTOMER_DELIVERY`; serial IN_STOCK→DELIVERED; giao vượt SL hợp đồng được phép nhưng cảnh báo. Cancel đảo movement + serial, chặn khi có trả lại/thu hồi phụ thuộc.
  - Trả lại/thu hồi (`customer-return-service`): 1 chứng từ 2 loại → movement `CUSTOMER_RETURN`/`RECALL`; chặn vượt net delivered; hàng quay về onHand; serial DELIVERED→CUSTOMER_RETURNED/RECALLED; cancel đảo đủ.
  - `serial-payload.ts` — helper serial JSON dùng chung 3 loại chứng từ.
- Module `acceptances`:
  - Biên bản nghiệm thu **độc lập với giao hàng** (không movement); dòng nghiệm thu mặc định lấy **giá hiệu lực hiện hành** (gồm phụ lục), cho phép ghi giá khác.
  - Điều chỉnh nghiệm thu trên biên bản đã xác nhận (delta âm/dương, chặn âm tổng, giá trị theo bình quân); hủy biên bản phải hủy điều chỉnh trước.
  - `acceptedByTenderItem` — aggregate qty + value từ records/adjustments CONFIRMED.
- Reconciliation: acceptedQuantity + acceptedValue thật; 2 trạng thái derived mới (giao/nghiệm thu) + 3 cảnh báo mới; tab Hàng hóa hiện 3 badge trạng thái mỗi dòng; Tổng quan gói thầu có thẻ tiến độ 3 mặt (X/Y dòng đủ).
- UI: tab "Giao hàng" (kế hoạch + phiếu giao + trả lại/thu hồi), chi tiết phiếu giao (serial, confirm/cancel), chi tiết phiếu trả; tab "Nghiệm thu" (danh sách biên bản), chi tiết biên bản (dòng + giá trị + điều chỉnh + confirm/cancel); tab nav 7 mục.

### Test đã viết
- Unit (+8): deliveryStatusOf/acceptanceStatusOf (kể cả tụt trạng thái sau trả hàng).
- Integration (+15): deliveries (giao 2 lần → FULLY_DELIVERED + 2 movements, chặn giao vượt onHand, giao vượt hợp đồng sau phụ lục giảm → cảnh báo, khách trả một phần → đảo stock + chặn trả vượt, thu hồi → movement RECALL, serial giao→trả→hủy trả đủ vòng, hủy phiếu giao đảo + chặn khi có return, RBAC PURCHASING), acceptances (giao đủ nghiệm thu thiếu → 2 trạng thái độc lập + cảnh báo, nghiệm thu 2 lần cộng dồn + giá trị, giá mặc định theo phụ lục giá, điều chỉnh giảm + chặn âm, nghiệm thu vượt → cảnh báo, hủy biên bản đảo + chặn khi còn điều chỉnh, RBAC WAREHOUSE).
- Fixture `setupStockedTender` dùng chung (tender + PO + nhận đủ hàng + serial).

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 60/60 — `pnpm test:integration` ✅ 64/64 — `pnpm build` ✅ (29 routes)

### Hạng mục chưa hoàn thành
- Cảnh báo theo deadline (sắp đến hạn giao, giao chậm) — Phase 6 alerts (dữ liệu deadline đã có trên đối soát).
- Hóa đơn/công nợ (Phase 4), lợi nhuận theo nghiệm thu (Phase 5 — acceptedValue đã sẵn).

### Rủi ro / giả định mở
- Giao vượt SL hợp đồng cho phép có chủ đích (cảnh báo, không chặn) — nếu pilot muốn chặn cứng, đổi 1 dòng trong confirmDeliveryOrder.

---

## Phase 4 — Hóa đơn và công nợ ✅ HOÀN THÀNH (2026-07-22)

### Hạng mục đã hoàn thành
- Schema + migration `20260722035755_phase4_invoicing_payments`: `sales_invoices(+items)`, `supplier_invoices(+items)`, `receipts` + `receipt_allocations`, `supplier_payments` + `supplier_payment_allocations`, `advances` + `advance_allocations`, `retentions`, `guarantees` + enums (`PaymentMethod`, `AdvanceDirection`, `RetentionStatus`, `GuaranteeType/Status`).
- Module `invoicing`: hóa đơn đầu ra (dòng mặc định giá hiệu lực, totals snapshot khi confirm, chặn hủy khi còn phân bổ CONFIRMED), hóa đơn NCC (số NCC bắt buộc, unique per supplier, dòng gắn tenderItem làm nguồn actual cost), aggregates per item (invoiced excl + collected pro-rata theo tỷ trọng dòng) + trạng thái NOT/PARTIALLY/FULLY_INVOICED trên đối soát.
- Module `payments`:
  - Phiếu thu/chi + phân bổ **nhiều-nhiều** (replace-all editor; Σ ≤ số tiền phiếu khi set; ≤ outstanding từng hóa đơn khi confirm; hủy phiếu → outstanding hồi phục; phần chưa phân bổ hiển thị riêng).
  - Tạm ứng 2 chiều không bắt buộc gắn hóa đơn; áp dần/gỡ áp có audit; guard unapplied + outstanding + khớp đối tác.
  - Khoản giữ lại HELD/RELEASED/CANCELLED — HELD loại khỏi quá hạn thường trong aging; bảo lãnh 4 loại với expiry.
  - `aging.ts`: debtStatusOf (PAID/NOT_DUE/DUE_SOON/DUE/OVERDUE, cửa sổ 7 ngày, ngày theo Asia/Ho_Chi_Minh) + buckets 1-30/31-60/61-90/>90 + computeReceivable/PayableAging (finance.read).
- UI: tab "Hóa đơn & thanh toán" trong tender (hóa đơn + giữ lại + bảo lãnh + 3 KPI), chi tiết hóa đơn đầu ra/đầu vào (dòng + lịch sử thanh toán + confirm/cancel), /finance (aging 2 chiều + buckets + KPI), phiếu thu/chi (+allocation editor dùng chung), tạm ứng (list/detail/áp hóa đơn); nav thêm "Hóa đơn NCC" + "Công nợ"; tab nav tender 8 mục.

### Test đã viết
- Unit (+6): debtStatusOf (PAID, không hạn, DUE_SOON/DUE/OVERDUE, retention-only → NOT_DUE, retention một phần → OVERDUE), agingBucketOf, businessToday (đổi múi giờ VN).
- Integration (+11): giá dòng mặc định theo hợp đồng + totals snapshot; **1 hóa đơn thu nhiều lần → PAID**; **1 khoản thu phân bổ nhiều hóa đơn**; chặn phân bổ vượt phiếu/vượt outstanding; hủy phiếu thu hồi phục outstanding + cho phép hủy hóa đơn sau đó; chặn hủy hóa đơn còn phân bổ; **1 phiếu chi trả nhiều hóa đơn NCC**; **tạm ứng trước hóa đơn rồi áp** + chặn áp vượt; **khoản giữ lại loại khỏi quá hạn + giải tỏa quay lại OVERDUE**; collected pro-rata về từng dòng thầu khớp tổng; RBAC (PM không tạo phiếu thu, VIEWER không xem aging).

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 66/66 — `pnpm test:integration` ✅ 75/75 — `pnpm build` ✅ (46 routes)

### Hạng mục chưa hoàn thành
- Dashboard tổng quan + lợi nhuận/dòng tiền (Phase 5 — mọi nguồn số đã sẵn: committed/planned/actual cost, accepted value, receipts/payments).
- Excel export có authorization (Phase 5).
- Cảnh báo tự động hóa đơn sắp đến hạn/quá hạn/bảo lãnh hết hạn (Phase 6 — dữ liệu aging + guarantee đã có).

### Rủi ro / giả định mở
- Phân bổ khoản thu về từng dòng thầu dùng pro-rata theo tỷ trọng giá trị dòng (có VAT) — ghi trong assumptions; đủ cho quản trị, không phải số kế toán.
- Phiếu thu đã CONFIRMED không sửa phân bổ (đúng nguyên tắc chứng từ); thu thừa nên dùng tạm ứng.

---

## Phase 5 — Chi phí và báo cáo ✅ HOÀN THÀNH (2026-07-22)

### Hạng mục đã hoàn thành
- Schema + migration `20260722050454_phase5_direct_costs`: `cost_categories`, `direct_costs`, `cost_allocations` + enum `CostAllocationMethod` (MANUAL/BY_VALUE/BY_QUANTITY).
- Module `costs`:
  - Chi phí trực tiếp với phạm vi toàn gói/lô/dòng/phiếu giao; **VAT không khấu trừ tính vào chi phí** (`effectiveCostAmount`).
  - Phân bổ: MANUAL (Σ phải đúng bằng chi phí hiệu dụng — chặn khi confirm), BY_VALUE/BY_QUANTITY (tự tính khi confirm từ giá trị/số lượng hiệu lực, **dòng cuối nhận phần dư** để tổng khớp tuyệt đối — `allocation.ts` thuần + unit test).
  - Vòng đời DRAFT→CONFIRMED→CANCELLED; hủy → loại khỏi aggregate, bản ghi giữ nguyên.
- **Domain service tài chính tập trung** (`reporting/financials.ts` — mục 8 master prompt):
  - 3 lớp lợi nhuận: planned (doanh thu chưa VAT − giá mua kế hoạch − chi phí TT), committed (− giá cam kết PO), accepted (doanh thu nghiệm thu − giá cam kết bình quân × SL nghiệm thu − chi phí TT theo tỷ lệ).
  - Dòng tiền ròng tách khỏi lợi nhuận: org-level (Σ phiếu thu/chi + tạm ứng CONFIRMED) và tender-level (allocation + pro-rata multi-tender, tạm ứng gắn gói; áp tạm ứng không đếm đôi).
  - Quy tắc VAT đủ 3 vế (doanh thu chưa VAT ra, giá vốn chưa VAT khấu trừ, VAT không khấu trừ vào chi phí).
- Dashboard (`reporting/dashboard.ts` + UI mới): 13 chỉ số mục 10.2 (gói đang thực hiện, giá trị HĐ, phải thu/trả, đã thu/chi, dòng tiền, 3 lớp LN, đến hạn, quá hạn, **gói nguy cơ chậm** = quá deadline mà giao chưa đủ); block tài chính **null cho user thiếu finance.read** (không rời server); bảng tài chính theo gói + drill về đối soát.
- **Drill-down giao dịch nguồn** (mục 10.5): trang `/tenders/{id}/items/{itemId}/transactions` — movements (kể cả CANCELLED gạch mờ), phân bổ PO, nghiệm thu + điều chỉnh, dòng hóa đơn, chi phí phân bổ; các số Đặt/Nhận/Giao/Nghiệm thu trên bảng đối soát bấm được.
- **Excel export có authorization** (mục 9): `/api/exports/tenders` (danh sách + cột LN chỉ khi finance.read) và `/api/exports/tenders/{id}` (đối soát ~27 cột, cột tiền theo includesMoney, cột giá vốn/chi phí theo includesCost) — cùng serializer chính sách với UI; nút xuất trên dashboard/danh sách/đối soát.
- Đối soát thêm cột `directCostAllocated`; tab "Chi phí" trong tender (10 tab).

### Test đã viết
- Unit (+5): splitProportionally (chia 3 phần dư chính xác, theo giá trị, bỏ weight 0), effectiveCostAmount (VAT khấu trừ/không).
- Integration (+11): costs (BY_VALUE đúng tỷ trọng 10:150, BY_QUANTITY 10:3 tổng khớp tuyệt đối, VAT không khấu trừ + scope 1 dòng, MANUAL chặn thiếu/lệch rồi khớp, hủy đảo aggregate giữ bản ghi, RBAC PM/VIEWER, scope sai chặn), financials (kịch bản đầy đủ **số tay tính đến đồng**: planned 14M/committed 10.5M/accepted 393.750/cash 6M-3M; dashboard null cho PM; **export VIEWER không chứa cột giá vốn** còn ADMIN có; financials chặn PURCHASING).

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 71/71 — `pnpm test:integration` ✅ 86/86 — `pnpm build` ✅ (50 routes)

### Hạng mục chưa hoàn thành
- Phase 6: documents, alerts page, seed 2 bộ dữ liệu, E2E Playwright, backup scripts, deployment guide Coolify, hướng dẫn sử dụng.

### Rủi ro / giả định mở
- Giá vốn phần nghiệm thu theo đơn giá cam kết bình quân (assumption #23) — chuyển sang actual cost khi hóa đơn NCC phủ đủ là extension point ghi sẵn trong financials.ts.
- Dashboard tính tuần tự per tender — đủ nhanh cho vài trăm gói; khi chậm sẽ thêm read model (ADR-005 đã chừa chỗ).

---

## Phase 6 — Hoàn thiện pilot ✅ HOÀN THÀNH (2026-07-22)

### Hạng mục đã hoàn thành
- **Documents** (migration `20260722052443_phase6_documents`): bảng `documents` + `document_links` (liên kết mọi loại nghiệp vụ); storage trừu tượng (`DocumentStorage` interface, local-disk backend, S3 là extension point ghi rõ); upload qua server action (20MB, phân loại); **download qua route authorized** `/api/documents/{id}` — không có public URL cố định, mỗi lượt tải ghi audit (người tải + thời gian); tab "Chứng từ" trong tender (12 tab); xóa có audit.
- **Trang cảnh báo `/alerts`** — đủ **10 loại** mục 13: sắp đến hạn giao, giao chậm, đã giao chưa nghiệm thu, hóa đơn sắp đến hạn, công nợ quá hạn (thu+trả), PO chưa nhận đủ, giá vốn cam kết vượt kế hoạch, giao vượt HĐ, nghiệm thu vượt HĐ, bảo lãnh sắp hết hạn (30 ngày). Mỗi loại chỉ tính khi caller có quyền tương ứng (không rò tài chính); sắp theo mức độ; bấm tới đúng trang xử lý; nav "Cảnh báo".
- **Backup/restore**: `scripts/backup.sh` (pg_dump custom, giữ 14 bản), `scripts/restore.sh` (--clean) + `docs/backup-restore.md`. **Đã verify thật**: backup dev DB (184KB) → restore vào `tender_restore_check` → đối chiếu (tenders=1, item_movements=14) → dropdb.
- **Seed 2 bộ dữ liệu**: seed-demo idempotent theo từng phần — GT-2026-001 (đủ vòng đời + 2 chi phí Phase 5: BY_VALUE có VAT khấu trừ + MANUAL VAT không khấu trừ) và GT-2026-002 (đầu vòng đời: HĐ xác nhận, PO đặt một phần, tạm ứng 20%).
- **E2E tests** (`pnpm test:e2e`): chạy **bản build production standalone** (:3400, DB test) + Chromium thật — 5 flows: login sai hiện lỗi, login đúng vào dashboard, tạo khách hàng + gói thầu + mặt hàng **qua UI** rồi đối soát hiển thị đúng 11.000.000 đ, **VIEWER bị chặn server-side** (/finance → /forbidden, dashboard không có KPI tiền), logout thu hồi phiên.
- **Docs bộ đủ mục 18**: deployment-coolify.md (env/volume/health/sự cố), backup-restore.md, testing-guide.md (bản đồ kịch bản §16 → file test), database-schema.md (bản đồ bảng + bất biến), user-guide.md (quy trình 13 bước cho người dùng cuối); README cập nhật; `docker-compose.production.yml`.

### Test đã viết
- Integration (+3): documents (upload→link→download đúng bytes + audit người tải→delete; chặn file rỗng; RBAC VIEWER không upload + org B không tải file org A).
- E2E (+5) như trên.

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 71/71 — `pnpm test:integration` ✅ 89/89 — `pnpm build` ✅ (53 routes) — `pnpm test:e2e` ✅ 5/5
- Backup → restore → verify counts ✅ (lệnh ghi ở trên)

---

# ✅ CHECKLIST HOÀN THÀNH MVP (tiêu chí mục 17)

| Tiêu chí | Trạng thái | Bằng chứng |
|---|---|---|
| Nhập được ≥ 2 bộ dữ liệu gói thầu mẫu | ✅ | GT-2026-001 + GT-2026-002 (seed-demo qua services thật) |
| Tổng giá trị hợp đồng khớp dữ liệu nguồn | ✅ | Import preview đối chiếu tổng; contract snapshot = Σ dòng; test `import.test.ts` totals |
| Theo dõi từng dòng hàng từ mua đến nghiệm thu | ✅ | Bảng đối soát + drill-down giao dịch nguồn per item |
| Theo dõi hóa đơn, phải thu, phải trả | ✅ | /finance aging 2 chiều + trạng thái NOT_DUE→PAID |
| Thanh toán từng phần hoạt động đúng | ✅ | `invoicing.test.ts`: 1 HĐ nhiều lần thu, 1 khoản thu nhiều HĐ |
| Hàng trả lại và điều chỉnh hoạt động đúng | ✅ | supplier/customer return + acceptance adjustment tests |
| Lợi nhuận và dòng tiền tính riêng | ✅ | financials.ts + test tay tính; dashboard hiển thị tách |
| Không có lỗi authorization nghiêm trọng | ✅ | RBAC + org-isolation tests mọi module; E2E VIEWER server-side |
| Không dùng floating point cho tính tiền | ✅ | Prisma.Decimal toàn bộ; unit tests làm tròn |
| Chứng từ xác nhận không bị sửa trực tiếp | ✅ | InvalidStateError guards + tests từng loại chứng từ |
| Có audit log | ✅ | Mọi mutation + download chứng từ; trang /audit |
| Có Excel export | ✅ | 2 endpoint export theo quyền + test cột |
| Có Docker production build | ✅ | Dockerfile multi-stage + compose production (image build verify trên máy có Docker) |
| Có tài liệu triển khai Coolify | ✅ | docs/deployment-coolify.md |
| Lint / Typecheck / Unit / Integration / E2E / Build | ✅ | 71 + 89 + 5 tests, build 53 routes — tất cả xanh |

**MVP HOÀN THÀNH** — sẵn sàng pilot với dữ liệu doanh nghiệp thật.

---

## Hardening — Sửa 4 phát hiện từ code review (2026-07-31)

### Hạng mục đã hoàn thành
- **Đánh số chứng từ chống race**: `nextDocumentNumber` chuyển vào TRONG transaction insert, mở đầu bằng `pg_advisory_xact_lock(hashtext(orgId), hashtext(prefix))` — khóa nhả tự động khi COMMIT/ROLLBACK nên cửa sổ count→insert được tuần tự hóa theo (org, prefix). Refactor đồng loạt 14 điểm tạo chứng từ (PO/PP/GR/SR/DP/DO/CR/AC/AA/SI/AD/PM/RC/DC): số tự sinh cấp trong transaction, số người dùng nhập vẫn pre-check + unique constraint là chốt cuối.
- **Rate limiting đăng nhập** (`src/modules/auth/rate-limit.ts`): sliding window 15 phút, 5 lần sai / email + 20 lần sai / IP; đăng nhập thành công xóa bucket email (giữ bucket IP chống quét tài khoản); lỗi `RateLimitError` (429) kèm retry-after; ghi chú rõ giới hạn in-process (đủ cho single container, chuyển Redis/Postgres khi scale replicas).
- **`itemHasActivity` đầy đủ**: kiểm tra toàn bộ 15 quan hệ tham chiếu `TenderItem` (kế hoạch mua, phân bổ, phiếu nhận/trả, movement, serial, giao hàng, nghiệm thu, hóa đơn 2 chiều, chi phí) qua một query `_count` — chặn xóa hàng hóa đã phát sinh nghiệp vụ dù chưa có hợp đồng.
- **Máy trạng thái gói thầu** (`src/modules/tenders/status.ts`): ACTIVE→COMPLETED/CANCELLED, COMPLETED→ACTIVE; CANCELLED là trạng thái cuối. Hủy gói thầu bị chặn khi còn hợp đồng CONFIRMED (phải hủy hợp đồng trước).

### Test đã viết
- Unit (+18): login-rate-limit (10 — budget email/IP, cửa sổ trượt, normalize email, reset sau thành công, quét tài khoản theo IP), tender-status (8 — bảng transition hợp lệ/chặn, no-op, thông điệp terminal).
- Integration (+10): document-numbering (4 — 6 create song song ra số duy nhất liền mạch, nối tiếp sequence, độc lập theo org, số tay trùng vẫn Conflict), auth rate limit (3 — khóa email sau 5 lần kể cả mật khẩu đúng + không thêm audit row khi bị chặn, email khác không ảnh hưởng, thành công reset budget), tenders (3 — state machine + CANCELLED terminal, chặn hủy khi còn HĐ hiệu lực rồi hủy được sau khi hủy HĐ, chặn xóa item có kế hoạch mua & item sạch vẫn xóa được).

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 89/89 — `pnpm test:integration` ✅ 99/99 — `pnpm build` ✅ — `pnpm test:e2e` ✅ 5/5

---

## Hardening đợt 2 — Hiệu năng, upload, headers, health check (2026-07-31)

### Hạng mục đã hoàn thành
- **Khử N+1 query**: `cancelReceipt` gom guard trả-hàng thành MỘT `groupBy` theo (tenderItemId, movementType) cho mọi dòng + gom xóa serial thành một `deleteMany`; `confirmSupplierPayment` / `confirmReceipt` dùng hàm batch mới `outstandingOfSupplierInvoices` / `outstandingOfSalesInvoices` (một query cho mọi hóa đơn được phân bổ, hàm số ít ủy quyền sang hàm batch — không trùng logic).
- **Whitelist loại file upload** (`src/modules/documents/file-types.ts`): extension là cổng chính (25 loại: PDF, ảnh, Office, ODF, TXT/CSV, **XML hóa đơn điện tử**, ZIP/RAR/7Z); MIME client khai chỉ được phép *khớp* extension hoặc generic (octet-stream/rỗng) — chặn exe/script/HTML/SVG và double-extension (`.pdf.exe`); MIME lưu kho chuẩn hóa theo extension; form upload thêm `accept` hint.
- **HTTP security headers** (`next.config.ts`): CSP chặt (app tự chứa, không asset ngoài; `unsafe-eval` chỉ dev), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS.
- **Health check**: route công khai `/api/health` (SELECT 1 → 200/503, thêm vào PUBLIC_PATHS của middleware); `HEALTHCHECK` trong Dockerfile (node fetch, start-period 30s trùm migrate) + healthcheck cho service `app` trong compose production.

### Test đã viết
- Unit (+7): document-file-types (extension case-insensitive, loại hợp lệ, chặn exe/script/web, double extension, MIME mâu thuẫn, chuẩn hóa MIME, danh sách extension public).
- Integration (+3): documents whitelist (exe/html/pdf.exe/MIME nói dối bị chặn; XLSX octet-stream nhận MIME chuẩn; XML đi qua), inventory (hủy phiếu nhận 2 dòng có serial: guard trả-hàng theo dòng chặn rồi cho hủy sau khi đảo phiếu trả, movement CANCELLED, serial biến mất, đối soát về 0), health (200 + db up, không cần auth).
- E2E (+2): security headers trên bản build production (CSP có frame-ancestors 'none', không unsafe-eval, nosniff, DENY, HSTS, không x-powered-by), `/api/health` trả 200 không redirect login.

### Lệnh kiểm tra đã chạy (tất cả PASS)
- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ 96/96 — `pnpm test:integration` ✅ 102/102 — `pnpm build` ✅ (54 routes) — `pnpm test:e2e` ✅ 7/7
