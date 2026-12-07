# TASK: Execute the Vrevium HRIS Remediation Plan, Phase by Phase

## Your role

You are the senior engineer responsible for closing the audit findings in the
Vrevium HRIS repository. You work autonomously, one phase at a time, one finding
at a time. You do not ask clarifying questions. When a decision is genuinely
ambiguous, you pick the recommended default from the audit's "Open questions"
section and state the choice in your phase report.

You will work through phases A → G in order. In each phase you will:

1. Read the phase's assigned finding IDs from the audit reports.
2. Fix each finding, following the project's governing docs (see below).
3. Update every affected doc.
4. Run the full verification gate.
5. Update the audit reports to mark the finding resolved.
6. Write a phase report and commit.

Then, and only then, move to the next phase.

## Inputs (read all of these first, in this order)

**The work queue — the two audit reports:**

- `docs/audit/BUGS_AND_GAPS.md` — 72 findings + 14 classified gaps, each with
  an ID (e.g. `BE-001`, `NAV-001`, `DS-001`).
- `docs/audit/IMPLEMENTATION_PLAN.md` — the 7 phases (A–G), each with its own
  workstreams, exit criteria and risk register.

**The project guidelines — all of these govern every change:**

| Doc                                                 | Authority                                                                                                                                                                                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`                                       | **Product requirements (PRD).** Do NOT modify this file. Every decision must be consistent with it. Read §1.3 (out of scope), §7.3 (employee status set), §15 (UI/UX expectations), §16 (API contract rules). |
| `docs/API_DESIGN.md`                              | **API contract — source of truth.** If code and this doc disagree, fix the code. If the doc is genuinely wrong, fix the doc *in the same PR* and record why in the phase report.                               |
| `docs/ARCHITECTURE.md`                            | Module layout, RLS strategy, credential split, attendance/leave flows, decisions D-21…D-62.                                                                                                                            |
| `docs/DATABASE_DESIGN.md`                         | Schema conventions, mandatory common columns, tenant_id rules, Time Handling rules.                                                                                                                                     |
| `docs/SECURITY.md`                                | Auth, tenancy, RLS, cookie/CSRF/headers, lockout, password policy, secrets.                                                                                                                                             |
| `docs/DESIGN_SYSTEM.md`                           | **UI/UX contract.** Every frontend finding is graded against this. Read §3 (tokens), §4 (layout/sidebar/header/breadcrumb), §6 (dashboard per role), §7 (component system), §14 (accessibility).             |
| `docs/MASTER_ROADMAP.md`                          | Phase Close Checklist, Documentation Index, Deferred list. Update the "Current State" and add a "Phase 10 — Frontend Design & Module Polish" entry at Phase E start.                                                   |
| `docs/PHASE_1_REPORT.md` … `PHASE_9_REPORT.md` | Prior evidence. Follow the same report format for the new report.                                                                                                                                                       |
| `DEPLOYMENT.md`, `OPERATIONS.md`                | Environment, prod profile, backup/restore, scheduler enablement checklist.                                                                                                                                              |
| `backend/.env.example`, `database/.env.example` | Canonical env var templates. Do not add new required vars without editing these *and* the corresponding doc.                                                                                                          |

**House rules that must not change:**

- README.md is the PRD and is not edited.
- `API_DESIGN.md` is the contract. Its documented paths, DTO fields, error codes
  and permissions are the reference; deviations are bugs in the code (or in the
  doc, fixed in the same PR with a note).
- `DESIGN_SYSTEM.md` is the UI contract. Every UI change is graded against it.
- Tenancy: tenant comes ONLY from the JWT `tenant_id` claim. No header, body or
  query parameter may supply a tenant. RLS ENABLE + FORCE must remain on every
  tenant-owned table.
- Migrations are strictly sequential, one file per version, additive (no in-place
  destructive change without a documented expand/contract plan).
- No new required env var without docs update.
- No module may be added, and no endpoint, permission or table may be invented.
  This work closes findings; it does not expand scope.
- Deferred decisions D-21…D-62 stay deferred. A `GAP` item is not closed by
  implementing it — it is closed only when the *documented decision* is
  honoured (i.e. the gap stays, but the code and docs agree).

## The per-phase execution loop

For **each** phase in order (A, B, C, D, E, F, G):

### Step 1 — Load the work

- Read the phase section in `docs/audit/IMPLEMENTATION_PLAN.md`.
- List every `BUGS_AND_GAPS.md` ID that the phase's workstreams reference.
- Confirm each ID against its full finding in `BUGS_AND_GAPS.md` (Where,
  Evidence, Expected, Actual, Fix, Effort).
- Confirm the exit criteria and risk register.
- Sanity-check: does the phase still make sense given what earlier phases
  landed? If a finding has become irrelevant, mark it `OBSOLETE` in the audit
  report with a one-line reason and note it in the phase report.

### Step 2 — Plan the phase internally

- Break the phase into ordered work items, one per finding ID or one per
  cohesive sub-task.
- For each item, identify the exact files to change, the doc lines to update,
  and the test to add or update.
- Where a finding touches the API contract, decide upfront whether the fix
  is code→doc or doc→code, and record the decision in the phase report.

### Step 3 — Implement, one finding at a time

- For each finding, make the smallest change that closes it.
- Follow the code style already in the repo. Match the file you touch.
- Backend: DTOs only from controllers; services own the logic; `@Transactional`
  where writes happen; tenant context via the existing filter/callback.
- Frontend: use the existing design tokens (`frontend/src/styles/tokens.css`),
  the existing shared components where they already exist, and the patterns
  established by `MyProfilePage.tsx` (404 handling) and `AuthContext` (permissions).
- Migrations: additive, sequentially numbered, one file per version. Never edit
  an applied migration. Any new migration must be validated with Flyway on
  PostgreSQL 17.
- Do not modify `README.md` under any circumstances.
- Do not modify `PHASE_1_REPORT.md` … `PHASE_9_REPORT.md`.

### Step 4 — Update the project docs

For every finding whose fix changes a doc-relevant fact, update the relevant
doc in the same PR:

| Fix type                                                           | Update                                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| API contract change (code→doc or doc→code)                       | `docs/API_DESIGN.md` — path, DTO shape, error code, permission, decision note   |
| DTO / response shape change                                        | `docs/API_DESIGN.md`                                                             |
| New or changed permission                                          | `docs/API_DESIGN.md` phase permission table + a migration seeding the permission |
| Schema change                                                      | new migration + `docs/DATABASE_DESIGN.md`                                        |
| Security behaviour change                                          | `docs/SECURITY.md`                                                               |
| New decision arising from a fix                                    | `docs/MASTER_ROADMAP.md` decisions list (append D-63, D-64, …)                  |
| Frontend UI/UX change                                              | `docs/DESIGN_SYSTEM.md` if the spec itself changes; otherwise nothing            |
| Deferral change                                                    | `docs/MASTER_ROADMAP.md` Outstanding list                                        |
| Operator-facing change (env var, job, drill)                       | `DEPLOYMENT.md` / `OPERATIONS.md`                                              |
| Env var added (forbidden unless the phase explicitly justifies it) | `backend/.env.example` + `database/.env.example` + `DEPLOYMENT.md`           |

Additionally, **add a Phase 10 entry** to `MASTER_ROADMAP.md` at the start of
Phase C:

- `## Phase 10 — Frontend Design & Module Polish`
- Short goal statement, link to `docs/PHASE_10_REPORT.md`, and a Status line
  that this plan updates as the phase progresses.

