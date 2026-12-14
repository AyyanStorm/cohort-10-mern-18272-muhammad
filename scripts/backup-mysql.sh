#!/usr/bin/env bash
# Dump one MySQL database to a gzipped SQL file and prune dumps past retention.
#
# Credentials come from the environment only — nothing is hardcoded:
#   DB_HOST (default: db)        DB_PORT (default: 3306)
#   DB_NAME (default: notes_app) DB_USER (default: notes_user)
#   DB_PASSWORD (required)
#   BACKUP_DIR (default: ./backups)
#   BACKUP_RETENTION_DAYS (default: 14)
#
# The password is handed to mysqldump through MYSQL_PWD, never on the command
# line, so it does not appear in `ps` or in the container's process list.
set -euo pipefail

DB_HOST="${DB_HOST:-db}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-notes_app}"
DB_USER="${DB_USER:-notes_user}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

: "${DB_PASSWORD:?DB_PASSWORD must be set in the environment}"

if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || [ "$RETENTION_DAYS" -lt 1 ]; then
  echo "backup: BACKUP_RETENTION_DAYS must be a positive integer, got '$RETENTION_DAYS'" >&2
  exit 1
fi

# Dumps contain every note and user row; keep them owner-readable only.
umask 077
mkdir -p "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
TARGET="$BACKUP_DIR/mysql-$STAMP.sql.gz"
PARTIAL="$TARGET.part"

cleanup() {
  rm -f "$PARTIAL"
}
trap cleanup EXIT

# --single-transaction : consistent InnoDB snapshot without locking writers
# --routines --triggers: so the dump restores into a clean server
# --no-tablespaces    : mysqldump 8.x needs PROCESS for tablespaces unless this
#                       is set, and the application user deliberately lacks it
if ! MYSQL_PWD="$DB_PASSWORD" mysqldump \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --user="$DB_USER" \
  --single-transaction \
  --routines \
  --triggers \
  --no-tablespaces \
  --default-character-set=utf8mb4 \
  "$DB_NAME" | gzip -9 > "$PARTIAL"; then
  echo "backup: mysqldump failed for database '$DB_NAME' on $DB_HOST; nothing kept" >&2
  exit 1
fi

# A truncated archive is worse than no archive: verify it before publishing it.
if [ ! -s "$PARTIAL" ] || ! gzip -t "$PARTIAL" 2>/dev/null; then
  echo "backup: archive is empty or corrupt; nothing kept" >&2
  exit 1
fi

mv -- "$PARTIAL" "$TARGET"
echo "backup: wrote $TARGET ($(du -h -- "$TARGET" | cut -f1))"

# Prune dumps older than the retention window. Using -mmin keeps the boundary
# exact at N × 24 hours instead of find's whole-day rounding.
PRUNED=0
while IFS= read -r -d '' old; do
  rm -f -- "$old"
  echo "backup: pruned $old"
  PRUNED=$((PRUNED + 1))
done < <(
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'mysql-*.sql.gz' \
    -mmin +"$((RETENTION_DAYS * 1440))" -print0
)
echo "backup: retained up to ${RETENTION_DAYS} day(s), pruned ${PRUNED} file(s)"
