# Tender Management System

Web app nội bộ quản lý toàn bộ vòng đời **gói thầu đã trúng**: hợp đồng, mua đầu vào, nhận hàng, giao hàng, nghiệm thu, hóa đơn, công nợ, thu chi, chi phí trực tiếp, dòng tiền và lợi nhuận theo từng gói.

> Không phải phần mềm kế toán đầy đủ; không thay thế MISA/ERP.

## Stack

- **Next.js App Router** (TypeScript strict) — modular monolith
- **PostgreSQL + Prisma** — mọi giá trị tiền/số lượng dùng `NUMERIC`/`Prisma.Decimal`
- **Zod** — validation; **Vitest** — unit + integration tests; **Tailwind CSS** — UI
- **Docker** — production deploy qua Coolify trên VPS Ubuntu

## Cấu trúc

```
src/
  app/              # Routes (App Router) — chỉ là adapter, không chứa business logic
  lib/              # db, env, errors, decimal helpers
  modules/          # Business modules: auth, permissions, organizations, users,
                    # audit, ... (mỗi module: service / validation / data / ui / tests)
prisma/             # schema.prisma, migrations, seed.ts
tests/              # unit/ + integration/ + helpers/
docs/               # kiến trúc, giả định, phân quyền, tiến độ...
```

## Chạy dev

```bash
# 1. PostgreSQL (Docker hoặc cài trực tiếp)
docker compose -f docker-compose.dev.yml up -d

# 2. Cấu hình môi trường
cp .env.example .env   # sửa DATABASE_URL, AUTH_SECRET

# 3. Cài đặt & khởi tạo DB
pnpm install
pnpm db:migrate        # apply migrations (dev)
pnpm db:seed           # roles, permissions, tài khoản demo

# 4. Chạy
pnpm dev               # http://localhost:3000
```

## Tài khoản demo (sau khi seed)

Mật khẩu chung: `Demo@2026` — **đổi ngay khi triển khai thật**.

| Email | Vai trò |
|---|---|
| admin@demo.local | ADMIN — toàn quyền |
| director@demo.local | DIRECTOR — xem tất cả + xác nhận |
| pm@demo.local | PROJECT_MANAGER |
| purchasing@demo.local | PURCHASING |
| warehouse@demo.local | WAREHOUSE_DELIVERY |
| accountant@demo.local | ACCOUNTANT |
| viewer@demo.local | VIEWER |

## Kiểm thử & chất lượng

```bash
pnpm lint              # ESLint
pnpm typecheck         # tsc --noEmit (strict)
pnpm test:unit         # Vitest — logic thuần (không cần DB)
pnpm test:integration  # Vitest — PostgreSQL thật (TEST_DATABASE_URL)
pnpm build             # production build (standalone)
pnpm test:e2e          # trình duyệt thật trên bản build production (:3400)
```

Integration/E2E dùng database riêng (`tender_test`), tự apply migration trước khi chạy. Xem `docs/testing-guide.md`.

## Dữ liệu demo đầy đủ vòng đời

```bash
pnpm db:seed                          # roles + 7 tài khoản demo
pnpm exec tsx scripts/seed-demo.ts    # 2 gói thầu mẫu đi hết Phase 1-5
```

## Production (Docker / Coolify)

- `Dockerfile` multi-stage → Next.js standalone, non-root; `RUN_MIGRATIONS=1` tự chạy `prisma migrate deploy` khi boot.
- Coolify: xem **`docs/deployment-coolify.md`** (env, volume chứng từ, health check, sự cố thường gặp).
- Tự vận hành compose: `docker-compose.production.yml`.
- Backup/restore: `scripts/backup.sh`, `scripts/restore.sh` — xem `docs/backup-restore.md`.

## Tài liệu

| File | Nội dung |
|---|---|
| `docs/implementation-plan.md` | Kế hoạch theo phase |
| `docs/assumptions.md` | Giả định đang áp dụng |
| `docs/architecture-decisions.md` | Quyết định kiến trúc (ADR) |
| `docs/domain-model.md` | Mô hình nghiệp vụ từng phase |
| `docs/database-schema.md` | Bản đồ schema + bất biến |
| `docs/permissions.md` | Ma trận phân quyền |
| `docs/financial-calculations.md` | Công thức tài chính + quy tắc VAT/làm tròn |
| `docs/testing-guide.md` | 3 tầng test + bản đồ kịch bản bắt buộc |
| `docs/deployment-coolify.md` | Hướng dẫn triển khai Coolify |
| `docs/backup-restore.md` | Sao lưu / khôi phục |
| `docs/user-guide.md` | Hướng dẫn sử dụng cho người dùng cuối |
| `docs/progress.md` | Nhật ký tiến độ + checklist hoàn thành MVP |

## Nguyên tắc nghiệp vụ cốt lõi

1. Số tổng tính từ **giao dịch nguồn** đã CONFIRMED — không sửa tay.
2. Chứng từ `DRAFT → CONFIRMED → CANCELLED`; đã CONFIRMED thì chỉ hủy/đảo/điều chỉnh.
3. Không floating point cho tiền; VAT tách riêng khỏi doanh thu/giá vốn quản trị.
4. Mọi dữ liệu nghiệp vụ có `organizationId`; phân quyền kiểm tra ở server.
5. Thay đổi quan trọng ghi **audit log** trong cùng transaction.
