# Domain Model

Mô hình nghiệp vụ theo phase. Trục xuyên suốt: **TenderItem** — mọi giao dịch mua/nhận/giao/nghiệm thu/hóa đơn cuối cùng đều đối chiếu về từng dòng hàng trúng thầu.

## Phase 0 — Tổ chức, người dùng, phiên, audit

- **Organization**: đơn vị thuê hệ thống; mọi dữ liệu nghiệp vụ mang `organizationId`.
- **User / Role / Permission / RolePermission / UserRole**: RBAC dữ liệu hóa; catalog quyền là nguồn chuẩn trong code, sync vào DB.
- **Session**: token phiên chỉ lưu dạng SHA-256; thu hồi phía server.
- **AuditLog**: diff before/after (đã che trường nhạy cảm) + metadata, ghi cùng transaction với mutation.

## Phase 1 — Khách hàng, gói thầu, hợp đồng

### Customer / CustomerContact
Chủ đầu tư / bên mua. `[organizationId, code]` unique.

### Tender / TenderLot / TenderItem
- **Tender**: gói thầu đã trúng. `[organizationId, code]` unique. `status` là trạng thái quản lý (ACTIVE/COMPLETED/CANCELLED); các trạng thái nghiệp vụ (mua, giao, nghiệm thu, hóa đơn, công nợ) **không lưu** mà tính từ giao dịch CONFIRMED.
- **TenderLot**: lô trong gói, `[tenderId, code]` unique.
- **TenderItem**: dòng hàng trúng thầu — trục đối soát. `[tenderId, itemCode]` unique (đồng thời là business key chống trùng khi import). Lưu số lượng/đơn giá/thuế **gốc theo hợp đồng**; VAT dòng = `round(qty × price × rate)` half-up 2dp, đơn giá có VAT đối chiếu với sai số ≤ 1 đồng.
- Các cột tổng (đã đặt, đã nhận, đã giao, đã nghiệm thu, giá vốn thực tế…) không tồn tại trên bảng — được tính từ nguồn (xem `reconciliation.ts`, ghi rõ nguồn từng cột theo phase).

### Contract / ContractAmendment / ContractAmendmentItem
- **Contract**: thuộc tender; giá trị (`contractValueExcludingTax/TaxAmount/IncludingTax`) chốt snapshot từ danh mục items tại thời điểm **xác nhận**. Vòng đời DRAFT → CONFIRMED → CANCELLED; đã xác nhận thì không sửa trực tiếp.
- **Quy tắc đóng băng**: khi tender có ≥ 1 hợp đồng CONFIRMED, danh mục items khóa — mọi thay đổi số lượng/đơn giá/model/hạn giao đi qua **phụ lục**.
- **ContractAmendment**: phụ lục, có `effectiveDate`, vòng đời riêng.
- **ContractAmendmentItem**: từng nội dung điều chỉnh, lưu **before** (giá trị hiệu lực tại lúc lập) và **after** (giá trị mới, semantics ghi đè — không phải delta). Giá trị hiệu lực hiện hành = gốc + áp các phụ lục CONFIRMED theo thứ tự (`effectiveDate`, `createdAt`) — xem `contracts/effective.ts`. Dữ liệu gốc không bao giờ bị ghi đè.

### ImportBatch
Lịch sử nhập Excel. Chống trùng ba lớp:
1. `[tenderId, fileHash]` unique — cùng một file không nhập được hai lần.
2. `[tenderId, itemCode]` unique — mã hàng đã tồn tại → lỗi dòng, yêu cầu xử lý bằng phụ lục (không ghi đè).
3. Mã trùng ngay trong file → lỗi cả các dòng liên quan.
Import chạy nguyên khối trong một transaction; chỉ nhập khi 100% dòng hợp lệ.

## Phase 2 — Mua và nhận hàng

### Supplier / SupplierContact
Đối xứng với Customer, permission `supplier.*`.

### PurchasePlan / PurchasePlanItem
Kế hoạch mua = baseline **giá vốn kế hoạch**. Một dòng thầu có thể có nhiều dòng kế hoạch (chia theo NCC dự kiến). Chỉ plan CONFIRMED được tính: plannedCost(item) = Σ plannedQty × plannedUnitPrice.

