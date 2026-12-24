#!/usr/bin/env bash
# Vrevium HRIS database and stored-file restore into a fresh database and
# empty storage directory.
#
# Usage: database/restore.sh /path/to/backup.dump [target_database] [storage_archive]
#
# Required environment:
#   PGPASSWORD
# Optional environment (defaults shown):
#   PGHOST=localhost PGPORT=5432 PGUSER=vrevium_app
#   PGDATABASE=vrevium_hris_restore
#   RESTORE_STORAGE_DIR=./restored-storage
set -euo pipefail

DUMP_FILE="${1:-}"
TARGET_DB="${2:-${PGDATABASE:-vrevium_hris_restore}}"
STORAGE_ARCHIVE="${3:-}"
: "${RESTORE_STORAGE_DIR:=./restored-storage}"

if [[ -z "$DUMP_FILE" || ! -f "$DUMP_FILE" ]]; then
  echo "Usage: $0 /path/to/backup.dump [target_database] [storage_archive]" >&2
  exit 1
fi
if [[ -z "${PGPASSWORD:-}" ]]; then
  echo "PGPASSWORD must be set (or configure ~/.pgpass)." >&2
  exit 1
fi
: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=vrevium_app}"

echo "Verifying backup readability"
pg_restore --list "$DUMP_FILE" > /dev/null

echo "Creating fresh database $TARGET_DB"
psql --host="$PGHOST" --port="$PGPORT" --username="$PGUSER" \
  --dbname=postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"$TARGET_DB\";" \
  -c "CREATE DATABASE \"$TARGET_DB\";"

echo "Restoring into $TARGET_DB"
pg_restore \
  --host="$PGHOST" \
  --port="$PGPORT" \
  --username="$PGUSER" \
  --dbname="$TARGET_DB" \
  --no-owner \
  --exit-on-error \
  "$DUMP_FILE"

echo "Running smoke query"
psql --host="$PGHOST" --port="$PGPORT" --username="$PGUSER" \
  --dbname="$TARGET_DB" -v ON_ERROR_STOP=1 \
  -c "SELECT COUNT(*) AS tenant_users FROM vrmhr_tenant.tenant_users;"

if [[ -n "$STORAGE_ARCHIVE" ]]; then
  if [[ ! -f "$STORAGE_ARCHIVE" ]]; then
    echo "Storage archive not found: $STORAGE_ARCHIVE" >&2
    exit 1
  fi
  if [[ -z "$RESTORE_STORAGE_DIR" || "$RESTORE_STORAGE_DIR" == "/" ]]; then
    echo "RESTORE_STORAGE_DIR must be a safe directory" >&2
    exit 1
  fi
  if [[ -d "$RESTORE_STORAGE_DIR" ]] && [[ -n "$(ls -A "$RESTORE_STORAGE_DIR")" ]]; then
    echo "RESTORE_STORAGE_DIR must be empty: $RESTORE_STORAGE_DIR" >&2
    exit 1
  fi
  echo "Verifying stored-file archive readability"
  tar -tzf "$STORAGE_ARCHIVE" > /dev/null
  echo "Restoring stored files into $RESTORE_STORAGE_DIR"
  mkdir -p "$RESTORE_STORAGE_DIR"
  tar -xzf "$STORAGE_ARCHIVE" -C "$RESTORE_STORAGE_DIR"
  echo "Stored files restored to: $RESTORE_STORAGE_DIR"
else
  echo "No storage archive supplied; stored files were not restored." >&2
fi

echo "Restore complete: $TARGET_DB"
