# VREVIUM HRIS — Tenant Billing and Accounting Audit

Date: 2026-12-30
Scope: money between VREVIUM (platform owner) and its tenants. Tenants' employee payroll and company accounts are out of scope.
Method: read-only audit. No application file, migration, configuration or data was changed. One temporary integration test (`ScratchAuditIT.java`) was added, run against a disposable PostgreSQL 17 Testcontainer, and removed. `git status` was clean afterwards.

---

## 1. Summary

**Go-live verdict: Not ready.**

Billing can take a test/simulated payment, issue an immutable invoice and activate a plan. It cannot run a real-time production billing cycle. Live payments are refused by design, a plan upgrade can cost zero rupees, a scheduled downgrade gives a free period, and there is no accounting ledger, recurring mandate, dunning, automatic reconciliation or revenue recognition.

**Top five risks:**

1. **P0 — Live payments blocked.** Only `rzp_test_` keys are accepted; `rzp_live_` keys fail startup. No tenant can pay real money online. (`BillingProperties.java:70-78`, `StartupConfigValidator.java:160-185`; Verified by code, existing `StartupConfigValidatorTest`.)
2. **P0 — Annual-to-higher-monthly upgrade is zero charge.** Reproduced by test: STARTER annual → PROFESSIONAL monthly quoted base 399,900 paise, credit 399,900 paise, total **0 paise**, order paid at 0 paise, plan activated and a 0-value invoice issued. (`BillingService.java:335-365`, `Pricing.java:110-121`; **Verified by test**.)
3. **P0 — Scheduled downgrade starts a new ACTIVE period without payment or invoice.** Reproduced by test: PROFESSIONAL monthly → STARTER scheduled; on the effective date the subscription became ACTIVE STARTER with a new month and no new payment (`paymentsBefore=1`, `paymentsAfter=1`). (`TenantSubscriptionService.java:293-341`; **Verified by test**.)
4. **P0 — No accounting ledger or revenue recognition.** No double-entry ledger, chart of accounts, receivables ageing, deferred revenue, monthly revenue recognition, gateway fee tracking, settlement matching, period close or Tally/Zoho export exists. Only billing orders, payments, invoices and credit notes are stored. (Repository search for ledger/journal/accounting in `backend/src/main`; **Verified by code**.)
5. **P0 — Missed payment events are not repaired automatically.** Reconciliation is a manual platform endpoint, only for `PENDING` Razorpay orders. A webhook row marked `FAILED` is never retried (duplicate event ID is rejected as `DUPLICATE`). There is no scheduled reconcile, dunning, retry or alert. (`BillingService.java:520-610, 1205-1270`; `V139__tenant_billing.sql` webhook table; **Verified by code**.)

---

## 2. Current working

### Flows traced (screen → API → service → DB/job)

| Flow | Current behaviour | Status |
|---|---|---|
| Signup | Tenant registration calls `TenantSubscriptionService.provisionTrial` inside the provisioning transaction; creates a TRIAL row on the default plan with `trial_days` from the plan. | Works (Verified by code) |
| Trial | `evaluateAt` computes trial expiry live in IST on every request; `SubscriptionEnforcementFilter` locks on expiry; `settleLifecycle` records expiry once on the first request after expiry. | Works (Verified by code; existing `SubscriptionEnforcementIT`) |
| First purchase | Tenant saves billing profile → quote (`POST /tenant/billing/quote`) → order (`POST /orders`) → Razorpay Checkout / simulated / verify → payment + immutable invoice + subscription ACTIVE + history + audit + notification. | Works in test/simulated mode (existing `BillingIT`, `BillingTestModeIT`) |
| Renewal | Quote for same plan starts at `currentPeriodEnd`; order paid then `activateSubscription` marks ACTIVE with the new period. No auto-renew, no recurring charge. | Manual only (Verified by code) |
| Upgrade | `computeQuote` detects higher target daily price, computes pro-rata base and credit for remaining days. | Partial / broken for annual→monthly (H2) |
| Downgrade | `createOrder` schedules `scheduled_plan_id` and `scheduled_plan_effective_date = currentPeriodEnd`, returns `SCHEDULED`, no charge. At period end `settleLifecycle` applies the plan and starts a new period. | Broken (H3) |
| Cycle change | Same-plan monthly↔annual is treated as `RENEWAL` starting at period end; no immediate cycle change and no credit for the running period. | Partial (Verified by code) |
| Cancellation | No cancel endpoint or state. Only platform offboarding (suspend/archive/purge) exists; billing is not closed or credited. | Missing (Verified by code) |
| Failed payment | `payment.failed` writes an audit event only; order stays PENDING; no tenant notification, retry or dunning. | Missing (Verified by code) |
| Grace period / lock | ACTIVE after period end → PAST_DUE (recorded once) → 7-day grace → locked with `403 SUBSCRIPTION_REQUIRED`, computed live in the filter. Locked tenants can still reach `/tenant/billing`. | Works (Verified by code; existing `BillingIT`) |
| Reactivation | Locked tenant renews from `/tenant/billing` and pays; `activateSubscription` marks ACTIVE. | Works (Verified by test in `BillingIT.pastDueGraceLockUnlockAndPaidReminders`) |
| Offline payment | Platform owner records bank transfer with reference, paid date, optional TDS; creates PAID order, payment, invoice, activates subscription. Requires step-up. | Works, but always starts today at full price; no upgrade proration (Verified by code/test `BillingIT`) |
| Refund / credit note | Platform owner refunds a payment (step-up required); calls Razorpay refund when configured; updates refunded amount/status; issues immutable credit note with tax reversal. | Works for test/simulated (Verified by code/test) |
| Reconciliation | Manual `POST /platform/billing/reconcile`: checks up to 100 PENDING Razorpay orders, fetches order payments, completes a captured payment. No scheduler. | Partial (Verified by code/test `BillingTestModeIT`) |
| Tenant offboarding | Schedule offboard → grace → archive manifest → purge (disabled by default). Billing rows are kept; no final invoice, credit note, refund or subscription cancellation. | Partial (Verified by code; existing offboarding tests) |
| Platform billing view | Summary counts + MRR snapshot from live plan list prices, excluding TEST; lists payments/invoices/credit notes/overdue; GST register CSV; offline/refund/reconcile. | Partial (Verified by code) |
| Tenant billing view | `/dashboard/settings/billing`: plan/renewal date, profile form, plan cards with quote, pay via Checkout or simulation, payment history, invoices with PDF, credit notes. | Present (Verified by code; frontend tests pass) |

