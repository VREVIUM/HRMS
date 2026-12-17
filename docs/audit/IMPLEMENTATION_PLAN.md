# VREVIUM HRIS — Stabilization Implementation Plan

Input: [`PROJECT_AUDIT.md`](PROJECT_AUDIT.md). Phases run in order. A phase closes only when its gate passes. No new features until S3 is closed.

## Standard gate

```
cd backend  && mvn test
cd frontend && npx tsc -b && npm run lint && npm test && npm run build
bash scripts/check-openapi-contract.sh
```

## S0 — Restore a trustworthy baseline

| ID | Work | Done when |
|---|---|---|
| PA-04 | Update `AuthContext.test.tsx` to mock refresh-then-me for restore, failure and login | 212+ tests pass, 0 unhandled errors |
| — | Run `mvn test` and record the real result; log any failure as a new PA ID | Result recorded |
| PA-05 | Re-enable CI on pull requests and pushes to `dev` and `main`; require it for merge | A PR shows required checks |

## S1 — Security

| ID | Work | Done when |
|---|---|---|
| PA-01 | **Owner:** rotate the password now. Add a new migration that disables the committed credential; bootstrap the platform admin from environment variables. Do not edit V71 (Flyway checksum) | Fresh database has no usable committed login; test proves it |
| PA-02 | Default `DEMO_SEED_ENABLED` to `false`; enable it only in local start scripts; read the demo password from the environment | Startup without the variable creates no demo tenant |
| PA-03 | Use `request.getRemoteAddr()` with a configured trusted-proxy list; drop manual header parsing | Test: varying `X-Forwarded-For` from an untrusted source still gets limited |
| PA-09 | Add `LEAVE_REQUEST_OVERRIDE`, grant it to TENANT_ADMIN and HR_ADMIN, use it for override | Custom role with read + approve gets 403 |
| PA-08 | Apply the same stage check to reject | Line manager rejecting at HR stage gets 403 |
| PA-15 | **Owner:** rotate secrets that were in `.env`; move dumps out of the project folder; delete `tmp/`; share code with `git archive` | Archive holds tracked files only |

## S2 — Data correctness

| ID | Work | Done when |
|---|---|---|
| PA-06 | Compute expected employee-days per employee from shift working days, holidays and joining/exit dates | Full-month test: present + WFH + half + absent + leave + notMarked = expected days |
| PA-11 | Report upcoming leave in its own field, or end both totals at today | Parts never exceed total |
| PA-10 | Reject the conflicting request with a field error, or show the approver which time will be cleared (owner decides) | No silent removal |
| PA-07 | Seeder inserts only missing rows | Correct a row, restart, correction remains |
| PA-12 | Create or keep the lead's membership in the same transaction | Lead appears in member list |
| PA-18 | Pre-check duplicates with an actionable message and a runbook step | Upgrade path documented and tested |

## S3 — Verify every persona

| Work | Done when |
|---|---|
| Re-run the Tenant Admin items marked Fixed or Partial in the audit, on a clean volume | Each has a test or screenshot |
| Manager, HR Admin and Employee journeys as Playwright specs | Specs pass in CI |
| Month-end, midnight and overnight tests; scheduler jobs enabled on staging | Pass, results recorded |
| Backup and restore drill | Restored database passes smoke test |

## S4 — Upkeep and polish

| ID | Work | Done when |
|---|---|---|
| PA-13 | Upgrade to a supported Spring Boot line, on its own branch; check spring.io support dates first | Standard gate passes |
| PA-14 | Keep the README and `MASTER_DEVELOPMENT.md` updated in the same PR as behaviour changes | PR checklist item exists |
| PA-16 | Split the vendor chunk | No chunk above 500 kB |
| PA-17 | Mark holidays and weekly offs in the leave date picker | Component test |

## Decisions needed from the owner

1. PA-10: reject the request, or clear the old time with a visible warning?
2. PA-11: separate "upcoming leave" field, or stop at today?
3. PA-13: move to which Spring Boot line, and when?
