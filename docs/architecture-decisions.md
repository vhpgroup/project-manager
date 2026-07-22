# Architecture Decisions

Ghi lại các quyết định kiến trúc quan trọng (ADR rút gọn). Mỗi quyết định gồm: bối cảnh → quyết định → hệ quả.

## ADR-001: Modular monolith trên Next.js App Router

- **Bối cảnh**: MVP nội bộ 2–10 user, một team nhỏ, cần tốc độ phát triển và khả năng mở rộng SaaS sau này.
- **Quyết định**: Một ứng dụng Next.js App Router (TypeScript strict) chứa toàn bộ backend (server actions + route handlers) và frontend; mã nguồn tách theo module nghiệp vụ trong `src/modules/<domain>` với ranh giới rõ: `domain` (types/logic thuần), `validation` (Zod), `service` (use case + authorization), `data` (Prisma queries), `actions`/`api` (adapter), `ui` (components), `tests`.
- **Hệ quả**: Không có network boundary nội bộ → transaction dễ; kỷ luật ranh giới module nằm ở convention + review. Logic tính tiền/phân quyền/trạng thái **không** nằm trong React component.

## ADR-002: PostgreSQL + Prisma ORM

- **Bối cảnh**: Cần quan hệ phức tạp, FK, unique constraint, transaction, NUMERIC decimal.
- **Quyết định**: PostgreSQL 15+ với Prisma ORM v6 (stable). Mọi trường tiền `NUMERIC(18,2)`, số lượng `NUMERIC(18,3)`, thuế suất `NUMERIC(5,2)`; application layer dùng `Prisma.Decimal`, cấm `number` cho tính toán tài chính (quy ước + helper `src/lib/decimal.ts` + unit test).
- **Hệ quả**: Prisma migrate quản lý schema; các aggregate phức tạp dùng raw SQL có kiểm soát khi cần. Client Prisma generate vào `src/generated/prisma` (không commit).

## ADR-003: Auth tự chủ — scrypt + session table

- **Bối cảnh**: Data model bắt buộc có bảng `Session`; cần audit phiên, thu hồi phiên server-side; tránh dependency auth nặng/beta và native build.
- **Quyết định**: Đăng nhập email/mật khẩu. Hash mật khẩu bằng `scrypt` của `node:crypto` (format tự mô tả `scrypt$N$r$p$salt$hash`). Session token 32-byte random gửi qua cookie `httpOnly; SameSite=Lax; Secure(prod)`; DB lưu SHA-256 của token, TTL 7 ngày gia hạn trượt, có `revokedAt`.
- **Hệ quả**: Không phụ thuộc NextAuth/Lucia; luồng auth ngắn, test được toàn bộ. MFA/SSO là extension point sau MVP.

## ADR-004: RBAC dữ liệu hóa, kiểm tra tại service layer

- **Bối cảnh**: 7 vai trò mặc định; yêu cầu cứng: người không có quyền tài chính không được **nhận** dữ liệu nhạy cảm từ server; export áp dụng cùng policy.
- **Quyết định**: Bảng `Role`, `Permission`, `RolePermission`, `UserRole`; catalog permission dạng code (`tender.read`, `finance.read`…) định nghĩa một nơi (`src/modules/permissions/catalog.ts`) và seed vào DB. Mọi service nhận `AuthContext` (userId, organizationId, permissions) do guard tạo từ session; service kiểm tra permission và **chọn cột trả về** theo quyền (field-level: bộ serializer bỏ trường tài chính khi thiếu `finance.read`). Middleware chỉ redirect UI, không phải chốt chặn an ninh.
- **Hệ quả**: Một đường kiểm tra duy nhất cho UI + export + API; integration test truy cập trái phép bắt buộc cho mỗi module.

## ADR-005: Giao dịch nguồn là chuẩn; số tổng là derived