### Diagram — current billing flow

```mermaid
flowchart LR
  T[Tenant admin<br/>TenantBillingPage] -->|quote / order / verify| API[TenantBillingController]
  API --> BS[BillingService]
  BS -->|computeQuote| PR[Pricing]
  BS -->|FOR UPDATE order| ORD[(billing_orders)]
  BS -->|Razorpay order / fetch| RZ[Razorpay API<br/>test keys only]
  RZ -->|webhook signed HMAC| WH[BillingWebhookController]
  WH --> BS
  BS -->|payment, invoice, subscription| PAY[(billing_payments)]
  BS --> INV[(billing_invoices immutable)]
  BS --> SUB[(tenant_subscriptions)]
  BS --> AUD[(audit_events)]
  FILT[SubscriptionEnforcementFilter] -->|evaluate / settle lifecycle| SUB
  JOB[SubscriptionTrialReminderJob<br/>daily cron] -->|reminders only| NOTIF[(notifications)]
  P[PlatformBillingPage] -->|offline, refund, reconcile, GST CSV| PB[PlatformBillingController]
  PB --> BS
  OFF[Offboarding service] --> TEN[(tenant_tenants)]
```

---

## 3. Target real-time design

**Principle:** the billing event log is the source of truth; access, invoices, ledger and dashboards are projections rebuilt from it.

1. **Event capture (outbox):** every gateway webhook, checkout verification, offline payment, refund, plan change and scheduled lifecycle step writes one immutable row in `billing_events` with a unique idempotency key (gateway event id, or internal command id) and the raw payload hash. No business side effects happen before the event row exists.
2. **Exactly-once processing:** a worker claims events with `FOR UPDATE SKIP LOCKED` and a status (`PENDING`, `PROCESSING`, `DONE`, `FAILED`, `DEAD`), with retry count and next-attempt time. Duplicate event IDs are acknowledged without reprocessing. Failed events retry with exponential backoff; after N attempts they raise an alert and appear in a platform "failed events" queue with a retry button.
3. **Command handlers** (pure, transactional, keyed by event id):
   - `PaymentCaptured` → mark order PAID, record payment, post ledger entries, issue invoice (or advance receipt), extend/activate period, emit `SubscriptionActivated`.
   - `PaymentFailed` → record attempt, send tenant notification, start dunning schedule.
   - `RefundProcessed` → credit note, ledger reversal, optional access change.
   - `PlanChanged` → schedule or apply with proration command; never start a period without a covering invoice or prepaid balance.
   - `PeriodEnded` → create renewal invoice/order, PAST_DUE, grace, lock (one idempotent command per period).
4. **Payment gateway abstraction:** live mode (`rzp_live_`) enabled by an explicit owner switch with startup checks; test mode isolated by key prefix and stored `test_mode`; webhook secret and event routing validated against the order's mode. Support recurring mandates (Razorpay subscriptions/mandates) or documented manual renewal for v1.
5. **Source of truth and access:** `tenant_subscriptions` (period + plan) plus the invoice/ledger records. Access evaluation reads live state as today, but lifecycle transitions are also driven by scheduled jobs, so a tenant with no request still moves to PAST_DUE and gets dunned/notified on time.
6. **Ledger model (double-entry, append-only, integer paise):**
   - Tables: `gl_account`, `gl_journal`, `gl_journal_line` (debit/credit, must balance per journal), `gl_period`, `gl_period_close`. Immutable triggers like invoices.
   - Chart: Cash/Bank, Razorpay Clearing, Accounts Receivable, GST Output CGST/SGST/IGST, Deferred Revenue, Revenue – SaaS subscriptions, TDS Receivable, Refunds/Contra Revenue, Gateway Fees, Write-off.
   - Posting rules: invoice → Dr AR / Cr Deferred Revenue + Cr GST Output; payment → Dr Bank or Razorpay Clearing / Cr AR (and TDS Receivable for TDS); daily/monthly recognition → Dr Deferred Revenue / Cr Revenue straight-line over `period_start..period_end`; settlement → Dr Bank + Dr Gateway Fees / Cr Razorpay Clearing; refund → Dr Contra Revenue + Dr GST reversal / Cr Bank.
   - Receivables ageing from unpaid invoices; advance/deferred balance from unrecognised invoice periods; write-offs as explicit journals.
   - Period close locks journals for a month; corrections are new journals (never updates).
7. **Reconciliation:**
   - Scheduled job every 15–30 minutes: compare pending orders/invoices against gateway payments/refunds/settlements; auto-complete captured, auto-mark failed, auto-create refund credit notes for dashboard refunds; alert on unmatched.
   - Daily settlement import from Razorpay (settlement report) matched to payments; fee journal.
   - Missed webhook repair: gateway event/order fetch fallback + replay of `FAILED`/`DEAD` events.
8. **Dashboards:** Tenant sees plan, period, usage, invoices with payment status, payment methods/mandates, pending/failed payment banner, refund/credit notes. Platform owner sees MRR/ARR movement (new, expansion, contraction, churn, reactivation), deferred revenue roll-forward, AR ageing, failed events, dunning queue, GST returns (GSTR-1 invoice/credit-note summary, GSTR-3B output tax), Tally/Zoho export.
9. **Automated notifications and alerts:** payment failed, payment received, invoice issued, renewal due, past due, lock, refund, webhook failure, reconcile mismatch, job failure.

### Diagram — target real-time design

```mermaid
flowchart TB
  GW[Razorpay webhooks<br/>Checkout verify] --> OB[(billing_events outbox)]
  UI[Tenant / Platform UI] -->|commands| CMD[Billing command service]
  CMD --> OB
  SCH[Scheduler:<br/>period end, dunning,<br/>reconcile, recognition] --> OB
  OB --> W[Event worker<br/>claim + retry + DLQ]
  W --> SUB[(subscriptions)]
  W --> INV[(invoices / credit notes)]
  W --> PAY[(payments)]
  W --> GL[(gl_journal + lines<br/>append-only)]
  W --> NOTIF[Notifications]
  W --> DLQ[Failed events queue + alert]
  RECON[Reconcile job<br/>gateway orders / payments / settlements] <--> GW
  RECON --> W
  GL --> REP[Reports: MRR/ARR, deferred revenue,<br/>AR ageing, GST returns, Tally/Zoho export]
  SUB --> FILT[SubscriptionEnforcementFilter]
  GL --> DASH[Tenant and Platform dashboards]
```

---

## 4. Gap register

