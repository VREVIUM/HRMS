#!/usr/bin/env bash
# Vrevium HRIS database restore into a fresh database.
#
# Usage: database/restore.sh /path/to/backup.dump [target_database]
#
# Required environment:
#   PGPASSWORD
# Optional environment (defaults shown):
#   PGHOST=localhost PGPORT=5432 PGUSER=vrevium_app
#   PGDATABASE=vrevium_hris_restore
set -euo pipefail

DUMP_FILE="${1:-}"
TARGET_DB="${2:-${PGDATABASE:-vrevium_hris_restore}}"

if [[ -z "$DUMP_FILE" || ! -f "$DUMP_FILE" ]]; then
  echo "Usage: $0 /path/to/backup.dump [target_database]" >&2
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

echo "Restore complete: $TARGET_DB"