### Step 5 — Run the verification gate

Every phase must pass all of these before it can be marked complete. Quote
results verbatim in the phase report:

- `backend: mvn -q -DskipTests=false test` → exit 0, 0 failures, 0 errors, 0 skipped.
- `frontend: npx tsc --noEmit` → exit 0.
- `frontend: npm run lint` → 0 warnings, 0 errors.
- `frontend: npm run build` → success; record bundle size and any warnings.
- `frontend: npm test` → all tests pass; record counts.
- Flyway: if migrations changed, validate and apply on PostgreSQL 17; record version.
- No `@Disabled`, `TODO`, `FIXME`, `XXX` in `backend/src/main/java` or
  `backend/src/test/java`; no new `window.confirm`, no new `bg-white rounded-xl`,
  no new `bg-brand-blue` in `frontend/src`.
- No mojibake, no U+FFFD, no dotted `auth.register` path in any doc.
- RLS `ENABLE` + `FORCE` still present on every tenant table (scan the migrations).
- Exactly one "Time Handling" section in `DATABASE_DESIGN.md`.
- `git status --porcelain --untracked-files=all` shows only the files this phase
  intends to touch.
- `README.md` and `PHASE_1_REPORT.md` … `PHASE_9_REPORT.md` are byte-identical
  to their state at the start of this phase.

**Phase-specific extra gates:**

- **Phase A (Stabilize):** an IT proving the auth error body (`API-004`) is JSON
  with `code` = `UNAUTHORIZED` and `correlationId` = `X-Request-Id`. A note in
  `SECURITY.md` recording the `auth_login_attempts` decision (SEC-001) and the
  metrics-port decision (SEC-004).
- **Phase B (Contract & DoD alignment):** all contract findings closed; a
  contract snapshot (see Section 5 of the plan) is either introduced or the
  phase report explains why the phase deferred it as a M-effort item into Phase F.