| ID | Area | Current behaviour | Expected behaviour | Evidence | Label | Business impact | Severity |
|---|---|---|---|---|---|---|---|
| G-01 | Payments / go-live | Only `rzp_test_` keys pass startup; `rzp_live_` refused in every profile; in `prod` test keys and simulation refused → only offline payment works. | Owner-controlled switch enables live keys in prod after supplier/GST settings confirmed; test mode stays in non-prod. | `BillingProperties.java:70-78`, `StartupConfigValidator.java:160-185`, `BillingSettingsService.java:49-61` | Verified by code (existing `StartupConfigValidatorTest`) | No online revenue in production; every sale is manual offline entry. | P0 |
| G-02 | Pricing / upgrade | Annual → higher monthly plan: target price prorated over ~30 days, credit over current annual days; credit capped at base → total 0. Reproduced: 399,900 − 399,900 = 0; 0-paise payment + invoice + activation. | Credit and charge computed on the same remaining window and target cycle, or cycle change only at period end; minimum charge and tax correct; no zero-value invoice for a paid plan. | `BillingService.java:333-365`, `Pricing.java:110-121`; scratch test output `AUDIT_H2 base=399900 credit=399900 total=0` | **Verified by test** | Tenant gets a higher plan free; revenue loss and wrong invoice. | P0 |
| G-03 | Subscriptions / downgrade | Scheduled downgrade applied by `settleLifecycle`: new ACTIVE period (`effective` to +1 month/year) with no payment, invoice or credit note. Reproduced: plan STARTER ACTIVE, period +1 month, payment count unchanged. | Downgrade either takes effect at period end only after renewal payment for the target plan, or moves to a downgraded plan on an explicitly prepaid/covered period; never creates unpaid ACTIVE days. | `TenantSubscriptionService.java:293-341`; scratch test output `AUDIT_H3_ROW={subscription_status=ACTIVE, current_period_end=2027-01-30, plan_code=STARTER} paymentsBefore=1 paymentsAfter=1` | **Verified by test** | Free service period; no invoice for a new period. | P0 |
| G-04 | Accounting | No double-entry ledger, chart of accounts, journals, receivables/ageing, deferred revenue, revenue recognition, gateway fees, settlement matching, write-offs, period close, Tally/Zoho export, MRR/ARR/churn movement. Only orders/payments/invoices/credit notes and a current MRR snapshot. | Double-entry ledger with append-only journals, monthly recognition, ageing, settlement/fees, period close, exports, SaaS metrics. | Search for `ledger\|journal\|accounting\|Tally\|Zoho` under `backend/src/main` finds only leave ledger; `PlatformSubscriptionService.java:716-793` MRR snapshot only | Verified by code | No books, no audit-grade revenue, cannot file returns or reconcile cash. | P0 |
| G-05 | Payments / reconciliation | Manual reconcile endpoint only; no scheduled reconciliation; only PENDING Razorpay orders, first captured payment; a `FAILED` webhook row is never retried (same event id → `DUPLICATE`); no alert; no settlement/refund sync. | Scheduled auto-reconcile for captures, failures, refunds, settlements; retry/DLQ for failed events; alerting. | `BillingService.java:490-610, 1205-1270`, `V139__tenant_billing.sql` (`billing_webhook_events`), `BillingWebhookController.java` | Verified by code | Paid orders can stay PENDING, access delayed; refunds made in Razorpay dashboard are missed. | P0 |
| G-06 | Tax / compliance | No e-invoicing/IRN; GST rate/SAC/supplier details unconfirmed seeds; no GSTR-1/3B export (only flat CSV); place of supply is a free-text state, no State code validation; GSTIN format only, no checksum; credit note time limit not checked. | CA-confirmed GST rate, SAC, supplier details; state code lookup; GSTR-1/3B summary export; e-invoicing evaluated against turnover; credit note within legal window. | `V139__tenant_billing.sql:7-16`, `BillingService.java:130-175, 1130-1205`, `BillingSettingsService.java:37-47` | Verified by code for gaps; **Needs CA/legal confirmation** for rate, SAC, e-invoicing applicability, credit-note time limit (web search unavailable on 2026-12-30) | Non-compliant invoices; filing errors. | P0 |
| G-07 | Plan changes / access | Platform admin plan change, assign subscription, and tenant subscription-request approval activate paid plans immediately (30 days) with no payment or invoice. | Manual plan assignment creates a billing order/invoice (or a documented comp/free mode with reason and ledger entry), and cannot leave an unpaid paid-plan period. | `SubscriptionRequestService.java:268-320`, `PlatformSubscriptionService.java:240-410` | Verified by code | Revenue leakage; access not tied to payment. | P1 |
| G-08 | Limits | `MAX_EMPLOYEES` counts every `is_deleted = FALSE` employee including INACTIVE and TERMINATED; checked only on `EmployeeService.create` and import; rehire/reactivation and restore paths are not checked; branches only on create. | Count only active headcount (statuses that consume a seat) per documented rule; enforce on create, import, rehire/reactivate, and restore; same rule on downgrade guard. | `TenantSubscriptionService.java:411-418, 497-503`, `EmployeeService.java:237`, `EmployeeImportService.java:149`, `BranchService.java:74`, `EmployeeLifecycleService.java:208-215` | Verified by code | Tenants hit limits due to former employees; upgrade pressure / blocked hiring; rehire bypasses limits. | P1 |
| G-09 | Offline payments | Offline payment always starts a new period today at full price; no upgrade credit; a different plan while ACTIVE replaces plan without scheduled/credited change. | Same proration/downgrade rules as online; validate no overlapping paid periods; store bank reference uniquely to prevent duplicate entry. | `BillingService.java:855-950` | Verified by code (existing `BillingIT`) | Tenant pays twice for overlapping days; wrong plan/period. | P1 |
| G-10 | Dunning / failed payments | `payment.failed` only audits; no tenant notification, retry link, dunning schedule or pre-due auto-charge; order stays PENDING forever. | Notify tenant on failure, retry/dunning steps, expire stale orders, cancel attempt and show pay-again state. | `BillingService.java:560-570`; no dunning code in billing module | Verified by code | Silent failures; late collection; manual follow-up. | P1 |
| G-11 | Recurring billing | No mandate/auto-debit; renewal requires tenant to log in and pay manually. | Optional mandate/recurring charge (with RBI pre-debit notification and AFA) or a clearly communicated manual renewal with reminders. | No mandate code in `billing`; `BillingService.java:300-330` | Verified by code; **Needs CA/legal confirmation** for RBI e-mandate rules (web search unavailable, 2026-12-30) | Churn and manual collection workload. | P1 |
| G-12 | Cancellation / offboarding | No cancel flow; offboarding suspends tenant with no billing close, final invoice, credit note or refund; subscription stays in billing summary? (excluded only by tenant status). | Cancel at period end, final invoice/credit note for unused period if chosen, stop reminders, settlement; offboarding closes billing and records reason. | `PlatformOffboardingService.java:84-160`, no cancel endpoint | Verified by code | Unbilled usage, refund disputes, unclear records. | P1 |
| G-13 | Price changes / catalog | Plan price edit changes the price used for all future quotes/renewals immediately; no price versioning, notice or grandfathering; MRR recomputed from current list price. | Versioned prices with effective date and notice; existing subscriptions keep agreed price until renewal/effective date; MRR from actual subscription value. | `PlatformSubscriptionService.java:167-205, 716-790`, `BillingService.java:282-300` | Verified by code | Unexpected renewal price; MRR wrong after price change. | P1 |
| G-14 | Cycle change | Same-plan monthly↔annual only offered as renewal at period end; no mid-period cycle change with proration; annual→monthly on same plan starts at end with no credit. | Explicit cycle change rules: immediate with proration or scheduled at period end, quoted and invoice-backed. | `BillingService.java:331-365` | Verified by code | Confusing quotes; possible under/over charge. | P2 |
| G-15 | Order lifecycle | PENDING orders never expire; no unique constraint on pending duplicate orders for the same intent; gateway order creation happens after DB insert (insert-then-update, no compensation). | Expire stale PENDING orders; idempotency key on order creation; mark/cleanup failed gateway order creation. | `BillingService.java:218-280`, `V139__tenant_billing.sql` | Verified by code | Clutter, accidental double orders, orphan orders. | P1 |
| G-16 | Invoicing details | Credit note number uses fixed `CRN`/`TEST` prefix ignoring configured prefix; address/state free text; no HSN/SAC validation; invoice PDF generated on the fly with no stored file/hash; no billing contact email. | Configurable credit-note prefix; structured address with state code; store immutable PDF hash; email invoice to billing contact. | `BillingService.java:1000-1065`, `InvoicePdfRenderer.java`, `TenantBillingController.java:139-151` | Verified by code | Document inconsistencies, support effort. | P2 |
| G-17 | Refunds | Refund does not record gateway refund id/status async; refund with Razorpay configured but network failure aborts DB update (good) but no idempotency key to gateway; refund does not change access; partial refund tax rounding splits only by ratio. | Idempotent refund with gateway id, webhook status sync, optional access decision, tested rounding. | `BillingService.java:957-1075`, `RazorpayClient.java:118-137` | Verified by code (existing `BillingIT`) | Double refunds / gateway-DB mismatch. | P2 |
| G-18 | Webhook security | Signature checked over raw body with constant-time compare and dedupe (good); no check that webhook mode (test/live) matches order `test_mode`; unsupported events ignored; no payload size limit; no alert on rejected webhooks. | Validate webhook environment against order mode; size cap; alert on repeated invalid signatures. | `BillingService.java:465-520`, `BillingWebhookController.java` | Verified by code | Limited; cross-mode processing if secrets reused. | P2 |
| G-19 | Usage / features | Catalog features `API_ACCESS`, `ADVANCED_REPORTS`, `API_CALLS_PER_MONTH` retired (V113); no seat/usage pricing; only employee and branch caps. | Decide and document paid feature set; if usage billing is sold, meter and invoice it. | `PlatformSubscriptionService.java:110-117`, `V113__retire_unadvertised_plan_features.sql` | Verified by code | Pricing does not match product scope. | P2 |
| G-20 | Dashboard / UX | Tenant billing screen shows no failed/pending payment state, no scheduled downgrade banner (only quote shows it), no mandate management, no invoice payment status (invoices only exist after payment). Platform summary has counts and MRR but no AR/deferred revenue/churn/failed webhook queue; no alerts for failed jobs/webhooks. | Show scheduled change, failed/pending payments, dunning state, credit balance; platform view with ledger-based metrics and event queue. | `TenantBillingPage.tsx`, `PlatformBillingPage.tsx` | Verified by code; UI not visually reviewed | Owner/tenant operate blind between payment and activation. | P2 |
| G-21 | Security / ops | Billing tables have forced RLS and tenant isolation tested; roles/step-up on money actions; secrets env-only; no dedicated billing alerts, no scheduled reconcile, no webhook replay tooling; `billing_webhook_events` has no tenant column (platform table). | Add billing alerts and replay tooling; document backup/retention for billing and ledger. | `V139__tenant_billing.sql` RLS section, `PlatformBillingController.java`, `BillingIT.crossTenantAccessIsBlockedAndRoleMatrixHolds` | Verified by code/test (RLS, roles) | Operational blind spots; slower incident recovery. | P2 |
| G-22 | Reconciliation of sample documents | Amounts are server-set and checked to the paise on capture (amount mismatch rejected); invoice/credit-note tax splits sum exactly in tests; renewal and concurrent numbering tested; offline TDS net + TDS = gross tested. | Continue to guarantee paise-exact invariants in ledger postings. | `BillingIT` (all green), `BillingPricingTest` (all green), `BillingTestModeIT` | Verified by test | None for amounts; gap is ledger absence (G-04). | — (Informational) |

