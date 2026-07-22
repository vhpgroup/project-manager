# Implementation Plan — Tender Management System

Web app nội bộ quản lý toàn bộ vòng đời các gói thầu đã trúng: hợp đồng, mua vào, nhận hàng, giao hàng, nghiệm thu, hóa đơn, công nợ, thu chi, chi phí, dòng tiền và lợi nhuận theo từng gói.

## Nguyên tắc xuyên suốt

1. **Giao dịch nguồn là dữ liệu chuẩn** — mọi số tổng (đã nhận, đã giao, đã nghiệm thu, đã thu tiền, giá vốn thực tế…) được tính từ các giao dịch đã `CONFIRMED`, không cho sửa trực tiếp. Read model/cache (nếu có) phải rebuild được từ giao dịch nguồn.
2. **Decimal cho tiền và số lượng** — PostgreSQL `NUMERIC` + `Prisma.Decimal`; không dùng `number` của JS cho phép tính tài chính.
3. **Không sửa đè chứng từ đã xác nhận** — vòng đời `DRAFT → CONFIRMED → CANCELLED`; sai thì hủy/đảo/điều chỉnh, kèm audit log; không hard delete chứng từ tài chính.
4. **Organization scope ở mọi query** — `organizationId` lấy từ session, không tin client.
5. **Authorization ở server** — người không có quyền tài chính không nhận được dữ liệu giá vốn/công nợ/lợi nhuận từ server (kể cả export Excel).
6. **Vertical slice chạy được** — mỗi phase kết thúc bằng lint + typecheck + unit + integration + production build xanh.

## Phase 0 — Khảo sát và nền tảng ✅ (đang thực hiện)

- Khảo sát repository (trống) và môi trường; khởi tạo git.
- Scaffold Next.js App Router + TypeScript strict + Tailwind.
- PostgreSQL 15 + Prisma; schema nền: `Organization`, `User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `Session`, `AuditLog`.
- Authentication: đăng nhập email/mật khẩu (scrypt), session token hash trong DB, cookie httpOnly; đăng xuất thu hồi session.
- Authorization: permission catalog + role mặc định (ADMIN, DIRECTOR, PROJECT_MANAGER, PURCHASING, WAREHOUSE_DELIVERY, ACCOUNTANT, VIEWER); guard `requireAuth` / `requirePermission`.
- Audit log service nền tảng (before/after diff, metadata phiên).
- App shell: đăng nhập, layout điều hướng theo quyền, trang dashboard khung.
- Seed: organization demo + tài khoản demo cho từng vai trò.
- Docker: `Dockerfile` (multi-stage, standalone), `docker-compose.dev.yml` (postgres cho dev).
- Tests: unit (password, permission, audit diff) + integration (login/logout/expiry, cross-org denial, permission denial).

## Phase 1 — Gói thầu

- Module `customers`, `tenders`, `contracts`.
- Model: `Customer`, `CustomerContact`, `Tender`, `TenderLot`, `TenderItem`, `Contract`, `ContractAmendment`, `ContractAmendmentItem`.
- CRUD + validation (Zod) + authorization + audit.
- Import Excel danh mục hàng hóa (upload → chọn sheet → map cột → preview → validate → confirm trong transaction; chống trùng bằng hash file + import batch + business key).
- Bảng đối soát mặt hàng cơ bản (contract quantity, các cột còn lại = 0 cho đến khi có nghiệp vụ).
- Trang danh sách gói thầu: tìm kiếm, lọc, sắp xếp, pagination; chi tiết gói thầu dạng tab.

## Phase 2 — Mua và nhận hàng

- Module `suppliers`, `purchasing`, `inventory`.
- Model: `Supplier`, `SupplierContact`, `PurchasePlan(+Item)`, `PurchaseOrder(+Item)`, `PurchaseItemAllocation`, `GoodsReceipt(+Item)`, `SupplierReturn(+Item)`, `SupplierInvoice(+Item)` (khung), `ItemMovement`, `SerialNumber`, `SerialMovement`.
- Phân bổ 1 dòng đơn mua → n TenderItem; nhận hàng nhiều lần; trả NCC; movement `SUPPLIER_RECEIPT` / `SUPPLIER_RETURN`.
- Committed cost tính từ PO đã CONFIRMED.
- Trạng thái mua hàng tự động: NOT_ORDERED → … → FULLY_RECEIVED.

## Phase 3 — Giao và nghiệm thu

- Module `deliveries`, `acceptances`.
- Model: `DeliveryPlan`, `DeliveryOrder`, `DeliveryItem`, `CustomerReturn(+Item)`, `AcceptanceRecord`, `AcceptanceItem`, `AcceptanceAdjustment`.
- Giao ≠ nghiệm thu (hai nghiệp vụ độc lập); movement `CUSTOMER_DELIVERY` / `CUSTOMER_RETURN` / `RECALL`.
- Trạng thái giao hàng + nghiệm thu tự động; cảnh báo giao/nghiệm thu vượt số lượng hợp đồng.

## Phase 4 — Hóa đơn và công nợ

- Module `invoicing`, `payments`.
- Model: `SalesInvoice(+Item)`, `SupplierInvoice` hoàn thiện, `Receipt`, `ReceiptAllocation`, `SupplierPayment`, `SupplierPaymentAllocation`, `Advance`, `Retention`, `Guarantee`.
- Nhiều-nhiều: 1 hóa đơn ↔ n lần thanh toán; 1 khoản thu/chi ↔ n hóa đơn; tạm ứng chưa gắn hóa đơn; khoản giữ lại không tính nợ quá hạn thường.
- Tuổi nợ phải thu/phải trả; trạng thái công nợ NOT_DUE → PAID.

## Phase 5 — Chi phí và báo cáo

- Module `costs`, `reporting`.
- Model: `CostCategory`, `DirectCost`, `CostAllocation` (MANUAL / BY_VALUE / BY_QUANTITY).
- Domain service tài chính tập trung: planned/committed/accepted profit, net cash flow, quy tắc VAT, làm tròn — full unit test.
- Dashboard tổng quan với drill-down về chứng từ nguồn; Excel export áp dụng authorization.

## Phase 6 — Hoàn thiện pilot

- Module `documents` (S3-compatible + signed URL, dev fallback local), `notifications` (cảnh báo trong app).
- Permission review + audit review; backup/restore scripts; seed 2 bộ dữ liệu gói thầu mẫu; E2E tests (Playwright); Docker production config; deployment guide Coolify; hướng dẫn sử dụng.

## Định nghĩa hoàn thành mỗi phase

- `pnpm lint` ✅ — `pnpm typecheck` ✅ — `pnpm test:unit` ✅ — `pnpm test:integration` ✅ — `pnpm build` ✅
- `docs/progress.md` cập nhật: việc đã xong, file/migration/test đã tạo, lệnh đã chạy, việc còn lại, rủi ro.
