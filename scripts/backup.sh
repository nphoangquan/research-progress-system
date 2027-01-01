#!/bin/bash
# Backups of the database and the uploaded files. Runs in the "backup" service of
# docker-compose.prod.yml; README.md, "Sao lưu", has the commands.
#
#   (nothing)        one backup every day, for as long as the service runs
#   now              one more backup, right away
#   restore <name>   put a backup back; the database it replaces is kept under another name
set -euo pipefail
umask 077 # The copies hold everyone's data

export PGHOST=db PGUSER=$POSTGRES_USER PGPASSWORD=$POSTGRES_PASSWORD PGOPTIONS="-c client_min_messages=warning"
DB=$POSTGRES_DB
KEEP_DAYS=${BACKUP_KEEP_DAYS:-7}
cd /backups

# shortcut: every backup holds all uploads again; switch to an incremental tool when they outgrow the disk
backup() {
  local part name
  part=$(mktemp -d .partial.XXXXXX) || return 1
  name=$(date +%F_%H%M%S)
  # The database first: a file uploaded in between is then only extra, never missing.
  # tar answers 1 when a file changed or went away while it was reading, which is fine here.
  if pg_dump -Fc -d "$DB" -f "$part/database.dump" &&
    pg_restore --list "$part/database.dump" >/dev/null &&
    { tar -cf "$part/uploads.tar" -C /uploads . || [ $? = 1 ]; } &&
    mv "$part" "$name"; then
    echo "Đã sao lưu: $name ($(du -sh "$name" | cut -f1))"
  else
    rm -rf "$part"
    echo "LỖI: sao lưu không thành công" >&2
    return 1
  fi
  # Only after a good backup, and by day, so several in one day never push out the older days
  local day
  for day in $(ls -d 20??-??-??_* | cut -c1-10 | sort -u | head -n "-$KEEP_DAYS"); do
    rm -rf "$day"_*
  done
}

restore() {
  local name=${1:-} new="${DB}_restoring" old
  old="${DB}_before_$(date +%Y%m%d%H%M%S)"
  if [ -z "$name" ] || [ ! -f "$name/database.dump" ] || [ ! -f "$name/uploads.tar" ]; then
    echo "Chọn một trong các bản sao lưu:" >&2
    ls -d 20??-??-??_* >&2 || true
    return 1
  fi
  if [ "$(psql -d postgres -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname = '$DB'")" != 0 ]; then
    echo "Database đang được dùng. Dừng backend trước rồi chạy lại." >&2
    return 1
  fi
  # Beside the live database: if the copy turns out broken, nothing has changed
  dropdb --if-exists "$new"
  createdb "$new"
  pg_restore --exit-on-error --no-owner -d "$new" "$name/database.dump"
  tar -xf "$name/uploads.tar" -C /uploads
  psql -q -v ON_ERROR_STOP=1 -1 -d postgres \
    -c "ALTER DATABASE \"$DB\" RENAME TO \"$old\"" \
    -c "ALTER DATABASE \"$new\" RENAME TO \"$DB\""
  echo "Đã khôi phục $name. Database trước đó còn giữ với tên $old."
}

case ${1:-daily} in
  daily)
    rm -rf .partial.* # Left by a backup that was cut off
    while true; do
      compgen -G "$(date +%F)_*" >/dev/null || backup || true
      sleep 600
    done
    ;;
  now) backup ;;
  restore) restore "${2:-}" ;;
  *)
    echo "Dùng: now | restore <tên bản sao lưu>" >&2
    exit 1
    ;;
esac