---

## 5. Fix plan

Effort: S ≤ 2 days, M ≤ 1 week, L > 1 week (one senior full-stack + review).

| Gap | Change | Files / tables | Migration & backfill | Tests | Acceptance criteria | Effort | Depends on |
|---|---|---|---|---|---|---|---|
| G-01 | Add `billing.live_enabled` owner setting and `rzp_live_` support; startup allows live keys only in `prod` when switch + supplier settings confirmed; gateway mode picks live/test explicitly; expose mode in config. | `BillingProperties`, `StartupConfigValidator`, `BillingSettingsService`, `RazorpayClient`; `sys_app_settings`, `billing_orders.gateway_mode` | Migration: add `billing.live_enabled=false`; orders keep `test_mode`; backfill no-op | Startup validator tests (live allowed/refused), live-mode stub IT, webhook live/test routing test | Live order creates real Razorpay order; prod refuses live unless switch+settings; test keys refused in prod | M | CA settings G-06 partially |
| G-02 | Rewrite `computeQuote` proration: compute credit from current plan/cycle for remaining days; charge target for the same remaining days at target cycle daily rate (or block cycle change during upgrade and schedule at period end); clamp credit ≤ base; reject paid plan order with total 0 unless truly free; period end aligned to target cycle anniversary. | `BillingService.computeQuote`, `Pricing`; `billing_orders`, `billing_invoices` | No schema change; backfill none (existing 0-total invoices flagged for review) | Reproducing test H2 becomes: PROFESSIONAL monthly annual-upgrade total > 0, equals prorated difference; month-end/leap-year cases | Annual→higher-monthly upgrade charges correct positive amount; no 0-paise invoice for paid plan; unit + IT pass | M | G-02 only |
| G-03 | Replace free-period downgrade with: at period end create renewal order/invoice for target plan; `settleLifecycle` applies new plan only when a PAID order covers the new period or move subscription to PAST_DUE at old period end; remove unconditional period extension. | `TenantSubscriptionService.settleLifecycle`, `BillingService`; `tenant_subscriptions`, add `billing_orders` link for period | No schema change; existing scheduled downgrades re-evaluated | Reproducing test H3 becomes: due downgrade creates invoice/order, no unpaid ACTIVE period; paid downgrade activates target plan | No ACTIVE period without paid or comp'd invoice; test passes | M | G-04 ledger (posting) |
| G-04 | Build `vrmhr_gl` schema: accounts, journals, lines, periods, source links; posting service hooked into payment/invoice/refund/offline/renewal; monthly recognition job; AR ageing query; settlement import + fee journals; period close; SaaS metrics (MRR/ARR/churn movement); CSV/Tally/Zoho export endpoints. | New `billing/ledger` package; `vrmhr_gl.*`; `scheduler` job; platform UI | New migration creates schema, seeds chart of accounts; backfill existing invoices/payments/credit notes into journals; deferred revenue from period starts/ends | Posting balance tests, recognition IT, ageing test, period-close test, export test, trial balance check for BillingIT sample data | Trial balance balances for every sample flow to the paise; deferred revenue roll-forward; revenue recognised monthly; exports open in Tally/Zoho | L | G-02, G-03, G-05 |
| G-05 | Add `billing_events` outbox + worker with retry/backoff/DLQ; scheduled reconcile job (15 min) covering payments, failures, refunds, settlements; replay endpoint; alerts on DLQ, mismatch, invalid webhook burst; reconcile dashboard. | `BillingService`, new event worker + job; `billing_events`, `billing_webhook_events` (add attempts/next_attempt/status), scheduler registration | Migration adds event table and columns; backfill webhook rows into events; failed rows queued | Tests: duplicate webhook, failed-then-retry, crash mid-processing then retry, scheduled reconcile completes captured order, dashboard refund sync, stale order expiry | Any captured payment activates within one reconcile interval without manual action; failed event retried and visible; no duplicate invoice/payment | L | G-01, G-04 |
| G-06 | Collect CA sign-off for rate/SAC/supplier details/state codes/prefix/retention; add state code table validation; GSTR-1/3B summary export; e-invoicing decision (IRN integration or documented exemption); credit note time-window check; document assumptions. | `BillingService`, `BillingSettingsService`, `V139` settings, new report endpoints; docs | Migration: seed state codes if absent; settings confirmation workflow | Export tests for GSTR-1/3B totals vs invoices/credit notes; place-of-supply validation tests | CA signs settings; export totals reconcile to ledger GST output; invalid state/GSTIN rejected | M | G-04 |
| G-07 | Route platform plan change/assign/request-approval through billing: require paid order (or explicit comp flag with reason + ledger entry) before ACTIVE; link invoice to history row. | `PlatformSubscriptionService`, `SubscriptionRequestService`; `tenant_subscriptions`, `billing_orders`, `tenant_subscription_history` | Add `change_source`/`comp_reason`; backfill existing manual changes as comp with audit note | Tests: manual change without payment blocked or creates invoice; comp recorded | No paid-plan ACTIVE period without invoice or audited comp | M | G-04 |
| G-08 | Define billable seat rule (e.g., ACTIVE + ON_NOTICE only); centralize headcount function used by usage, limits, downgrade guard; enforce on create, import, rehire/reactivate, restore; align branch counts. | `TenantSubscriptionService`, `EmployeeService`, `EmployeeImportService`, `EmployeeLifecycleService`, `EmployeeRestore` (if any), `PlatformSubscriptionService` | None | Tests: terminated employees excluded; rehire at limit blocked; import over limit rejected; downgrade guard uses same count | Limits use billable statuses consistently; all paths enforced | S | Open decision 2 |
| G-09 | Apply same quote/proration rules to offline payments; reject overlapping paid periods; unique (gateway, payment_reference) for offline; optional credit note for price difference. | `BillingService.recordOfflinePayment`; `billing_payments` unique index | Migration adds unique partial index on offline reference; handle duplicates | Offline upgrade IT: unused credit applied; duplicate reference rejected | Offline and online totals match for same change; no duplicate offline entry | S | G-02 |
| G-10 | Payment failed handler: record attempt, notify tenant, expose pay-again; dunning steps (day 0 fail, day 3/7 reminders) tied to period end; expire orders after 7 days. | `BillingService`, dunning job, notifications; `billing_payments`/new `billing_payment_attempts`, `billing_orders` | Migration adds attempts table and status columns | Tests: failed webhook creates notification and retry allowed; stale order expired; dunning messages at 7/3/1 days | Tenant always notified of failure; no order pending forever | M | G-05 |
| G-11 | Recurring billing decision: integrate Razorpay subscriptions/mandates with pre-debit notification and AFA, or keep manual renewal with scheduled reminders; store mandate id and status. | `RazorpayClient`, new mandate table, UI; `billing_mandates` | New migration if implemented | Mandate flow tests (stub), pre-debit notification test, failure/dunning link | Recurring charges succeed or fail with notification; rules documented by CA/legal | L | G-01, G-05, legal confirmation |
| G-12 | Add cancel-at-period-end flow (tenant + platform), final invoice/credit note option, stop reminders, close billing on offboarding, keep audit; exclude cancelled from MRR. | `BillingService`, `PlatformOffboardingService`, UI; `tenant_subscriptions.cancelled_at` existing, `billing_credit_notes` | Backfill none | Tests: cancel stops renewal, access ends at period end, credit note for unused days, offboarding closes billing | Cancel and offboarding produce complete, balanced records | M | G-04 |
| G-13 | Add plan price history/version effective date; quote/renewal uses effective price with agreed-price lock; MRR from subscription agreed price (store `subscription_price_paise`). | `SysSubscriptionPlan` history table, `TenantSubscription`; new `sys_plan_prices` | Migration creates price history with current prices effective today; backfill subscription price | Tests: price change does not alter running subscription; MRR reflects stored price | No surprise renewal price; MRR matches invoiced run-rate | M | G-04 |
| G-14 | Implement explicit cycle-change command/quote (immediate with proration or scheduled at end), with invoice-backed periods. | `BillingService.computeQuote`, order kind; `billing_orders` check constraint add `CYCLE_CHANGE` | Constraint update migration | Tests monthly→annual and annual→monthly mid-period | Quote and invoice totals correct; cycle change recorded in history | S | G-02 |
| G-15 | Order expiry + idempotency key on create; handle Razorpay create failure by marking order CANCELLED; add unique pending-order guard. | `BillingService.createOrder`, cleanup job; `billing_orders` add `idempotency_key`, `expires_at` | Migration adds columns and unique index | Tests: repeated create with same key returns same order; gateway failure closes order; expiry job cancels old orders | No orphan or duplicate pending orders | S | G-05 |
| G-16 | Use configured prefix for credit notes (separate `credit_note_prefix`), store PDF hash, structured state codes, email/portal delivery, billing contact. | `BillingService`, `BillingSettingsService`, `InvoicePdfRenderer`, DB; `billing_invoices` add `pdf_sha256` | Migration adds setting + column; backfill none | Tests for serial format, PDF hash stable, email logged | Documents consistent and retrievable after settings change | S | G-06 |
| G-17 | Idempotent gateway refunds with refund id and webhook sync; decide access effect; property tests for partial refund tax split. | `BillingService.refund`, `RazorpayClient`, webhook handler; `billing_credit_notes` add `gateway_refund_id`, `gateway_status` | Migration adds columns | Tests: repeated refund same request returns same result; dashboard refund webhook creates credit note; rounding tests | No double refund; gateway-DB status consistent | M | G-05 |
| G-18 | Webhook mode validation, body size cap, alert on invalid signature burst. | `BillingService.handleWebhook`, config | None | Tests cross-mode rejection, oversize rejection, alert logged | Cross-mode webhook rejected; alert raised | S | G-01 |
| G-19 | Confirm sellable features; implement entitlement checks for whatever is sold (API/report) or remove from pricing docs. | Catalog/UI, enforcement if sold | Possibly data update | Entitlement tests if implemented | Plan promise matches enforced access | S | Open decision 3 |
| G-20 | UI: scheduled change banner, failed/pending payment state + retry, dunning state, credit balance, mandate view; platform: event queue, AR/deferred/churn panels, alerts. | `TenantBillingPage.tsx`, `PlatformBillingPage.tsx`, API DTOs | None | Frontend unit tests + API contract tests | Tenant can see and fix payment problems without support; platform sees failures and money metrics | M | G-04, G-05 |
| G-21 | Billing alerts (webhook failures, DLQ, reconcile mismatch, job failure), webhook replay UI, backup/retention runbook for billing and ledger. | Ops/observability, docs, scheduler | None | Alert trigger tests, replay tests | Failures detected automatically and replayable; runbook signed off | S | G-05 |
| G-22 | Keep server-side amount checks and add ledger equality assertions (invoice total = payment + TDS; credit note ≤ invoice; ledger balances). | Tests and ledger service | None | Extend BillingIT with trial balance assertions | Every sample order/payment/invoice/credit note reconciles to the paise in DB and ledger | S | G-04 |