### PurchaseOrder / PurchaseOrderItem / PurchaseItemAllocation
- PO thuộc organization (không gắn cứng tender) — **PurchaseItemAllocation** nối dòng PO ↔ dòng thầu: một dòng PO chia cho n dòng thầu, một dòng thầu mua từ n PO/NCC. Σ allocation ≤ số lượng dòng PO.
- Chỉ PO **CONFIRMED** đóng góp: orderedQty(item) = Σ allocation.qty; **committedCost**(item) = Σ allocation.qty × đơn giá mua chưa VAT.
- Không hủy được PO còn phiếu nhận CONFIRMED.

### GoodsReceipt / GoodsReceiptItem
- Nhận nhiều lần trên một PO; mỗi dòng nhận target một cặp phân bổ (PO line × tender item); chặn nhận vượt phân bổ (tính trên các phiếu CONFIRMED).
- Confirm → ghi movement `SUPPLIER_RECEIPT` + kích hoạt serial (IN_STOCK). Cancel → movement bị đánh dấu CANCELLED (không xóa), serial chưa dùng bị gỡ; chặn hủy nếu serial đã phát sinh nghiệp vụ hoặc làm net received < đã trả NCC.

### SupplierReturn / SupplierReturnItem
- Trả một phần/toàn bộ; chặn trả vượt net received. Confirm → movement `SUPPLIER_RETURN`, serial → RETURNED_TO_SUPPLIER. Cancel → đảo lại.

### ItemMovement (nguồn chuẩn số lượng)
`SUPPLIER_RECEIPT | SUPPLIER_RETURN | CUSTOMER_DELIVERY | CUSTOMER_RETURN | RECALL | POSITIVE_ADJUSTMENT | NEGATIVE_ADJUSTMENT`, status `CONFIRMED/CANCELLED`. Movement chỉ sinh khi chứng từ nguồn CONFIRMED; hủy chứng từ đánh dấu CANCELLED — **không bao giờ xóa**. Mọi aggregate = SUM movements CONFIRMED (xem `inventory/stock.ts`): netReceived = receipt − return; onHand = netReceived − netDelivered ± adjustments.

### SerialNumber / SerialMovement
Serial bật theo item (`serialTrackingRequired`): nhận phải kèm đúng số serial (nguyên chiếc, không trùng, unique per item); trả NCC chỉ định serial IN_STOCK. SerialMovement ghi lịch sử đổi trạng thái gắn với ItemMovement.

### Trạng thái mua hàng (derived)
`NOT_ORDERED → PARTIALLY_ORDERED → FULLY_ORDERED → PARTIALLY_RECEIVED → FULLY_RECEIVED` — tính từ orderedQty và netReceived so với SL hiệu lực (xem `purchasingStatusOf`). Cảnh báo tự động: đặt mua vượt hợp đồng, **giá vốn cam kết vượt kế hoạch**.

## Phase 3 — Giao và nghiệm thu

### DeliveryPlan / DeliveryOrder / DeliveryItem
- **DeliveryPlan** là mục lịch (đợt giao dự kiến) — không phải chứng từ tài chính, CRUD nhẹ, không xóa được khi có phiếu giao tham chiếu.
- **DeliveryOrder** là chứng từ DRAFT→CONFIRMED→CANCELLED. Confirm: chặn cứng giao vượt **hàng đang giữ** (onHand); ghi movement `CUSTOMER_DELIVERY`; serial IN_STOCK → DELIVERED. Giao vượt SL hợp đồng hiệu lực **được phép** nhưng sinh cảnh báo trên đối soát (spec §13). Cancel: movement CANCELLED, serial về IN_STOCK; chặn khi đã có trả lại/thu hồi phụ thuộc.

### CustomerReturn (RETURN | RECALL)
Một chứng từ hai loại: khách trả lại (`CUSTOMER_RETURN`) hoặc doanh nghiệp thu hồi (`RECALL`). Chặn vượt net delivered. Hàng quay về "đang giữ cho gói" (onHand tăng — đúng công thức stock). Serial DELIVERED → CUSTOMER_RETURNED/RECALLED, cancel đảo lại.

### AcceptanceRecord / AcceptanceItem / AcceptanceAdjustment
- **Nghiệm thu độc lập với giao hàng** — không có movement; là xác nhận pháp lý về số lượng + giá trị.
- AcceptanceItem lưu qty + đơn giá (mặc định = **giá hiệu lực hiện hành** kể cả sau phụ lục; biên bản có thể ghi giá khác) + taxRate.
- AcceptanceAdjustment: điều chỉnh một dòng của biên bản ĐÃ XÁC NHẬN, `quantityDelta` âm/dương; chặn làm accepted âm; giá trị delta tính theo giá bình quân đã nghiệm thu.
- Accepted aggregate = Σ items (records CONFIRMED) + Σ deltas (adjustments CONFIRMED). Hủy biên bản phải hủy adjustments trước.

