#!/usr/bin/env bash
# Vrevium HRIS database and stored-file backup.
#
# Produces a compressed custom-format dump, verifies it can be listed, and
# archives APP_STORAGE_ROOT so employee document files are recoverable too.
# Retention and encryption are operator responsibilities; see
# docs/OPERATIONS.md.
#
# Required environment:
#   PGPASSWORD (or a .pgpass entry)
#   APP_STORAGE_ROOT (persistent file storage root; must exist)
# Optional environment (defaults shown):
#   PGHOST=localhost PGPORT=5432 PGDATABASE=vrevium_hris PGUSER=vrevium_app
#   BACKUP_DIR=./backups
set -euo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGDATABASE:=vrevium_hris}"
: "${PGUSER:=vrevium_app}"
: "${BACKUP_DIR:=./backups}"

if [[ -z "${PGPASSWORD:-}" ]]; then
  echo "PGPASSWORD must be set (or configure ~/.pgpass)." >&2
  exit 1
fi
if [[ -z "${APP_STORAGE_ROOT:-}" || ! -d "${APP_STORAGE_ROOT}" ]]; then
  echo "APP_STORAGE_ROOT must be set to the existing stored-file root." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
FILE="$BACKUP_DIR/backup-$STAMP.dump"
STORAGE_FILE="$BACKUP_DIR/storage-$STAMP.tar.gz"

echo "Backing up $PGDATABASE to $FILE"
pg_dump \
  --host="$PGHOST" \
  --port="$PGPORT" \
  --username="$PGUSER" \
  --dbname="$PGDATABASE" \
  --format=custom \
  --compress=9 \
  --file="$FILE"

echo "Verifying backup readability"
pg_restore --list "$FILE" > /dev/null

echo "Archiving stored files from $APP_STORAGE_ROOT to $STORAGE_FILE"
tar -C "$APP_STORAGE_ROOT" -czf "$STORAGE_FILE" .
tar -tzf "$STORAGE_FILE" > /dev/null

echo "Backup complete: $FILE"
echo "Stored-file archive: $STORAGE_FILE"