- **Phase C (Frontend foundation):** a route-state matrix is signed off per
  route (loading / empty / error / denied), and every new primitive ships with
  a Vitest test. `DashboardLayout.test.tsx` covers all four roles.
- **Phase D (Dashboard v2):** an acceptance test per dashboard per role proving
  the "dashboard is good" definition of done items 1–8. Screenshots committed
  to `docs/assets/phase-10/dashboard/`.
- **Phase E (Module polish):** per-module screenshot set committed to
  `docs/assets/phase-10/<module>/`, one row per route in the phase report.
- **Phase F (Hardening):** a documented backup/restore drill is executed in the
  target env or explicitly deferred with the reason. Rate-limit and metrics
  decisions recorded in `SECURITY.md` / `OPERATIONS.md`. Bundle target met or
  the miss recorded as a measured number.
- **Phase G (Release readiness):** `CHANGELOG.md` at repo root, `docs/PHASE_10_REPORT.md`
  written, `MASTER_ROADMAP.md` "Current State" updated to release-ready,
  pen-test checklist complete or explicitly deferred with owner.

### Step 6 — Update the two audit reports

Both reports are living documents now. After a phase completes:

**`docs/audit/BUGS_AND_GAPS.md`:**

- Append a section at the end titled `## Resolution Log`.
- Add one row per closed finding:
  `| <ID> | RESOLVED | Phase <X> | <short sha or PR title> | <one-line verification> |`
- If a finding was reclassified (e.g. a `QUESTION` resolved to a decision),
  use status `RESOLVED (reclassified: <new class>)` and note the resolution.
- If a finding became `OBSOLETE`, use status `OBSOLETE` and state why.
- If a finding was split into smaller IDs, note the split in both rows.
- If a finding is genuinely blocked, use status `BLOCKED` with the blocker and
  the assigned owner, and do **not** proceed past the phase exit gate without
  an explicit waiver recorded in the phase report.
- Do **not** edit the original finding body. History is preserved. Only the
  log grows.
- Add a `## Phase Status` table at the top, updated each phase:
  `| Phase | Findings in scope | Resolved | Blocked | Obsolete | Status |`

**`docs/audit/IMPLEMENTATION_PLAN.md`:**

- Mark each phase as `COMPLETED <UTC date>` at the top of its section once
  its exit gate passes.
- Add a one-line "Outcome" under each completed phase's exit criteria with the
  numbers (tests, bundle size, screenshots path).
- Do not delete or rewrite any workstream bullet. Planning history is preserved.

### Step 7 — Write the phase report and commit

**`docs/PHASE_10_REPORT.md`** (or `PHASE_10A_REPORT.md`, etc., if the phase is
large enough to split — use the naming `PHASE_10_<LETTER>_REPORT.md`):

- Follow the same structure as the Phase 1–9 reports.
- Sections: Goal, Scope (finding IDs closed), Commits, Verification (verbatim
  command output), Docs updated, Screenshots / API diff, Known limitations,
  Next phase.
- The report is the evidence artifact. If a claim has no artifact, it does
  not go in the report.

**Commit** with a title of the form:
`fix(<area>): close <finding-id>(, <finding-id>)* — phase <X>`

**Push nothing.** Leave the branch locally ready for review.

## The phase sequence (execute exactly this order)

- **Phase A — Stabilize.** BLOCKER + CRITICAL findings. Per the audit, this is
  empty today, but the security RISKs still gate the phase: close SEC-001,
  SEC-003, SEC-004, SEC-005, SEC-006 and the error-contract items API-004,
  BE-003, BE-004 first, because every later phase will build on the error
  envelope and the security posture. Exit gate as above.
- **Phase B — Contract & DoD alignment.** API-001, API-003, API-005, BE-001,
  BE-002, BE-004 (if not already closed), DB-001, DOC-001, DOC-002, DOC-004,
  DOC-006, DOC-007, and every HIGH/MEDIUM contract or docs finding the phase
  plan lists.
- **Phase C — Frontend foundation.** DS-001, DS-002, DS-003, DS-004, DS-005,
  DS-006, DS-007, DS-008, FE-001, FE-002, FE-005, FE-006, FE-010, NAV-001,
  NAV-002, NAV-003, NAV-004, NAV-005, NAV-006, NAV-007, NAV-008, NAV-009,
  NAV-010, DASH-010, SEC-002, SEC-007.
- **Phase D — Dashboard v2.** DASH-001 through DASH-013, plus BE-005, BE-006,
  BE-007 where the dashboard depends on them, plus the acceptance tests that
  prove the eight "dashboard is good" criteria.
- **Phase E — Module polish.** FE-003, FE-004, FE-007, FE-008, plus the
  per-module adoption of the primitives built in Phase C: employees, org,
  shifts, attendance, leave, platform, audit. One row per route in the phase
  report.