### Trạng thái derived mới
- Giao hàng: `NOT_DELIVERED → PARTIALLY_DELIVERED → FULLY_DELIVERED` (theo netDelivered vs SL hiệu lực).
- Nghiệm thu: `NOT_ACCEPTED → PARTIALLY_ACCEPTED → FULLY_ACCEPTED` (theo accepted vs SL hiệu lực).
- Cảnh báo mới: "Giao vượt số lượng hợp đồng", "Nghiệm thu vượt số lượng hợp đồng", "Đã giao nhưng chưa nghiệm thu đủ".

## Phase 4 — Hóa đơn và công nợ

### SalesInvoice / SupplierInvoice (+Items)
- Hóa đơn đầu ra thuộc tender+customer, số unique per org (tự sinh `SI-...` nếu trống); dòng gắn tenderItem lấy **giá hiệu lực** làm mặc định. Hóa đơn NCC: số do NCC phát hành (bắt buộc nhập, unique per supplier); dòng gắn tenderItem = nguồn **giá vốn thực tế** (Phase 5).
- Totals snapshot khi confirm = Σ dòng đã làm tròn. Không hủy được hóa đơn còn phân bổ thanh toán/tạm ứng CONFIRMED.

### Receipt / SupplierPayment (+Allocations) — nhiều-nhiều
- 1 phiếu thu/chi phân bổ vào n hóa đơn; 1 hóa đơn nhận từ n phiếu. Σ phân bổ ≤ số tiền phiếu (guard khi set), mỗi phân bổ ≤ outstanding hiện tại (guard khi confirm).
- **Paid/outstanding luôn derived**: outstanding = totalIncludingTax − Σ allocations của phiếu CONFIRMED (+ advance allocations của tạm ứng CONFIRMED). Hủy phiếu → outstanding tự hồi phục.
- Phần thu chưa phân bổ được phép (thu gộp/thu thừa) và hiển thị riêng.

### Advance (+AdvanceAllocation)
- Tạm ứng 2 chiều (khách ứng cho DN / DN ứng cho NCC), **không bắt buộc gắn hóa đơn**. Sau khi CONFIRMED có thể áp dần vào các hóa đơn cùng đối tác (≤ phần chưa áp, ≤ outstanding); gỡ áp được (audit). Không hủy được khi còn phân bổ.

### Retention
- Khoản giữ lại (vd 5% chờ bảo hành) gắn invoice hoặc mức gói. Trạng thái HELD/RELEASED/CANCELLED. **HELD không bao giờ tính vào nợ quá hạn thường**: aging tách phần outstanding = giữ lại → NOT_DUE; giải tỏa → phần còn lại quay về aging thường.

### Guarantee
- Bảo lãnh ngân hàng (dự thầu/thực hiện HĐ/hoàn tạm ứng/bảo hành) với expiryDate — nguồn cảnh báo "bảo lãnh sắp hết hạn" (Phase 6).

### Tuổi nợ (derived — payments/aging.ts)
- Trạng thái nợ per hóa đơn: `PAID | NOT_DUE | DUE_SOON (≤7 ngày) | DUE (đúng hạn) | OVERDUE` — tính theo ngày múi giờ Asia/Ho_Chi_Minh (`businessToday`).
- Buckets: trong hạn / 1–30 / 31–60 / 61–90 / >90 ngày, trên phần outstanding trừ giữ lại.
- Đối soát per item: `invoicedExcludingTax` (Σ dòng hóa đơn CONFIRMED) + `collectedIncludingTax` (phân rã pro-rata khoản thu theo tỷ trọng giá trị dòng) + trạng thái NOT/PARTIALLY/FULLY_INVOICED.

## Các phase tiếp theo (đã thiết kế chỗ cắm)
- Phase 5: CostCategory, DirectCost, CostAllocation; domain service tài chính (planned/committed/accepted profit, net cash flow — actual cost từ SupplierInvoiceItem đã sẵn).
- Phase 6: Document/DocumentLink (signed URL), notifications (nguồn cảnh báo đã có: deadline items, aging, guarantees, PO chưa nhận đủ).
