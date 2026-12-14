#!/usr/bin/env bash
# Daily scheduler for the `backup` compose service.
#
# mysql:8.4 does not ship cron, so instead of installing a package at runtime
# this loop sleeps until the next BACKUP_HOUR_UTC (default 02:00 UTC) and runs
# scripts/backup-mysql.sh. A failed run is logged and retried the next day; it
# never takes the container down.
#
# BACKUP_RUN_ON_START=true runs one backup immediately before waiting for the
# first scheduled slot (handy for testing the image and for restarts).
set -euo pipefail

HOUR="${BACKUP_HOUR_UTC:-2}"
RUN_ON_START="${BACKUP_RUN_ON_START:-false}"
SCRIPT="${BACKUP_SCRIPT:-/usr/local/bin/backup-mysql.sh}"

if ! [[ "$HOUR" =~ ^([0-9]|1[0-9]|2[0-3])$ ]]; then
  echo "backup: BACKUP_HOUR_UTC must be an hour 0-23, got '$HOUR'" >&2
  exit 1
fi

if [ ! -x "$SCRIPT" ]; then
  echo "backup: backup script not found or not executable: $SCRIPT" >&2
  exit 1
fi

if [ "$RUN_ON_START" = "true" ]; then
  echo "backup: running once on start"
  "$SCRIPT" || echo "backup: initial run failed; next attempt at the scheduled hour" >&2
fi

while true; do
  now="$(date -u +%s)"
  next="$(date -u -d "today ${HOUR}:00:00" +%s)"
  if [ "$next" -le "$now" ]; then
    next="$(date -u -d "tomorrow ${HOUR}:00:00" +%s)"
  fi
  wait_for=$((next - now))
  echo "backup: next run $(date -u -d "@$next" '+%Y-%m-%d %H:%M:%S UTC') (in ${wait_for}s)"
  sleep "$wait_for"
  "$SCRIPT" || echo "backup: scheduled run failed at $(date -u '+%Y-%m-%d %H:%M:%S UTC')" >&2
done
