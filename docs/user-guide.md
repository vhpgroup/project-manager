# Hướng dẫn sử dụng nhanh

## Đăng nhập & vai trò

Đăng nhập bằng email + mật khẩu. Menu bên trái chỉ hiện những phần bạn có quyền:

| Vai trò | Làm được gì |
|---|---|
| ADMIN | Toàn quyền + quản lý người dùng + nhật ký hệ thống |
| DIRECTOR | Xem tất cả (kể cả giá vốn, lợi nhuận, công nợ), xác nhận chứng từ |
| PROJECT_MANAGER | Gói thầu, hợp đồng, giao hàng, nghiệm thu, chứng từ |
| PURCHASING | NCC, kế hoạch mua, đơn mua, giá mua (không thấy lợi nhuận/công nợ) |
| WAREHOUSE_DELIVERY | Nhận hàng, serial, giao hàng, trả hàng |
| ACCOUNTANT | Hóa đơn, thu chi, tạm ứng, giữ lại, chi phí, công nợ, báo cáo tài chính |
| VIEWER | Chỉ xem dữ liệu vận hành (không thấy giá, tiền) |

## Quy trình chuẩn cho một gói thầu

1. **Khách hàng** → tạo khách hàng (chủ đầu tư).
2. **Gói thầu → Thêm gói thầu** → nhập thông tin trúng thầu.
3. **Tab Nhập Excel** → tải file danh mục (.xlsx) → hệ thống tự ánh xạ cột tiếng Việt → sửa nếu cần → *Kiểm tra dữ liệu* → đối chiếu tổng tiền với file gốc → *Xác nhận nhập*. (Nhập lại đúng file cũ sẽ bị chặn — không lo trùng.)
4. **Tab Hợp đồng** → tạo hợp đồng (giá trị tự chốt từ danh mục) → **Xác nhận**. Từ lúc này danh mục khóa — mọi thay đổi số lượng/giá/model đi qua **phụ lục** (tạo phụ lục → thêm nội dung điều chỉnh → xác nhận).
5. **Tab Mua hàng** → lập *kế hoạch mua* (giá vốn kế hoạch) → tạo **đơn mua** ở menu Mua hàng, thêm dòng, **phân bổ vào dòng thầu**, xác nhận.
6. **Nhận hàng**: mở đơn mua → tạo phiếu nhận → nhập số lượng theo phân bổ (hàng serial nhập đủ serial) → xác nhận. Nhận nhiều lần được; nhận vượt phân bổ bị chặn.
7. **Tab Giao hàng** → tạo phiếu giao (chỉ giao được hàng đang giữ) → xác nhận. Khách trả lại/thu hồi có phiếu riêng.
8. **Tab Nghiệm thu** → biên bản nghiệm thu (độc lập với giao hàng) → xác nhận; sai sót xử lý bằng *điều chỉnh nghiệm thu*.
9. **Tab Hóa đơn & thanh toán** → hóa đơn đầu ra (dòng lấy giá hợp đồng hiện hành) → xác nhận. Ghi **khoản giữ lại** (5% bảo hành) và **bảo lãnh** ở đây.
10. **Công nợ** → phiếu thu, phân bổ vào một/nhiều hóa đơn → xác nhận. Tạm ứng nhận trước khi có hóa đơn ghi ở mục **Tạm ứng**, sau này áp vào hóa đơn.
11. Hóa đơn NCC ghi ở **Hóa đơn NCC**; phiếu chi phân bổ tương tự.
12. **Tab Chi phí** → ghi chi phí trực tiếp (vận chuyển, lắp đặt…), chọn cách phân bổ; VAT không khấu trừ tự tính vào chi phí.
13. **Tab Chứng từ** → upload file hợp đồng/biên bản/hóa đơn scan; tải xuống có kiểm tra quyền và ghi nhật ký.

## Đọc số liệu

- **Bảng đối soát** (tab Hàng hóa): mỗi dòng hàng có SL hiệu lực (sau phụ lục), đã đặt/nhận/giữ/giao/nghiệm thu + 3 badge trạng thái + cảnh báo đỏ. **Bấm vào các con số** để xem danh sách giao dịch tạo nên số đó.
- **Tổng quan**: 13 chỉ số toàn công ty — 3 lớp lợi nhuận (kế hoạch/cam kết/nghiệm thu), dòng tiền ròng (≠ lợi nhuận), quá hạn, gói nguy cơ chậm.
- **Cảnh báo**: gom 10 loại cảnh báo, bấm từng dòng để tới đúng chỗ cần xử lý.
- **Xuất Excel**: nút ⬇ ở Tổng quan / danh sách gói thầu / bảng đối soát — file chỉ chứa cột bạn có quyền xem.

## Nguyên tắc chứng từ (áp dụng toàn hệ thống)

- Chứng từ **nháp** sửa thoải mái; **đã xác nhận** thì không sửa — muốn sửa phải **hủy** (số liệu tự đảo) hoặc tạo **chứng từ điều chỉnh**; bản ghi hủy vẫn lưu để truy vết.
- Mọi thao tác quan trọng vào **Nhật ký hệ thống** (ai, lúc nào, trước/sau).