---

## 6. Delivery phases

### Phase 0 — Before go-live (blocking)
G-01, G-02, G-03, G-04 (minimum: postings for invoice/payment/credit note + deferred revenue + trial balance), G-05 (scheduled reconcile + retry/DLQ), G-06 (CA confirmations and settings; e-invoicing decision documented), G-22.
Rollback: feature flags `billing.live_enabled` (off returns to offline/test), new schema is additive; ledger backfill and event worker are idempotent and can be paused by disabling schedules; no destructive migration.

### Phase 1 — Shortly after go-live
G-07, G-08, G-09, G-10, G-12, G-13, G-14, G-15, G-20 (core tenant/platform states).
Rollback: keep old quote path behind a flag for one release; proration and downgrade changes reversible by flag; new tables additive; data fixes audited.

### Phase 2 — Later improvements
G-11 (recurring mandate), G-16, G-17, G-18, G-19, G-21, full Tally/Zoho export and period close UI, churn/MRR movement reports.
Rollback: mandate integration disabled by flag; export read-only; UI-only changes revert cleanly.

---

## 7. Open decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| 1 | Live payment enablement | (a) Enable `rzp_live_` with owner switch after CA sign-off; (b) stay offline-only and debit the "Razorpay" promise from docs/UI. | (a). Offline-only does not meet the real-time goal and adds manual work. |
| 2 | Who counts toward the employee limit | (a) All non-deleted records (today); (b) ACTIVE + ON_NOTICE; (c) ACTIVE only. | (b). Former/terminated staff should not consume a seat, but notice-period staff still use HR service. |
| 3 | Sold feature set / usage pricing | (a) Employee + branch caps only; (b) add metered API calls/reports; (c) seat-based per-employee pricing. | (a) for now and clean the catalog; revisit (c) with sales data. |
| 4 | Downgrade at period end | (a) Renew at downgraded plan (new invoice/payment required at period end); (b) downgrade immediately with credit note for unused days; (c) downgrade at period end without charge (today). | (a). Matches prepaid model and removes free-period risk. |
| 5 | Cycle change mid-period | (a) Allow only at period end; (b) allow immediate with proration. | (b) for upgrades, (a) for downgrades, using one proration engine. |
| 6 | Recurring billing | (a) Razorpay mandates/auto-debit; (b) manual renewal with reminders. | (b) for first release, (a) next. Mandates add RBI pre-debit/AFA complexity and need legal review. |
| 7 | Cancellation refund policy | (a) No refund, access until period end; (b) pro-rata credit note/refund for unused days. | (a) as default with (b) as approved goodwill via existing refund flow. |
| 8 | Price changes for existing tenants | (a) Grandfather until renewal; (b) apply at next renewal; (c) immediate. | (a) until current period end, then (b) with notice. |
| 9 | Comp / manual activation | (a) Disallow paid plan activation without invoice; (b) allow with mandatory reason and ledger comp entry. | (b). Sales comps are real; they must be auditable. |
| 10 | E-invoicing / GST returns | (a) Build IRN + GSTR exports now; (b) manual filing from improved CSV until turnover requires IRN; (c) integrate a GST filing provider. | CA confirms turnover/e-invoicing applicability; build GSTR-1/3B summary export now, IRN only if required. |
| 11 | Accounting system of record | (a) Build in-app ledger and export to Tally/Zoho; (b) post directly into Zoho Books/Tally as system of record. | (a) for SaaS metrics/reconciliation, with export to the accountant's tool. |

