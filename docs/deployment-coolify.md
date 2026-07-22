# Deployment Guide — Coolify trên VPS Ubuntu

## Kiến trúc triển khai

```
VPS Ubuntu (Coolify)
├── App: tender-management (build từ Dockerfile, Next.js standalone, non-root)
│   └── Volume: /app/storage  (chứng từ đính kèm — bắt buộc mount)
└── PostgreSQL 16 (service do Coolify quản lý hoặc container riêng)
```

## Bước 1 — Chuẩn bị

1. Cài Coolify trên VPS Ubuntu (theo docs chính thức của Coolify).
2. Push repository lên Git (GitHub/GitLab/Gitea) mà Coolify truy cập được.

## Bước 2 — Tạo PostgreSQL

Trong Coolify: **New Resource → Database → PostgreSQL 16**.
- Ghi lại connection string dạng `postgresql://user:pass@host:5432/tender`.
- Bật backup định kỳ của Coolify cho database này (khuyến nghị) — song song với script `scripts/backup.sh`.

## Bước 3 — Tạo Application

**New Resource → Application → từ Git repository**, chọn **Build Pack: Dockerfile** (repo đã có `Dockerfile` chuẩn multi-stage).

### Biến môi trường (Environment Variables)

| Biến | Giá trị |
|---|---|
| `DATABASE_URL` | connection string PostgreSQL ở bước 2 |
| `AUTH_SECRET` | chuỗi ngẫu nhiên ≥32 ký tự — `openssl rand -base64 32` |
| `RUN_MIGRATIONS` | `1` (entrypoint tự chạy `prisma migrate deploy` khi khởi động) |
| `APP_BASE_URL` | `https://ten-mien-cua-ban` |
| `SESSION_TTL_HOURS` | `168` |
| `BUSINESS_TIMEZONE` | `Asia/Ho_Chi_Minh` |
| `DEFAULT_CURRENCY` | `VND` |
| `NODE_ENV` | `production` |

### Volume (bắt buộc cho chứng từ)

Thêm **Persistent Storage**: mount `/app/storage` → volume (vd `tender-documents`).
File chứng từ nằm trên volume này; backup volume cùng với database.
(Extension point: khi chuyển sang S3-compatible, cấu hình `S3_*` env và triển khai adapter trong `src/modules/documents/storage.ts` — interface đã tách sẵn.)

### Port & Health check

- Port: `3000`.
- Health check path: `/login` (HTTP 200 khi app sẵn sàng).

## Bước 4 — Deploy lần đầu

1. Bấm **Deploy**. Theo dõi log: entrypoint in `[entrypoint] Running prisma migrate deploy...` rồi `✓ Ready`.
2. Seed vai trò + tài khoản ban đầu (một lần duy nhất) — mở terminal của container app trong Coolify:
   ```bash
   cd /migrate && node_modules/.bin/prisma db seed --schema prisma/schema.prisma
   ```
   Hoặc chạy từ máy dev trỏ `DATABASE_URL` production: `pnpm db:seed`.
3. Đăng nhập `admin@demo.local / Demo@2026` → **đổi mật khẩu và tạo tài khoản thật ngay**, khóa các tài khoản demo không dùng.

## Bước 5 — HTTPS & domain

Gán domain trong Coolify (tự cấp Let's Encrypt). `AUTH_SECRET` + HTTPS là bắt buộc để cookie phiên an toàn (cookie `Secure` bật sẵn khi NODE_ENV=production).

## Nâng cấp phiên bản

Push code → Coolify auto-deploy (hoặc bấm Deploy). Migration chạy tự động nhờ `RUN_MIGRATIONS=1`. **Luôn backup trước khi nâng cấp** (`scripts/backup.sh` hoặc backup của Coolify).

## Khắc phục sự cố

| Triệu chứng | Kiểm tra |
|---|---|
| App restart liên tục | Log entrypoint: `DATABASE_URL` sai hoặc DB chưa sẵn sàng |
| Đăng nhập xong bị văng | `AUTH_SECRET` đổi giữa các lần deploy (session cũ mất — bình thường) hoặc thiếu HTTPS |
| Upload chứng từ mất sau redeploy | Chưa mount volume `/app/storage` |
| Migration lỗi | Chạy tay trong container: `cd /migrate && node_modules/.bin/prisma migrate deploy` |
