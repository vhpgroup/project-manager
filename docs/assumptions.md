# Assumptions — Giả định đang áp dụng

Các giả định dưới đây được áp dụng cho đến khi có yêu cầu khác. Mỗi giả định có thể đảo ngược mà không phá vỡ dữ liệu.

## Môi trường & vận hành

1. **Sandbox phát triển không có Docker daemon** — Dockerfile và compose files được viết theo chuẩn Next.js standalone + Postgres 16, nhưng việc build image được verify trên CI/VPS thật, không phải trong sandbox này. Dev trong sandbox chạy PostgreSQL 15 cài trực tiếp.
2. Production chạy trên VPS Ubuntu qua Coolify, 1 node, không cần HA trong MVP.
3. Số người dùng 2–10, dữ liệu vài trăm gói thầu — chưa cần cache layer/queue phân tán; background job dùng cơ chế in-process + bảng job, có extension point để chuyển sang worker riêng.

## Nghiệp vụ

4. **Tiền tệ mặc định VND**, làm tròn về đơn vị đồng (0 chữ số thập phân) theo quy tắc **half-up** khi hiển thị/tổng hợp; các phép nhân đơn giá × số lượng giữ nguyên độ chính xác Decimal cho đến bước làm tròn cuối. Ngoại tệ: lưu `currencyCode` nhưng MVP không xử lý tỷ giá.
5. **Múi giờ nghiệp vụ Asia/Ho_Chi_Minh** — deadline và bucketing ngày (đến hạn, quá hạn) tính theo múi giờ này; DB lưu UTC (`timestamptz`).
6. Số lượng dùng `NUMERIC(18,3)` (hỗ trợ đơn vị lẻ như mét, kg); đơn giá và tiền dùng `NUMERIC(18,2)`; VND thực tế dùng phần nguyên nhưng giữ 2 số thập phân để tương thích ngoại tệ sau này.
7. Thuế suất VAT lưu dạng phần trăm `NUMERIC(5,2)` (vd 8.00, 10.00); một dòng hàng một thuế suất.
8. Giá trị nghiệm thu tính theo đơn giá hợp đồng hiện hành (sau phụ lục) tại thời điểm nghiệm thu, trừ khi biên bản ghi giá trị khác (AcceptanceItem lưu cả quantity và giá trị).
9. Kho trong MVP là "hàng đang giữ cho từng gói" — không có kho vật lý đa địa điểm; tồn = tổng movement CONFIRMED theo tenderItem.
10. Serial tracking bật theo từng item (`serialTrackingRequired`); item không bắt buộc serial vẫn nhận/giao theo số lượng.

## Tài khoản & phân quyền

11. **Email đăng nhập unique toàn hệ thống** (không chỉ trong organization) — đơn giản cho MVP; một user thuộc đúng một organization.
12. Role là system role toàn cục (ADMIN, DIRECTOR, PROJECT_MANAGER, PURCHASING, WAREHOUSE_DELIVERY, ACCOUNTANT, VIEWER); chưa cho tạo custom role trong MVP. Một user có thể giữ nhiều role.
13. `PURCHASING` xem được giá mua/đơn mua (bản chất công việc) nhưng **không** xem được lợi nhuận, công nợ tổng và chi phí ngoài mua hàng (`finance.read`).
14. Session TTL mặc định 7 ngày, gia hạn trượt (sliding) khi hoạt động; đăng xuất thu hồi session phía server.

## Kỹ thuật

15. Password hash bằng **scrypt** (node:crypto, N=16384, r=8, p=1, salt 16 bytes) — không thêm dependency native; có thể nâng cấp tham số về sau nhờ format `scrypt$N$r$p$salt$hash` tự mô tả.
16. Session token 32 bytes random; DB chỉ lưu **SHA-256(token)** — lộ DB không lộ token phiên.
17. ID dùng `cuid()` — an toàn, không lộ thứ tự; số chứng từ nghiệp vụ (PO number, invoice number…) là chuỗi riêng có sequence theo organization (triển khai từ Phase 1).
18. Import Excel dùng thư viện `exceljs` (thêm ở Phase 1); export Excel cùng thư viện.
19. Chứng từ file trong dev lưu `./storage` local; production dùng S3-compatible (cấu hình env) — cùng một interface `DocumentStorage`.
20. Audit log ghi JSON before/after cho các trường thay đổi, che các trường nhạy cảm (`passwordHash`, token, secret) ở tầng service trước khi ghi.

## Tài chính (Phase 4–5)

21. Không có sổ "kế hoạch chi phí trực tiếp" riêng — DirectCost CONFIRMED dùng chung cho lớp lợi nhuận kế hoạch và cam kết; lớp nghiệm thu phân bổ theo tỷ lệ nghiệm thu/hiệu lực.
22. VAT hóa đơn NCC mặc định được khấu trừ (không tính vào giá vốn); riêng chi phí trực tiếp có cờ `vatDeductible` — không khấu trừ thì cộng vào chi phí.
23. Giá vốn của phần nghiệm thu tính theo **đơn giá cam kết bình quân** (committedCost/orderedQty); giá vốn thực tế từ hóa đơn NCC hiển thị tham khảo, chưa thay thế trong công thức lợi nhuận (extension point).
24. Khoản thu phân rã về từng dòng thầu theo pro-rata giá trị dòng (có VAT); chi tiền của hóa đơn NCC nhiều gói phân rã theo tỷ trọng dòng thuộc gói — đủ cho quản trị, không phải số kế toán.
25. Trạng thái công nợ DUE_SOON dùng cửa sổ 7 ngày trước hạn.
