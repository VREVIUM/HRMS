#!/usr/bin/env bash
# API-005: OpenAPI contract gate.
#
# Regenerates docs/audit/openapi.json from the running application's
# /v3/api-docs endpoint and fails when the contract changed without a matching
# docs/API_DESIGN.md update. Requires Docker for the Testcontainers database.
#
# Usage:
#   scripts/check-openapi-contract.sh
#   OPENAPI_BASE_REF=origin/main scripts/check-openapi-contract.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SNAPSHOT="docs/audit/openapi.json"
API_DESIGN="docs/API_DESIGN.md"

BASE_REF="${OPENAPI_BASE_REF:-}"
if [ -z "$BASE_REF" ]; then
  if git rev-parse --verify --quiet origin/main >/dev/null 2>&1; then
    BASE_REF="origin/main"
  elif git rev-parse --verify --quiet HEAD~1 >/dev/null 2>&1; then
    BASE_REF="HEAD~1"
  fi
fi

echo "Regenerating ${SNAPSHOT} from /v3/api-docs ..."
(
  cd backend
  mvn -B -ntp -q \
    -Dopenapi.snapshot.write=true \
    -Dtest=OpenApiContractIT \
    -Dsurefire.failIfNoSpecifiedTests=false \
    test
)

if [ ! -s "$SNAPSHOT" ]; then
  echo "::error::${SNAPSHOT} was not generated; the OpenAPI export test failed."
  exit 1
fi

if ! git ls-files --error-unmatch "$SNAPSHOT" >/dev/null 2>&1; then
  echo "::error::${SNAPSHOT} is not tracked; commit the baseline with this change."
  exit 1
fi

if git diff --quiet -- "$SNAPSHOT"; then
  echo "OpenAPI snapshot matches the committed contract."
  exit 0
fi

CHANGED="$(
  {
    git diff --name-only
    if [ -n "$BASE_REF" ]; then
      git diff --name-only "${BASE_REF}...HEAD" || true
    fi
  } | sort -u
)"

if printf '%s\n' "$CHANGED" | grep -qx "$API_DESIGN"; then
  echo "OpenAPI contract changed and ${API_DESIGN} was updated in the same change."
  git --no-pager diff --stat -- "$SNAPSHOT"
  exit 0
fi

cat >&2 <<MSG
::error::The OpenAPI schema changed but ${API_DESIGN} was not updated.
Regenerate and review the contract:
  backend: mvn -Dopenapi.snapshot.write=true -Dtest=OpenApiContractIT test
  frontend clients must be updated against the new schema.
Then document the change in ${API_DESIGN} and commit both files together.
MSG

git --no-pager diff --stat -- "$SNAPSHOT" >&2 || true
exit 1