Unanswered business decisions recorded as assumptions: supplier GST rate 18%, SAC 998314, supplier state Karnataka (from test seeds, not confirmed); USD not supported; single currency INR; no partial payments except TDS netting; no coupons/add-ons.

---

## 8. Coverage

### Checked
- Phase 1 flows: signup/trial (`TenantSubscriptionService`, `SubscriptionEnforcementFilter`), purchase/quote/order/verify/webhook (`BillingService`, `BillingWebhookController`, `RazorpayClient`), offline payment, refund/credit note, reconciliation, renewal, upgrade, downgrade, cycle change, failed payment, grace/lock/reactivation, offboarding, GST register, MRR summary, migrations V36, V37, V112, V139, V141, billing/subscription/platform frontend modules, tests.
- Hypothesis 1 (only test keys): **Confirmed by code** (`BillingProperties.testModeConfigured/razorpayConfigured`, `StartupConfigValidator.assertBillingSafety`, `BillingSettingsService`). `rzp_live_` refused.
- Hypothesis 2 (annual→higher monthly zero charge): **Confirmed by reproducing test** (scratch IT, real Postgres 17): quote base 399,900, credit 399,900, total 0; order and payment 0 paise; invoice INV262700000003 total 0; plan PROFESSIONAL ACTIVE.
- Hypothesis 3 (scheduled downgrade free ACTIVE period): **Confirmed by reproducing test**: after due date, status ACTIVE, plan STARTER, period 2026-12-30 → 2027-01-30, payments unchanged (1 → 1).
- Hypothesis 4 (employee limit counts former employees): **Confirmed by code**: `countRows("vrmhr_emp.emp_employees")` filters only `is_deleted = FALSE`; statuses INACTIVE/TERMINATED/ON_NOTICE all consume seats; requireCapacity only on create + import; no check on rehire. Not run as an integration test.
- Hypothesis 5 (no accounting ledger): **Confirmed by code**: no accounting/journal/ledger tables in migrations or backend outside leave ledger; no accounting services.
- Amount/tax invariants in sample flows: **Verified by existing tests** (tax splits sum exactly, amount mismatch rejected, TDS net+tax=gross, renewal serials gapless, concurrent numbering unique, immutable invoices).
- Security: RLS forced on billing tables; tenant isolation and role matrix covered by `BillingIT`; secrets env-only and not returned to client (code + tests).