- **Bối cảnh**: Yêu cầu nghiệp vụ 5.2 — không cho update trực tiếp các trường tổng.
- **Quyết định**: Không lưu cột tổng có thể sửa tay. Các số đối soát tính bằng aggregate query trên giao dịch `CONFIRMED` (`ItemMovement`, `PurchaseItemAllocation`, `AcceptanceItem`, `ReceiptAllocation`…). Khi cần tăng tốc dashboard sẽ thêm read model (materialized view hoặc bảng cache) kèm job rebuild — không bao giờ là nguồn chuẩn.
- **Hệ quả**: Đúng trước, nhanh sau; mọi con số trên UI drill-down được về danh sách giao dịch tạo nên nó.

## ADR-006: Vòng đời chứng từ DRAFT → CONFIRMED → CANCELLED

- **Bối cảnh**: Yêu cầu 5.4 — không sửa đè chứng từ đã xác nhận, không hard delete.
- **Quyết định**: Mọi chứng từ nghiệp vụ có `status` (DRAFT/CONFIRMED/CANCELLED), `confirmedAt/By`, `cancelledAt/By/Reason`. Sửa chỉ cho phép ở DRAFT; CONFIRMED muốn sửa phải CANCEL (đảo giao dịch phát sinh) hoặc tạo chứng từ điều chỉnh. Xóa vật lý chỉ cho DRAFT. Mọi chuyển trạng thái ghi audit log trong cùng transaction.
- **Hệ quả**: Service mỗi chứng từ có 3 use case chuẩn: `confirm`, `cancel`, `adjust`; số liệu chỉ tính từ CONFIRMED.

## ADR-007: Tiền và VAT

- **Quyết định**: Mỗi thực thể tiền lưu rõ `...ExcludingTax`, `taxRate`, `taxAmount`, `...IncludingTax`, `currencyCode` (mặc định VND). Doanh thu quản trị = chưa VAT đầu ra; giá vốn = chưa VAT đầu vào được khấu trừ; VAT không khấu trừ được ghi thành chi phí. Làm tròn half-up về 2 số thập phân ở mỗi dòng, tổng chứng từ = tổng các dòng đã làm tròn (tránh lệch 1 đồng); mọi công thức nằm trong domain service tài chính duy nhất (Phase 5) với unit test làm tròn.
- **Hệ quả**: Không có phép tính tiền rải rác trong component; các trường hợp lệch làm tròn có test riêng.

## ADR-008: Testing stack

- **Quyết định**: Vitest cho unit (logic thuần) và integration (Postgres thật, database `tender_test`, migrate trước khi chạy, truncate giữa các test, single-thread); Playwright cho E2E ở Phase 6. Fixtures qua factory functions trong `tests/helpers`, không phụ thuộc thứ tự test.
- **Hệ quả**: Integration test là chốt chặn cho authorization và org-scoping; CI chạy `lint → typecheck → test:unit → test:integration → build`.

## ADR-009: Docker + Coolify

- **Quyết định**: `Dockerfile` multi-stage (deps → build → runner) dùng Next.js `output: "standalone"`, chạy user non-root, image `node:22-alpine`. `docker-compose.dev.yml` cung cấp Postgres cho dev. Production trên Coolify: 1 service app (Dockerfile) + 1 service PostgreSQL do Coolify quản lý; migration chạy bằng lệnh `prisma migrate deploy` khi release.
- **Hệ quả**: Không phụ thuộc Vercel; deploy guide viết ở `docs/deployment-coolify.md`.

## ADR-010: Thư viện — nguyên tắc chọn

- Chỉ dùng bản stable có tài liệu chính thức: `next@15`, `react@19`, `prisma@6`, `zod@3`, `tailwindcss@4`, `vitest@3`, `exceljs` (Phase 1), `playwright` (Phase 6).
- Không thêm dependency khi node:crypto/stdlib giải quyết được (vd: scrypt thay bcrypt/argon2; `Intl` cho format tiền/ngày thay thư viện date nặng).
- Mọi dependency mới phải ghi bổ sung vào file này kèm lý do.
