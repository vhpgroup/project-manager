# Permissions — Mô hình phân quyền

## Mô hình

- **Permission**: mã quyền dạng `domain.action` (vd `tender.read`, `invoice.confirm`, `finance.read`). Catalog định nghĩa tại `src/modules/permissions/catalog.ts` và seed vào bảng `Permission`.
- **Role**: vai trò hệ thống (`isSystem = true`), gán tập permission qua `RolePermission`. Một user có thể có nhiều role qua `UserRole` — quyền là hợp (union) các permission.
- **AuthContext**: guard đọc session → nạp user + permissions → mọi service nhận `AuthContext { userId, organizationId, permissionCodes }`. Service là nơi kiểm tra quyền — không kiểm tra ở UI/CSS.
- **Field-level**: dữ liệu tài chính nhạy cảm (giá vốn, chi phí, công nợ phải trả, lợi nhuận) chỉ được trả về khi context có `finance.read` (hoặc quyền domain tương ứng, vd `purchasing.read` xem được giá mua). Serializer theo quyền nằm ở service, áp dụng cho cả UI lẫn export Excel.
- **Organization scope**: mọi query lọc theo `organizationId` từ session. `organizationId` do client gửi lên bị bỏ qua.

## Permission catalog (Phase 0)

| Code | Ý nghĩa |
|---|---|
| `org.manage` | Quản lý thông tin organization |
| `user.manage` | Tạo/sửa/khóa tài khoản, gán vai trò |
| `audit.read` | Xem audit log |
| `customer.read` / `customer.write` | Khách hàng |
| `supplier.read` / `supplier.write` | Nhà cung cấp |
| `tender.read` / `tender.write` / `tender.confirm` | Gói thầu, hợp đồng, phụ lục |
| `purchasing.read` / `purchasing.write` / `purchasing.confirm` | Kế hoạch mua, đơn mua, giá mua, hóa đơn NCC |
| `inventory.read` / `inventory.write` / `inventory.confirm` | Nhận hàng, trả NCC, serial, điều chỉnh |
| `delivery.read` / `delivery.write` / `delivery.confirm` | Kế hoạch giao, phiếu giao, thu hồi/trả lại |
| `acceptance.read` / `acceptance.write` / `acceptance.confirm` | Nghiệm thu, điều chỉnh nghiệm thu |
| `invoice.read` / `invoice.write` / `invoice.confirm` | Hóa đơn đầu ra/đầu vào |
| `payment.read` / `payment.write` / `payment.confirm` | Phiếu thu, phiếu chi, phân bổ, tạm ứng, giữ lại |
| `cost.read` / `cost.write` | Chi phí trực tiếp, phân bổ chi phí |
| `finance.read` | Dữ liệu tài chính nhạy cảm: giá vốn tổng hợp, công nợ, lợi nhuận, dòng tiền |
| `report.read` | Báo cáo vận hành (tiến độ, số lượng) |
| `report.finance` | Báo cáo tài chính quản trị + export tài chính |
| `document.read` / `document.write` | Chứng từ đính kèm |

## Ma trận vai trò mặc định

| Permission | ADMIN | DIRECTOR | PROJECT_MANAGER | PURCHASING | WAREHOUSE_DELIVERY | ACCOUNTANT | VIEWER |
|---|---|---|---|---|---|---|---|
| org.manage | ✅ | — | — | — | — | — | — |
| user.manage | ✅ | — | — | — | — | — | — |
| audit.read | ✅ | ✅ | — | — | — | — | — |
| customer.read | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ |
| customer.write | ✅ | — | ✅ | — | — | — | — |
| supplier.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| supplier.write | ✅ | — | — | ✅ | — | — | — |
| tender.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| tender.write | ✅ | — | ✅ | — | — | — | — |
| tender.confirm | ✅ | ✅ | ✅ | — | — | — | — |
| purchasing.read | ✅ | ✅ | — | ✅ | — | ✅ | — |
| purchasing.write | ✅ | — | — | ✅ | — | — | — |
| purchasing.confirm | ✅ | ✅ | — | ✅ | — | — | — |
| inventory.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| inventory.write | ✅ | — | — | — | ✅ | — | — |
| inventory.confirm | ✅ | ✅ | — | — | ✅ | — | — |
| delivery.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| delivery.write | ✅ | — | ✅ | — | ✅ | — | — |
| delivery.confirm | ✅ | ✅ | ✅ | — | ✅ | — | — |
| acceptance.read | ✅ | ✅ | ✅ | — | ✅ | ✅ | ✅ |
| acceptance.write | ✅ | — | ✅ | — | — | — | — |
| acceptance.confirm | ✅ | ✅ | ✅ | — | — | — | — |
| invoice.read | ✅ | ✅ | ✅ | — | — | ✅ | — |
| invoice.write | ✅ | — | — | — | — | ✅ | — |
| invoice.confirm | ✅ | ✅ | — | — | — | ✅ | — |
| payment.read | ✅ | ✅ | — | — | — | ✅ | — |
| payment.write | ✅ | — | — | — | — | ✅ | — |
| payment.confirm | ✅ | ✅ | — | — | — | ✅ | — |
| cost.read | ✅ | ✅ | — | — | — | ✅ | — |
| cost.write | ✅ | — | — | — | — | ✅ | — |
| finance.read | ✅ | ✅ | — | — | — | ✅ | — |
| report.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| report.finance | ✅ | ✅ | — | — | — | ✅ | — |
| document.read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| document.write | ✅ | — | ✅ | ✅ | ✅ | ✅ | — |

Ghi chú:
- `PURCHASING` thấy giá mua (thuộc `purchasing.read`) nhưng **không** thấy lợi nhuận/công nợ tổng (`finance.read`).
- `VIEWER` chỉ xem dữ liệu vận hành, không thấy giá mua, hóa đơn, thanh toán, chi phí, lợi nhuận.
- Ma trận seed tại `prisma/seed.ts`; ADMIN gán mọi permission tự động.

## Quy tắc kiểm thử bắt buộc

1. User thiếu permission gọi service → `AuthorizationError` (integration test theo module).
2. User org A truy vấn dữ liệu org B → không thấy dữ liệu (kể cả bằng ID trực tiếp).
3. Export Excel dùng cùng serializer — user không có `finance.read` không nhận cột tài chính.
4. Response cho user thiếu `finance.read` không chứa trường giá vốn/lợi nhuận (kiểm tra bằng test JSON).