### Not checked / could not verify
- Live Razorpay keys (refused by design and rule forbids live keys): live order creation, live webhook delivery, real refunds, mandates — **Unverified**.
- Dashboard-initiated refunds/settlement reports from Razorpay: no integration exists — **Unverified**.
- Official GST/RBI/Razorpay rule pages: web search was unavailable on 2026-12-30, so GST rate/SAC, e-invoicing threshold, credit-note time limit, and RBI e-mandate/pre-debit rules are marked **Needs CA/legal confirmation**.
- Visual review of billing screens: not performed (UI tests only). No browser/responsive check.
- Production or `backups/`/`tmp/` data: not accessed, per rules.
- Backups, alerts and job-failure recovery in a deployed environment: not exercised (local code/test only).
- `EmployeeLifecycleService` rehire bypass of limits: verified by code reading only, not by test.

### Test results (run 2026-12-30, local, disposable Testcontainers Postgres 17)
- `frontend`: `npx vitest run src/modules/billing/TenantBillingPage.test.tsx src/modules/platform/PlatformBillingConsole.test.tsx` → **2 files, 7 tests passed**.
- `backend`: `mvn -Dtest=ScratchAuditIT,BillingPricingTest test` → **BUILD SUCCESS**, both reproducing tests passed (logs: `AUDIT_H2 base=399900 credit=399900 total=0`, `AUDIT_H3_ROW=... plan_code=STARTER, paymentsBefore=1 paymentsAfter=1`). `ScratchAuditIT.java` and its class file were removed.
- `backend`: `mvn -Dtest=BillingIT,BillingTestModeIT,BillingSimulationDisabledIT,SubscriptionEnforcementIT,SubscriptionPlanChangeIT test` → **22 tests, 0 failures, 0 errors, BUILD SUCCESS**.
- Not run: full backend test suite, full frontend test suite, Playwright/E2E, live gateway checks.

### Deliverable check
- Exactly one report file created: `docs/BILLING_ACCOUNTING_AUDIT.md`.
- No application code, migration, configuration or data changed; temporary test removed; git status clean.

---

## 9. Implementation status (2026-12-30)

All gaps G-01 to G-22 were implemented on branch `feat/billing-accounting-fixes` in six commits. Migrations are additive: V142 adds the billing/accounting foundation and seeds, V143 adds the `BILLING_RECONCILE` scheduled job. No applied migration was edited; V142 was extended before production apply. Issued invoices are never rewritten; refunds create credit notes and reversing journals.

### Gap status