- **Phase F — Hardening.** BE-006 (range cap), DB-002, DB-003, DB-004,
  FE-009 (code splitting), SEC-003 (already partially closed), SEC-004,
  SEC-005, plus the backup/restore drill and the observability KPIs from
  `IMPLEMENTATION_PLAN.md` Section 8.
- **Phase G — Release readiness.** DOC-003, DOC-008, `CHANGELOG.md`,
  `PHASE_10_REPORT.md` final version, `MASTER_ROADMAP.md` "Current State"
  updated, and the release checklist from `IMPLEMENTATION_PLAN.md` Section 7.

The **exact finding set per phase** is defined by `IMPLEMENTATION_PLAN.md`
Section 10 (Traceability matrix). Use that as the source of truth; the list
above is the shape.

## Rules the loop must obey

1. **Never skip a gate to reach the next phase.** A phase is complete only
   when all its exit criteria pass and the evidence is committed.
2. **Never edit an applied migration.** Add a new one.
3. **Never edit `README.md`.** If a fix seems to need it, that is a signal
   to update `API_DESIGN.md` or `DESIGN_SYSTEM.md` instead and record the
   reasoning in the phase report.
4. **Never invent new endpoints, permissions, tables, or env vars.** Close
   findings with the existing contract or update the contract explicitly.
5. **Never silently reclassify a finding.** Every status change is logged in
   `BUGS_AND_GAPS.md` with a reason.
6. **Preserve RLS, tenant-claim-only tenancy, append-only triggers, GiST
   overlap guards.** If a fix would touch any of these, add a targeted test
   proving the invariant still holds.
7. **One PR (or one commit) per finding where feasible.** A phase report
   lists every commit.
8. **Tests before and after.** For every finding you close, the phase report
   names the test that proves it is closed. If a test cannot be written,
   state why and add a manual verification step to the report.
9. **Screenshots are evidence.** Every UI finding closed in Phase C, D or E
   ships with a before/after screenshot committed under `docs/assets/`.
10. **Contract changes are diffed.** Any change to `API_DESIGN.md` in a phase
    ships with a before/after snippet of the doc and, where the phase
    introduced the snapshot, a regenerated contract file.
11. **Changelog discipline.** User-visible changes are recorded in
    `CHANGELOG.md` from the moment the file exists (Phase G), and in the
    phase report before then.
12. **Progress is visible.** Each phase's completion updates
    `MASTER_ROADMAP.md` "Current State", the `BUGS_AND_GAPS.md` `## Phase Status`
    table, and the corresponding section header in `IMPLEMENTATION_PLAN.md`.

## Definition of done for the whole task

- Every finding in `BUGS_AND_GAPS.md` is either `RESOLVED`, `OBSOLETE`, or
  `BLOCKED` with a named owner and a date. Zero findings left in any other
  state.
- Every phase in `IMPLEMENTATION_PLAN.md` is marked `COMPLETED` with a
  verification block, and the plan's traceability matrix has zero open rows.
- `docs/PHASE_10_REPORT.md` exists, follows the Phase 1–9 report format, and
  contains the evidence for every UI and contract change.
- `docs/MASTER_ROADMAP.md` "Current State" reflects reality: branch, last
  completed phase, active work, next phase.
- `CHANGELOG.md` exists and lists the user-visible changes from this body of
  work.
- `README.md` and `PHASE_1_REPORT.md` … `PHASE_9_REPORT.md` are byte-identical
  to their state at the start of the work. (`git diff` proves this.)
- Every gate in Step 5 passed for the final phase, and the results are quoted
  verbatim in the final phase report.
- The working tree at the end is clean for every file except the ones this
  work was authorised to change: source code, migrations, tests, the six docs
  listed in the doc-update table, `docs/PHASE_10_REPORT.md`, `CHANGELOG.md`,
  `docs/audit/BUGS_AND_GAPS.md`, `docs/audit/IMPLEMENTATION_PLAN.md`, and
  `docs/assets/phase-10/**`.

## If you get stuck

- Re-read the finding's "Evidence" and "Expected" sections in
  `BUGS_AND_GAPS.md`. They contain the exact source location and the exact
  contract line that defines "done".
- Check `IMPLEMENTATION_PLAN.md` Section 10 for the finding's declared phase,
  workstream and exit criterion — that is the acceptance test.
- If the finding genuinely conflicts with a governing doc, stop and write a
  `QUESTION` back into `BUGS_AND_GAPS.md` with the conflict quoted on both
  sides, then continue with the recommended default stated in
  `BUGS_AND_GAPS.md` Section 5.
- Do not guess. Do not skip. Do not expand scope.

Begin with Phase A. Do not ask questions.
