# Backup & Restore

## Thành phần cần backup

1. **PostgreSQL** — toàn bộ dữ liệu nghiệp vụ (script bên dưới).
2. **Thư mục `storage/`** (volume `/app/storage` trên production) — file chứng từ đính kèm. Backup bằng rsync/tar/volume snapshot cùng lịch với database.

## Backup database

```bash
./scripts/backup.sh              # ghi backups/tender_YYYYmmdd_HHMMSS.dump
./scripts/backup.sh /mnt/backup  # đổi thư mục đích
```
- Định dạng `pg_dump --format=custom` (nén, khôi phục chọn lọc được).
- Tự giữ 14 bản gần nhất, xóa bản cũ hơn.
- `DATABASE_URL` đọc từ env hoặc `.env`.

Đặt lịch (cron trên VPS hoặc Scheduled Task của Coolify):
```
0 2 * * * cd /path/to/app && ./scripts/backup.sh /mnt/backup >> /var/log/tender-backup.log 2>&1
```

## Restore database

```bash
# CẢNH BÁO: --clean xóa object hiện có trong DB đích trước khi khôi phục
DATABASE_URL=postgresql://user:pass@host:5432/tender ./scripts/restore.sh backups/tender_20260722_122826.dump
```

Khôi phục thử vào DB tạm để kiểm tra bản backup (nên làm định kỳ):
```bash
createdb tender_restore_check
DATABASE_URL=postgresql://user:pass@host:5432/tender_restore_check ./scripts/restore.sh backups/tender_XXXX.dump
psql tender_restore_check -c "SELECT count(*) FROM tenders;"
dropdb tender_restore_check
```

## Đã kiểm chứng

Quy trình backup → restore vào database mới → đối chiếu số bản ghi đã được chạy thật trong môi trường phát triển (xem `docs/progress.md` Phase 6). Sau restore, app chỉ cần trỏ `DATABASE_URL` vào DB đã khôi phục — không cần bước nào khác (migrations nằm trong dump).