| Gap | Status | What was built |
|---|---|---|
| G-01 | Fixed | DEMO is the default (`billing.mode=DEMO`). LIVE keys are accepted only when `BILLING_LIVE_ENABLED=true` and all legal fields are real confirmed values; dummy supplier values block LIVE. LIVE mode was not turned on. Billing settings and safe defaults are in V142 and `.env.example`. |
| G-02 | Fixed | Upgrade credit and charge use the same remaining window and target cycle. A paid upgrade cannot total zero, and cycle changes are scheduled at period end. |
| G-03 | Fixed | A downgrade takes effect only after a paid renewal for the target plan. No unpaid ACTIVE period is created. Over-limit downgrades are blocked. |
| G-04 | Fixed | In-app double-entry ledger (`vrmhr_gl`): chart of accounts, append-only journals and lines, revenue recognition, deferred revenue, AR ageing, cash position, MRR/ARR movement, settlement import, write-offs, period close, DEMO CSV export and repeatable backfill. |
| G-05 | Fixed | Billing outbox event queue with retry, dead-letter state, replay API and alerts. `BILLING_RECONCILE` runs every 15 minutes. Order idempotency, order expiry, refund idempotency API and dashboard refund webhook sync are included. |
| G-06 | Fixed | State-code lookup, GSTIN checksum (skipped only for the seeded DEMO supplier dummy), credit-note prefix and window, stored invoice PDF with SHA-256, GSTR-1 and GSTR-3B summary exports marked DEMO, and an e-invoicing provider interface with a disabled provider. Legal values remain DEMO placeholders. |
| G-07 | Fixed | Comp or manual paid-plan assignment requires a reason and end date, writes an audited zero-value comp order and memo journal, and creates no revenue or tax invoice. |
| G-08 | Fixed | Employee limit counts currently employed staff (ACTIVE and ON_NOTICE, including probation and leave) and excludes INACTIVE, TERMINATED and deleted records. It is enforced on create, import, rehire/reactivate and restore, and on the downgrade guard. |
| G-09 | Fixed | Offline payment uses the same proration and downgrade rules as online payment. Bank reference is unique to prevent duplicate entry. |
| G-10 | Fixed | Failed payment writes an attempt, audits and notifies the tenant. Dunning reminders run at day 1, 3 and 7 with notification and audit records. |
| G-11 | Deferred by rule | Approved rule: manual renewal with reminders first. Automatic mandate or auto-debit is not built; the Razorpay mandate work needs RBI pre-debit and AFA review. |
| G-12 | Fixed | Tenant and platform cancellation schedule cancellation at period end with a reason. No automatic refund applies; goodwill refunds use credit notes. Offboarding closes the subscription as CANCELLED with reason and audit. |
| G-13 | Fixed | Plan price changes insert a versioned row with notice days and effective date. Existing subscriptions keep the old price until period end. Tenants get a price-change notice and audit. MRR uses the stored subscription value. |
| G-14 | Fixed | Cycle changes are scheduled at period end and charged on renewal. Upgrades stay immediate and pro-rated. |
| G-15 | Fixed | Order creation supports an idempotency key and replays the same order. Stale PENDING orders are expired by the billing job. Gateway failures are audited and do not activate anything. |
| G-16 | Fixed | Configurable credit-note prefix, structured billing profile with state code and billing email, stored immutable invoice PDF with hash, and invoice email endpoints for tenant and platform. |
| G-17 | Fixed | Refund API is idempotent and stores the gateway refund id when Razorpay is configured. Refund webhook events sync status. Refund never edits the issued invoice; a credit note reverses it. |
| G-18 | Fixed | Webhook processing rejects a mode mismatch, caps payload size at 256 KB, and raises an alert after an invalid-signature burst. Signature HMAC and dedupe remain in place. |
| G-19 | Fixed | Only employee and branch limits are sold in plans. Other feature codes are rejected with `FEATURE_NOT_SOLD`. No usage pricing or metering was added. |
| G-20 | Fixed | Tenant screen shows scheduled plan or cycle change, cancellation at period end, dunning stage, failed payment attempts, billing email, invoice email and ledger summary. Platform screen shows ledger, billing alerts, event queue with replay, failed attempts, GSTR exports, e-invoicing status, cancellation and step-up actions. UI was not visually reviewed in a browser. |
| G-21 | Fixed | Billing alerts, event replay and on-demand processing, scheduled reconcile, step-up guards, role checks, and a billing backup/retention/replay runbook in `docs/OPERATIONS.md`. Backup and restore were not executed in a deployed environment. |
| G-22 | Fixed | Ledger postings keep trial balance equal to the paise (`balanced=true`, `differencePaise=0`). DEMO and LIVE books are separate and never mix. The journey test checks the balanced trial balance and an empty LIVE book. |

### Test evidence

- New end-to-end journey: `BillingJourneyIT` — 1 test passed. Covers trial, purchase, failed payment attempt, upgrade, renewal, downgrade, offline TDS, refund with credit note, period-end cancellation, revenue recognition, month close, balanced trial balance to the paise, empty LIVE book and tenant isolation.
- Billing suites passed: `BillingIT` (9), `BillingTestModeIT` (4), `BillingSimulationDisabledIT` (1), `BillingRevenueLeakIT` (5), `BillingLedgerIT` (1), `BillingPaymentsIT` (4), `BillingTaxDocumentsIT` (1), `BillingLifecycleIT` (4), `SubscriptionPlanChangeIT` (6).
- Migration coverage: `EmptyUpgradeIT` migrates an empty database to V143. `V83UpgradeIT` migrates an existing-style V83 database with seeded tenant, user and employee rows to V143 without data loss. `AuditActionUpgradeIT` and `DuplicateEmailUpgradeIT` also reach V143.
- Guard tests updated and passing: `MigrationHeadDocsTest`, `MigrationConstraintGuardTest`, `EnvironmentTemplateGuardTest`, `PersonalDataClassificationTest`, `HealthEndpointIT`, `SchedulerTenantIsolationIT`, `OpenApiContractIT`.
- Frontend: full `npm test -- --run` passed — 97 test files, 423 tests. `npm run build` passed.
- Backend full suite: first full run had 562 tests and 8 failures (migration-head expectations, one env template entry, one schema count, one privacy classification, one job count and two year-boundary leave test dates). All causes were fixed. Final full run: `mvn test` passed — 562 tests, 0 failures, 0 errors, 8 skipped, BUILD SUCCESS (45 min, local Testcontainers Postgres 17).
- Not run: live Razorpay keys or live webhook delivery, deployed backup and restore, browser or responsive visual review, GST portal filing, mandate/auto-debit.

### What a CA or lawyer must confirm before LIVE

- GST rate, SAC 998314, place-of-supply and state-code handling, credit-note time window, and invoice/credit-note wording and signatory.
- Real supplier legal name, address, GSTIN, CIN, state, bank details and whether tax invoices are allowed under the chosen registration.
- E-invoicing applicability and IRN provider, GSTR-1/3B fields and filing process, and retention periods for invoices, credit notes, journals, audit events and backups.
- Whether DEMO accounting entries and reports match the accountant's chart of accounts and Tally/Zoho export needs.
- RBI e-mandate, pre-debit notification and AFA requirements if automatic renewal is added later.
- Contract terms for cancellation, no-refund default, goodwill refunds, price-change notice and comp grants.

### Rule compliance

- `billing.mode=LIVE` was never enabled. All tests use DEMO, simulation or test keys only.
- No `.env`, production dump or live key was read. All database tests used disposable Testcontainers Postgres 17 with synthetic data.
- Issued invoices are immutable; corrections use credit notes and reversing journals.
- Existing tests were changed only where a new approved rule changed behaviour: migration head V141 to V143, job count 14 to 15 for `BILLING_RECONCILE`, privacy classification of new tables, schema count 13 to 14 for `vrmhr_gl`, the new env variable, and two year-boundary leave test date choices.
