#!/usr/bin/env bash
# Vrevium HRIS database backup.
#
# Produces a compressed custom-format dump and verifies it can be listed.
# Retention and encryption are operator responsibilities; see
# docs/OPERATIONS.md.
#
# Required environment:
#   PGPASSWORD (or a .pgpass entry)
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

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
FILE="$BACKUP_DIR/backup-$STAMP.dump"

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

echo "Backup complete: $FILE"
