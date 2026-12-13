#!/bin/sh
# Nightly compressed dump of the whole database, kept for BACKUP_KEEP_DAYS days.
# Copy /backups off the server too (see deploy/README.md): a backup on the same disk is not a backup.
set -eu
STAMP=$(date +%Y-%m-%d_%H%M)
FILE="/backups/clutch_${STAMP}.dump"
PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h db -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$FILE.partial"
mv "$FILE.partial" "$FILE"
echo "backup: wrote $FILE ($(du -h "$FILE" | cut -f1))"
find /backups -name 'clutch_*.dump' -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
if [ -n "${BACKUP_UPLOAD_CMD:-}" ]; then
  # e.g. BACKUP_UPLOAD_CMD='rclone copy /backups remote:clutch-backups' (rclone must be added to the image)
  sh -c "$BACKUP_UPLOAD_CMD" && echo "backup: uploaded"
fi
