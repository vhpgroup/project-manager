# Testing Guide

## Ba tầng kiểm thử

| Tầng | Lệnh | Phạm vi | Yêu cầu |
|---|---|---|---|
| Unit | `pnpm test:unit` | Logic thuần: tiền/làm tròn, VAT, trạng thái derived, phân bổ chi phí, tuổi nợ, mapping Excel, mật khẩu | Không cần DB |
| Integration | `pnpm test:integration` | Services trên **PostgreSQL thật** (`TEST_DATABASE_URL`): nghiệp vụ, guard, RBAC, org-isolation, công thức tài chính | DB test; tự `migrate deploy` |
| E2E | `pnpm build && pnpm test:e2e` | Trình duyệt thật (headless Chromium) chạy trên **bản build production** (standalone :3400): login, tạo dữ liệu qua UI, RBAC server-side, logout | DB test + build |

Chạy tất cả gates như CI:
```bash
pnpm lint && pnpm typecheck && pnpm test:unit && pnpm test:integration && pnpm build && pnpm test:e2e
```

## Nguyên tắc viết test (đang áp dụng)

- **Fixtures qua factory** (`tests/helpers/db.ts`, `tests/helpers/fixtures.ts` — `setupStockedTender()` dựng tender đã nhận đủ hàng); không phụ thuộc thứ tự chạy: `ensureRbacSynced()` trong `beforeAll`, `resetBusinessData()` (TRUNCATE có thứ tự) trong `beforeEach`.
- Integration test chạy **single-thread** trên DB test riêng (`tender_test`) — không bao giờ trỏ production.
- Tiền: so sánh bằng chuỗi Decimal chính xác (`.toString()`), có case làm tròn tay tính (xem `financials.test.ts`).
- Mỗi module nghiệp vụ bắt buộc có test: từ chối theo quyền (AuthorizationError) và cách ly organization (NotFound khi truy cập chéo bằng ID).

## Bản đồ test theo kịch bản bắt buộc (master prompt §16)

| Kịch bản | File |
|---|---|
| Nhập cùng file Excel hai lần | `import.test.ts` |
| Một mặt hàng mua từ hai NCC | `purchasing.test.ts` |
| Một đơn mua nhận ba lần / trả một phần cho NCC | `inventory.test.ts` |
| Giao nhiều lần / khách trả một phần / giao đủ nghiệm thu chưa đủ / nghiệm thu giảm | `deliveries.test.ts`, `acceptances.test.ts` |
| 1 hóa đơn nhiều lần thu · 1 khoản thu nhiều hóa đơn · 1 khoản chi nhiều hóa đơn NCC | `invoicing.test.ts` |
| Tạm ứng trước hóa đơn · khoản giữ lại (không quá hạn thường) | `invoicing.test.ts` |
| Phụ lục tăng số lượng / đổi model | `contracts.test.ts` |
| Giá vốn cam kết vượt kế hoạch | `purchasing.test.ts`, `costs.test.ts` |
| Làm tròn VAT / phân bổ chi phí | `decimal.test.ts`, `item-money.test.ts`, `cost-allocation.test.ts` |
| Người không có quyền xem giá vốn / org A không vào org B | `rbac.test.ts`, `org-scope.test.ts` + từng module |
| Không sửa chứng từ đã xác nhận / hủy đảo đúng số | `contracts.test.ts`, `inventory.test.ts`, `deliveries.test.ts`, `costs.test.ts` |
| Export không lộ trường không có quyền | `financials.test.ts` |
| Dashboard truy ngược chứng từ nguồn | trang transactions + `financials.test.ts` |
| Backup/restore thành công | script verify (progress.md Phase 6) |
