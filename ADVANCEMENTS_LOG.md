# FastCC QR — Advancements & Change Traceability Log

Permanent engineering record of production milestones, feature advancements, database migrations, regression risk areas, and verification checks for **FastCC QR (`https://qrfast.cc`)**.

---

## Baseline Production Milestones

| Commit | Milestone | Notes |
| :--- | :--- | :--- |
| `fd96554` | Core QR, SOP & Frontline Worker Baseline | Initial operational QR studio, `/q/[id]` worker scan, and Supabase schema (`001`–`006`). |
| `9558601` | Plan Gating, Razorpay Billing & Audit Exports | `PLAN_SPECS` (Pro A4 bulk print, Pro CSV, Free 5-log Audit PDF cap) and Razorpay verification. |
| `3275757` | SEO & Proxy Canonical Lock | Excluded `sitemap.xml` / `robots.txt` from `src/proxy.ts`, locked `qrfast.cc` canonicals, added JSON-LD. |

---

## Entry Template

```markdown
### [TASK-XX] — <Title>
- **Date**: YYYY-MM-DD
- **Commit Hash**: `<hash or pending>`
- **Files Modified / Created**:
  - `path/to/file`
- **DB Migrations**: `supabase/migrations/XXX_name.sql` (or `None`)
- **Regression Risk Areas**:
  - <Risk 1 & mitigation>
- **Verification Checklist**:
  - [ ] `npx tsc --noEmit`
  - [x] `npm run lint`
  - [ ] `npm run build -- --webpack`
  - [ ] Manual QA
```

---

## Phase A: Anti-Manipulation & Trust Advancements

### [TASK-01] — Zero-Friction 4-Digit Staff PIN & 30-Day Device Session
- **Date**: 2026-12-03
- **Commit Hash**: `e3b85c0` (hardened in follow-up fix)
- **Files Modified / Created**:
  - `supabase/migrations/007_staff_pin_and_photo_hash.sql`
  - `src/types/database.ts`, `src/types/qr.ts`
  - `src/lib/worker-session.ts`
  - `src/app/api/worker/verify-pin/route.ts`
  - `src/app/api/worker/submit-inspection/route.ts`
  - `src/app/api/staff-pins/route.ts`
  - `src/app/q/[id]/page.tsx`
  - `src/components/WorkerScanClient.tsx`
  - `src/components/StaffAccessPanel.tsx`
  - `src/components/DashboardClient.tsx`
  - `src/lib/worker-i18n.ts`
- **DB Migrations**: `supabase/migrations/007_staff_pin_and_photo_hash.sql` (`workspace_settings`, `staff_pins`, `pin_verification_attempts`, `get_qr_pin_requirement` RPC, tightened `inspection_logs` insert RLS).
- **Regression Risk Areas**:
  - **Guest / Unlocked QRs**: `require_staff_pin` defaults to `false`; guest QRs (`user_id IS NULL`) and unlocked owner QRs remain zero-friction.
  - **Direct REST Bypass**: `inspection_logs` RLS blocks direct `anon` inserts when `require_staff_pin = true`; submissions must pass signed `HttpOnly` cookie verification in `/api/worker/submit-inspection`.
  - **PIN Exposure & Brute Force**: Salted `scrypt` hashes only (zero `anon` policies on `staff_pins`), 5 failed attempts -> 15-minute lockout (`429`), 1-click session revocation via `pin_version`.
  - **5-Language Worker UI**: Added `en`, `hi`, `te`, `mr`, `ta` translations in `worker-i18n.ts`.

### [TASK-02] — "GPS Map Camera" Geotagged Photo Card + Duplicate Image Hash
- **Date**: 2026-12-02
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `src/app/api/geo/map-tile/route.ts`
  - `src/app/api/geo/reverse/route.ts`
  - `src/lib/photo-watermark.ts`
  - `src/app/api/worker/submit-inspection/route.ts`
  - `src/components/WorkerScanClient.tsx`
  - `src/components/DashboardClient.tsx`
  - `src/lib/audit-report-export.ts`
- **DB Migrations**: `supabase/migrations/007_staff_pin_and_photo_hash.sql` (`inspection_logs.photo_hash`, `inspection_logs.is_duplicate_photo`, `inspection_logs.verified_staff_id`).
- **Regression Risk Areas**:
  - **Canvas CORS Tainting**: Map tiles are fetched through same-origin `/api/geo/map-tile` with a vector geo-grid fallback so `canvas.toBlob()` never throws `SecurityError`.
  - **Mobile Memory Limits**: Downscaled to `1440px` max width (`0.82` JPEG), `ImageBitmap` closed and canvas zeroed in `finally`.
  - **Geolocation / Reverse-Geocode Latency**: 4s GPS timeout and 2.5s proxy timeouts with immediate coordinate-only fallback.

### [TASK-03] — Permanent `ADVANCEMENTS_LOG.md` Record System
- **Date**: 2026-12-02
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `ADVANCEMENTS_LOG.md`
- **DB Migrations**: None
- **Regression Risk Areas**: Documentation-only.

---

## Phase C: Agent-Ready Post-Audit Ops

### [TASK-05] — Workspace REST API (`/api/v1/*`), Transactional Outbox Webhooks + DLQ, and Streamable HTTP MCP Server (`/api/mcp`)
- **Date**: 2026-12-03
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `supabase/migrations/008_agent_ops_api_webhooks.sql`
  - `src/types/database.ts`, `src/types/qr.ts`
  - `src/lib/billing/constants.ts`, `src/proxy.ts`, `.env.example`
  - `src/lib/ssrf-guard.ts`
  - `src/lib/agent-ops/constants.ts`, `src/lib/agent-ops/crypto.ts`, `src/lib/agent-ops/auth.ts`, `src/lib/agent-ops/dashboard-auth.ts`, `src/lib/agent-ops/workspace-service.ts`, `src/lib/agent-ops/webhook-dispatcher.ts`
  - `src/lib/mcp/server.ts`, `src/app/api/mcp/route.ts`
  - `src/app/api/v1/assets/route.ts`, `src/app/api/v1/inspections/route.ts`, `src/app/api/v1/health/route.ts`
  - `src/app/api/internal/webhooks/sweep/route.ts`
  - `src/app/api/agent-ops/keys/route.ts`, `src/app/api/agent-ops/webhooks/route.ts`, `src/app/api/agent-ops/webhooks/[id]/test/route.ts`, `src/app/api/agent-ops/webhooks/[id]/rotate-secret/route.ts`, `src/app/api/agent-ops/deliveries/route.ts`, `src/app/api/agent-ops/deliveries/[id]/replay/route.ts`
  - `src/app/api/worker/submit-inspection/route.ts`
  - `src/components/AgentOpsPanel.tsx`, `src/components/DashboardClient.tsx`, `src/components/PricingClient.tsx`, `src/app/globals.css`
  - `scripts/run-agent-ops-evals.mjs`, `scripts/eval-agent-ops.ts`
- **DB Migrations**: `supabase/migrations/008_agent_ops_api_webhooks.sql` (`workspace_api_keys`, `webhook_endpoints`, `webhook_deliveries`, `api_rate_limits`, atomic `enqueue_inspection_webhook_events` trigger, `claim_webhook_deliveries` `FOR UPDATE OF d SKIP LOCKED` RPC, `record_webhook_delivery_result` RPC, `prepare_webhook_delivery_replay` RPC, `check_workspace_api_rate_limit` RPC).
- **Environment Variables**:
  - Optional: `WEBHOOK_ENCRYPTION_KEY` (32-byte key / passphrase for AES-256-GCM encryption of `webhook_endpoints.signing_secret`; falls back to SHA-256 derived key from `SUPABASE_SERVICE_ROLE_KEY`).
  - Optional: `CRON_SECRET` (Bearer token protecting `/api/internal/webhooks/sweep` for external retry sweeps).
- **Regression Risk Areas**:
  - **Frontline Worker Latency (`/q/[id]` & `/api/worker/submit-inspection`)**: Outbox enqueue runs atomically in Postgres `AFTER INSERT` trigger (`trg_inspection_logs_z_enqueue_webhooks`) and outbound HTTP dispatch runs inside Next.js `after()` with a 5s timeout + 16KB body cap, keeping worker `200 OK` responses unaffected even if all webhook targets are offline or `008` is not yet applied.
  - **SSRF & DNS Rebinding**: `src/lib/ssrf-guard.ts` enforces HTTPS in production, blocks loopback/private/link-local/metadata/CGNAT/ULA/IPv4-mapped IPv6 ranges and `qrfast.cc` self-loops, injects socket-level `lookup` verification, and rejects `3xx` redirects.
  - **Plan Gating & Scope Isolation**: Pro (`60 req/min`, 5 keys, 5 webhooks) and Business (`240 req/min`, 20 keys, 20 webhooks) enforced via `resolveEffectivePlan()`; read-only API keys cannot call `POST /api/v1/assets` or `create_qr_asset`; all queries strictly filter by authenticated `ownerId`.
  - **Vercel Hobby Compatibility**: No `vercel.json` 1-minute cron added; retries are drained via `after()`, Dashboard opportunistic `?flush=1`, 1-click DLQ replay, or external cron hitting `/api/internal/webhooks/sweep`.
- **Verification Checklist**:
  - [x] `node scripts/run-agent-ops-evals.mjs` (5/5 passed)
  - [x] `npx tsc --noEmit` (exit 0)
  - [x] `npm run lint`
  - [x] `npm run build -- --webpack` (exit 0)

---

## Phase D: Injection Moulding IPQC

### [TASK-06A] — IPQC Sprint 1: Additive DB Schema, 2-Hourly Schedule + Production Pause Toggle, and IPQC Product Master Setup
- **Date**: 2026-12-19
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `supabase/migrations/010_ipqc_moulding_inspection.sql` (numbered `010` after existing `009_security_hardening.sql`)
  - `src/types/database.ts`, `src/types/qr.ts`, `src/lib/qr-utils.ts`
  - `src/lib/inspection-schedule.ts`, `src/lib/mcp/server.ts`, `src/components/WorkerScanClient.tsx`
  - `src/lib/ipqc-schema.ts`, `src/lib/industry-templates.ts`
  - `src/components/HomeWorkbench.tsx`, `src/components/StudioClient.tsx`, `src/components/DashboardClient.tsx`
  - `src/components/CookieConsentBanner.tsx` (SSR hydration lint fix via `useSyncExternalStore`)
  - `scripts/eval-ipqc-sprint1.ts`, `scripts/run-ipqc-sprint1-evals.mjs`
- **DB Migrations**: `supabase/migrations/010_ipqc_moulding_inspection.sql` (nullable `report_no`, `batch_lot_no`, `disposition`, `ipqc_payload`, `approved_by_name`, `approved_signature_data`, `approved_at` on `public.inspection_logs`, `(qr_code_id, batch_lot_no)` & `(qr_code_id, created_at desc)` indexes, and owner-only `UPDATE` RLS policy on `public.inspection_logs`).
- **Regression Risk Areas**:
  - **Legacy QR Flows & RLS**: All new `inspection_logs` columns are nullable and IPQC UI activates strictly when `config_json.qc_mode === 'ipqc'`; existing `INSERT`/`SELECT`/`DELETE` RLS on `inspection_logs` and all standard/URL/SOP/Video-SOP/Paper-Form flows remain untouched.
  - **2-Hourly Overdue Alerts on Idle Moulds**: `config_json.production_paused = true` short-circuits `getScheduleStatus` to `{ isOverdue: false, isPaused: true, label: 'Paused' }`, preventing false overdue alerts in Dashboard and Agent Ops health summaries.
  - **Master Sample Photo Storage**: Uploaded under `${short_code}/master-sample-...` inside the existing `inspection-photos` bucket (5 MiB limit, JPEG/PNG/WebP), ensuring automatic cleanup on account deletion in `/api/account`.
- **Verification Checklist**:
  - [x] `node scripts/run-ipqc-sprint1-evals.mjs` (6/6 passed)
  - [x] `node scripts/run-agent-ops-evals.mjs` (5/5 passed)
  - [x] `npx tsc --noEmit` (exit 0)
  - [x] `npm run lint` (0 errors)
  - [x] `npx next build --webpack` (exit 0)

### [TASK-06B] — IPQC Sprint 2: Mobile 2-Hourly IPQC Scan Experience (`/q/[id]`) & Backend Submission Pipeline
- **Date**: 2026-12-19
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `src/lib/ipqc-schema.ts` (`IpqcSubmissionPayload`, `generateIpqcReportNo`, `mapDispositionToEquipmentStatus`, `sanitizeIpqcPayload`, `evaluateWeightTolerance`)
  - `src/lib/whatsapp.ts` (`buildIpqcWhatsAppAlertUrl`)
  - `src/lib/qr-utils.ts` (exported shared `uploadInspectionPhoto`)
  - `src/lib/worker-i18n.ts` (IPQC strings across EN, हिन्दी, తెలుగు, मराठी, தமிழ்)
  - `src/app/api/worker/submit-inspection/route.ts` (IPQC payload validation, server-side `calculateIpqcSummary` recomputation, `report_no` auto-generation, disposition-to-status mapping, and `inspection_logs` persistence with missing-column fallback)
  - `src/components/IpqcScanForm.tsx` (375px+ mobile-first 8-section IPQC scan form, collapsible master specs / dimensions / fitment accordions, 1-tap Mark All OK, inline defect breakdown bar chart, Master vs Live GPS-stamped photo comparison, Checked-By signature, and WhatsApp Hold/Rejected escalation)
  - `src/components/WorkerScanClient.tsx` (strict `isIpqcConfig(record.config_json)` opt-in branch preserving Staff PIN gate and leaving all legacy flows untouched)
  - `scripts/eval-ipqc-sprint2.ts`, `scripts/run-ipqc-sprint2-evals.mjs`
- **DB Migrations**: None (uses Sprint 1 `010_ipqc_moulding_inspection.sql`)
- **Regression Risk Areas**:
  - **Opt-In Isolation**: `IpqcScanForm` renders strictly when `isIpqcConfig(record.config_json)` is `true` and the Staff PIN gate is unlocked; legacy `url`, `file`, `video_sop`, `paper_form`, and `sop` QRs follow the exact pre-existing `WorkerScanClient` path.
  - **Security & Ops Pipelines**: IPQC reports submit through `/api/worker/submit-inspection`, preserving 4-digit Staff PIN cookie enforcement, `photo-watermark.ts` GPS stamping, raw SHA-256 `photo_hash` duplicate detection, and `after()` Phase C webhook dispatch (`inspection.failed` triggered via `hold`/`rejected` mapping).
  - **Untrusted Numeric/JSON Inputs**: `sanitizeIpqcPayload` normalizes negative, `NaN`, `Infinity`, and `rejected > inspected` values server-side before persistence.
- **Verification Checklist**:
  - [x] `node scripts/run-ipqc-sprint2-evals.mjs` (5/5 passed)
  - [x] `node scripts/run-ipqc-sprint1-evals.mjs` (6/6 passed)
  - [x] `node scripts/run-agent-ops-evals.mjs` (5/5 passed)
  - [x] `npx tsc --noEmit` (exit 0)
  - [x] `npm run lint` (0 errors)
  - [x] `npx next build --webpack` (exit 0)

### [TASK-06C] — IPQC Sprint 3: 2nd-Tier QA Approval, Batch/Lot Tracking, and 2-Mode SMART QC PDF Reports
- **Date**: 2026-12-20
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `src/app/api/inspections/approve/route.ts` (authenticated `POST` route verifying `auth.uid()` ownership of parent `qr_codes.user_id`, persisting `approved_by_name`, `approved_signature_data`, `approved_at`, `disposition`, `reinspection_result`, and syncing `qr_codes.current_status`)
  - `src/lib/ipqc-report-pdf.ts` (`exportInternalIpqcPdf` 2-page SMART QC layout with vector defect bar chart, `exportCustomerIpqcPdf` buyer-safe redacted certificate via `buildCustomerSafeIpqcView`, and `exportBatchIpqcPdf` consolidated lot report via `aggregateBatchIpqcLogs`)
  - `src/components/IpqcApprovalModal.tsx` (2nd-tier QA review & Hold-release modal with defects, dimensions, fitment, Master vs Actual photo comparison, `SignaturePad`, and disposition sync)
  - `src/components/DashboardClient.tsx` (Batch/Lot & Disposition filters, IPQC badges, row-level `Review & Approve`/`Release Hold`, `Internal QC PDF`, `Customer PDF`, and batch-level consolidated PDF export bar)
  - `scripts/eval-ipqc-sprint3.ts`, `scripts/run-ipqc-sprint3-evals.mjs`
- **DB Migrations**: None (uses Sprint 1 `010_ipqc_moulding_inspection.sql`)
- **Regression Risk Areas**:
  - **Legacy QR & Export Isolation**: Legacy `url`, `file`, `video_sop`, `paper_form`, and `sop` QRs and `exportAuditReportPdf` / `exportAuditReportCsv` remain untouched; IPQC filters and row actions render strictly for IPQC logs.
  - **Cross-Tenant Approval Security**: `/api/inspections/approve` requires `supabase.auth.getUser()` (`401` if unauthenticated) and explicitly verifies `parentQr.user_id === user.id` (`403`/`404` otherwise).
  - **Buyer Export Redaction & Plan Watermark**: `buildCustomerSafeIpqcView` strips internal remarks, `held_qty`, internal worker notes, and `is_duplicate_photo` flags; `'free'` plan shows subtle `"Powered by FastCC QR"` footer while `'pro'`/`'business'` outputs are completely unbranded.
- **Verification Checklist**:
  - [x] `node scripts/run-ipqc-sprint3-evals.mjs` (3/3 passed)
  - [x] `node scripts/run-ipqc-sprint2-evals.mjs` (5/5 passed)
  - [x] `node scripts/run-ipqc-sprint1-evals.mjs` (6/6 passed)
  - [x] `node scripts/run-agent-ops-evals.mjs` (5/5 passed)
  - [x] `npx tsc --noEmit` (exit 0)
  - [x] `npm run lint` (0 errors)
  - [x] `npx next build --webpack` (exit 0)

---

## Phase E: Codex Handoff Integration & Hardening

### [TASK-07] — Codex Security/Privacy/Billing/Legal/Copy Handoff Integration + IPQC Compatibility & Concurrency Safeguards
- **Date**: 2026-12-19
- **Branch / Base**: `integration/codex-handoff-47402eb` (branched from `47402eb`, isolated worktree `E:\FastCC-integration-47402eb`; `main` untouched)
- **Integrated Workstreams (65 paths from Codex handoff + integration fixes)**:
  - `01-inspection`: Fail-closed `inspectionAccess`, private `inspection-proofs-v2` bucket (`011_inspection_proofs.sql`), server-mediated multipart photo upload & SHA-256 fingerprinting, owner-scoped `/api/inspection-photo/[id]`, redacted exports/webhooks/REST/MCP/WhatsApp alerts, guest cloud photo disabled, retriable deletion, account export pagination.
  - `02-billing`: **Reverted to `main` (`47402eb`) per founder instruction** (live Razorpay payment/subscription setup left 100% untouched; `012_captured_pass.sql` excluded).
  - `03-legal`: Unpublished DPDP & counsel-review drafts under `docs/legal/` (held pending founder entity confirmation and Indian technology counsel review).
  - `03-copy` & `04-workflow`: Marketing/competitor claim corrections (Clappia guest submissions, SOPX pricing), synthetic `ForkliftWalkthrough` on `/how-it-works` and `/templates/forklift-pre-shift-safety-mechanical-check`, updated `robots.ts`, `llms.txt`, `llms-full.txt`.
  - `05-evidence`: Release/cutover runbooks (`docs/RELEASE.md`, `docs/inspection.md`, `docs/billing.md`) and automated regression suites.
- **Conflicts Resolved & IPQC Compatibility Fixes**:
  - `src/app/api/worker/submit-inspection/route.ts`: Merged fail-closed `inspectionAccess`, multipart private upload, strict client `photoUrl`/`photoHash` rejection, `reference` reconciliation UUID, and full IPQC payload sanitization/mapping (`batch_lot_no`, `disposition`, `report_no`, `ipqc_payload`).
  - `src/components/WorkerScanClient.tsx` & `src/components/IpqcScanForm.tsx`: Propagated `allowPhoto`, migrated IPQC submissions to `multipart/form-data`, removed silent `savedLocally` fallback on online errors, removed legacy `uploadInspectionPhoto` and WhatsApp `photoUrl` leaks, preserved `isIpqcMode` and `production_paused`.
  - `src/lib/inspection-access.ts`: Updated `workerConfig` to preserve sanitized IPQC config (`qc_mode`, `production_paused`, `ipqc_specs`, `ipqc_dimensions`, `ipqc_fitments`, `ipqc_visual_defects`) while stripping private fields (`manager_whatsapp`, `user_id`, etc.) and redacting locked QRs.
  - `src/app/api/qr/[id]/master-sample/route.ts` & `src/components/StudioClient.tsx`: Replaced direct browser uploads to deprecated public `inspection-photos` bucket with server-mediated private storage under `inspection-proofs-v2/{owner}/{qrId}/master-sample/{fileId}` (authorized for workspace owner or valid worker session).
  - `src/lib/whatsapp.ts`: Removed `photoUrl` from `buildIpqcWhatsAppAlertUrl` to match `buildFaultyWhatsAppAlertUrl`.
  - `src/types/database.ts`, `src/lib/qr-utils.ts`, `src/components/CookieConsentBanner.tsx`: Kept all 7 IPQC columns + added `verified_pin_version` and `deletion_started_at`, removed unused `uploadInspectionPhoto`, and kept clean `useSyncExternalStore` hydration fix.
- **Additional Engineering Safeguards (`013_integration_safeguards.sql`)**:
  - Added `workspace_settings.deletion_started_at` write-fence checked by `check_worker_log()` and `prevent_qr_write_during_deletion()` triggers under `FOR SHARE` lock; `DELETE /api/account` fences writes and bumps `pin_version` before draining storage and cleans `billing_verify:${user.id}:%` buckets.
  - Added `DELETE /api/qr/[id]` (`DashboardClient.tsx`) to drain unambiguous `inspection-proofs-v2/{owner}/{qrId}` before deleting individual QR rows (leaving legacy `inspection-photos` objects untouched).
  - Added `docs/sql/pre_cutover_011_backfill.sql` to safely initialize `workspace_settings` for existing QR owners before `011` cutover.
- **DB Migrations**: `010_ipqc_moulding_inspection.sql`, `011_inspection_proofs.sql`, `013_integration_safeguards.sql` (synthetic chain `001`–`011` + `013` verified in PGlite; **NOT applied to production**).
- **Verification Checklist**:
  - [x] `node --test scripts/eval-inspection.mjs` (14/14 passed)
  - [x] `node scripts/eval-inspection-db.mjs` (1/1 passed)
  - [x] `node scripts/eval-release-db.mjs` (`001`–`011` + `013` chain + integration assertions passed)
  - [x] `node scripts/run-agent-ops-evals.mjs` (5/5 passed)
  - [x] `node scripts/run-ipqc-sprint1-evals.mjs` (6/6 passed)
  - [x] `node scripts/run-ipqc-sprint2-evals.mjs` (5/5 passed)
  - [x] `npx tsc --noEmit --incremental false` (exit 0)
  - [x] `npm run lint` (0 errors, 1 pre-existing `DashboardClient` warning)
  - [x] `npm run build` (exit 0, 154/154 pages)

---

### [TASK-06D] — Full End-to-End QA Stress Test & Zero-Regression Audit
- **Date**: 2026-12-20
- **Commit Hash**: `pending`
- **Target**: Isolated local Next.js server (`http://127.0.0.1:3011`) + live Supabase DB (`010`–`013` applied) + Browser Subagent (`375x812` & `1280x800`) + API security probes.
- **Bugs Found & Fixed**:
  1. `/dashboard` hydration mismatch caused by SSR-vs-client `window.location.origin` in `src/components/AgentOpsPanel.tsx` and locale-formatted date/time nodes in `src/components/DashboardClient.tsx`. Fixed via `useSyncExternalStore` for `clientOrigin` and `suppressHydrationWarning` on locale date/time cells.
  2. `375x812` mobile horizontal overflow caused by full-width desktop links in `src/components/Navbar.tsx` / `src/components/NavbarAuthControls.tsx`, un-wrapped `Audit Range` group in `src/components/DashboardClient.tsx`, and missing `overflow-x-clip` on `src/app/layout.tsx`. Fixed and re-verified (`0px` horizontal overflow across `/dashboard`, `/studio/[id]`, and `/q/[id]`).
  3. Negative number input UX in `src/components/IpqcScanForm.tsx` allowed `-3` to display in `#ipqc-rejected-pcs` before clamping in math summary; added immediate input-level negative clamping (`"0"`) on `#ipqc-inspected-pcs`, `#ipqc-rejected-pcs`, and `#ipqc-held-qty`.
- **8-Situation QA Verdict Table**:

| # | Situation | Verdict | Verified Evidence |
| :--- | :--- | :--- | :--- |
| 1 | Legacy Zero-Regression (URL QR, SOP 5-lang, CSV Import, A4 Print, 3-Tab Studio) | **PASS** | Created legacy URL QR, verified 3 Studio tabs, `/q/demo` EN/HI switch, CSV Import & A4 Bulk Print modals with 0 IPQC leakage & 0 console errors. |
| 2 | 2-Hourly Schedule, Product Master & Idle Mould Pause Toggle | **PASS** | Created IPQC QR, updated specs & uploaded Master Sample photo in `/studio/[id]` (reloaded & persisted HTTP `200`), toggled Running/Paused on `/dashboard` & `/q/[id]`. |
| 3 | Shop-Floor Extreme Inputs & Math Safety | **FIXED & PASS** | Tested `0/5` -> `0%` (no `NaN`), clamped `-3` -> `0` on input, verified `18/20` (`10%`) live bar chart, 12 visual defects (`OK`/`NG`/`N/A`), and custom `S1/S2/S3` cavity row. |
| 4 | Master Sample vs. Live GPS Photo & Anti-Fraud Duplicate Guard | **PASS** | Side-by-side Master vs GPS-stamped live photo with 0 canvas `SecurityError`; duplicate upload flagged `isDuplicatePhoto: true` in DB, Dashboard badge, Internal PDF, and stripped from Customer PDF. |
| 5 | Staff PIN Lockout & Anonymous API Boundary | **PASS** | PIN-less IPQC POST returned `401 (pinRequired: true)`; valid PIN set `HttpOnly` cookie & allowed repeat 2-hourly `200` submissions; 5 wrong PINs triggered `429` lockout. |
| 6 | Hold Disposition → 2nd-Tier QA Approval & Cross-Tenant Security | **PASS** | Hold submission set QR to `maintenance` + formatted WhatsApp alert (`LOT-QA-06D`, `10%`, `15 pcs`); `/api/inspections/approve` returned `401` anon & `404` cross-tenant; `IpqcApprovalModal` released Hold -> `ok` + `Approved by Rajesh QA Head` persisted. |
| 7 | 2-Mode & Batch Consolidated SMART QC PDF Integrity | **PASS** | Browser downloaded Internal (`48 KB`), Customer (`24 KB`), Batch Internal (`16 KB`), and Batch Customer (`16 KB`) PDFs cleanly; Sprint 3 evals verified 2-page layout, redaction, and `free` vs `pro` footer gating. |
| 8 | 375px Shop-Floor Mobile Viewport & Console Health | **FIXED & PASS** | Re-verified `/dashboard`, `/studio/[id]`, and `/q/[id]` at `375x812`: `>= 48px` tap targets, `0px` horizontal overflow (`header.x = 0`), `0` console/hydration errors, and `0` HTTP `5xx` responses. |

- **Cleanup & Final Verification**:
  - Deleted all temporary QA auth users, QRs, inspection logs, staff PINs, and storage proofs; stopped isolated server on `:3011`.
  - [x] `node scripts/run-ipqc-sprint1-evals.mjs` (6/6 passed)
  - [x] `node scripts/run-ipqc-sprint2-evals.mjs` (5/5 passed)
  - [x] `node scripts/run-ipqc-sprint3-evals.mjs` (3/3 passed)
  - [x] `node scripts/run-agent-ops-evals.mjs` (5/5 passed)
  - [x] `npx tsc --noEmit` (exit 0)
  - [x] `npm run lint` (0 errors)
  - [x] `npx next build --webpack` (exit 0)


---

### [TASK-06C-2] — Multi-Product Machine QR Switcher & Custom Inspection Schedules
- **Date**: 2026-12-20
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `supabase/migrations/011_product_library_and_ai_memory.sql`
  - `src/types/database.ts`, `src/types/qr.ts`, `src/lib/qr-utils.ts`
  - `src/lib/inspection-schedule.ts`, `src/lib/ipqc-schema.ts`, `src/lib/industry-templates.ts`, `src/lib/mcp/server.ts`
  - `src/app/api/ipqc/products/route.ts`, `src/app/api/ipqc/products/[id]/route.ts`
  - `src/app/q/[id]/page.tsx`, `src/components/WorkerScanClient.tsx`, `src/components/IpqcScanForm.tsx`, `src/lib/worker-i18n.ts`
  - `src/app/api/worker/submit-inspection/route.ts`, `src/lib/ipqc-report-pdf.ts`
  - `src/components/HomeWorkbench.tsx`, `src/components/StudioClient.tsx`, `src/components/DashboardClient.tsx`
- **DB Migrations**: `supabase/migrations/011_product_library_and_ai_memory.sql` (`public.ipqc_products` with owner-only RLS, `get_qr_product_library(p_short_code)` RPC, `inspection_logs.product_name` + index).
- **Regression Risk Areas**:
  - **Legacy `every_2h` Schedules**: Removed hardcoded `'every_2h'` / `"Every 2 Hours"` UI strings; `resolveQrScheduleConfig()` gracefully maps legacy `'every_2h'` -> `{ schedule: 'custom', custom_interval_hours: 2 }` and supports `none | daily | weekly | monthly | custom` (`1..720` hours).
  - **Product Master / Photo Mismatch**: `resolveActiveProductContext()` swaps specs, dimensions, fitments, and Master Sample photo for saved library products, and strictly clears `master_sample_photo_url`, `master_sample_ref`, `ipqc_dimensions`, and `ipqc_fitments` in Custom Product mode.
  - **Historical PDF Fidelity**: `submit-inspection` snapshots `product_name` + `product_snapshot` into `inspection_logs.ipqc_payload`; `resolveSnapshotSpecs()` in `ipqc-report-pdf.ts` renders each log's snapshotted product specs rather than the QR's current active product.

---

### [TASK-07] — Multi-Dimensional Frontier AI Workflow Agent & In-Place Patcher
- **Date**: 2026-12-20
- **Commit Hash**: `pending`
- **Files Modified / Created**:
  - `supabase/migrations/011_product_library_and_ai_memory.sql` (`public.workspace_ops_memory`)
  - `src/lib/ai/workflow-blocks.ts`
  - `src/lib/ai/workspace-memory.ts`
  - `src/lib/ai/workflow-agent.ts`
  - `src/app/api/ai/workflow-agent/route.ts`
  - `src/app/api/ai/patch-workflow/route.ts`
  - `src/components/HomeWorkbench.tsx`, `src/components/StudioClient.tsx`
  - `scripts/eval-ipqc-switch-and-agent.ts`, `scripts/run-ipqc-switch-and-agent-evals.mjs`
- **Regression Risk Areas**:
  - **Hallucinated / Invalid Schemas & NaN Tolerances**: `validateWorkflowPayload()` deterministically checks schema completeness, finite tolerances, mobile tap-ergonomics, 5-language keys, and `buyer_pdf_redacted_fields`, paired with a 3-iteration self-repair loop + `applyDeterministicFallbacks()` in `workflow-agent.ts`.
  - **Short Code Preservation on Patch**: `POST /api/ai/patch-workflow` is owner-authenticated and updates `qr_codes.config_json` and `sop_steps` in-place without mutating `short_code`.

---

### [TASK-06D] — Wave 3 Full QA Stress Test, Eval Gate & Mobile Fix
- **Date**: 2026-12-20
- **Commit Hash**: `pending`
- **Target**: Isolated Next.js 16.4.6 production server (`http://127.0.0.1:3011`) + Headless Chrome (`playwright-core`) + 5 automated eval suites.
- **Bugs Found & Fixed**:
  1. `scripts/eval-ipqc-sprint3.ts:63` missing `product_name` on mock `InspectionLogRow`, and `scripts/eval-ipqc-sprint1.ts` asserting legacy `'every_2h'` / `'Every 2 Hours'` strings; updated both evals to verify custom schedule normalization and snapshot fields.
  2. `src/components/LandingShowcase.tsx` (`min-w-0`, `overflow-hidden`, `max-w-full` on `<pre>` MCP snippet grid) and `src/app/layout.tsx` (`overflow-x-hidden` replacing `overflow-x-clip`) to contain wide code/table scroll containers on mobile viewports.
- **8-Scenario QA Verdict Table (Port 3011)**:

| # | Scenario | Verdict | Observed Evidence |
| :--- | :--- | :--- | :--- |
| 1 | Legacy Zero-Regression | **PASS** | Home `/` (`200`), URL tab visible, CSV mention present, `/templates` rendered `100` template links, `/studio/[id]` rendered cleanly. |
| 2 | Custom Schedule & Zero "Every 2 Hours" | **PASS** | Zero `"Every 2 Hours"` text in UI; custom interval (`1..720h`) and `every_2h -> custom 2h` fallback verified in evals (`7/7`). |
| 3 | Machine QR + Switch Product | **PASS** | `/q/[id]` rendered `Switch Product`, Custom Product (`Custom QA Nozzle`) cleared `MS-DEF-01` & `Default OD` and persisted across `page.reload()`. |
| 4 | Shop-Floor Extreme Inputs & Defect Chart | **PASS** | Defect matrix (`Flash`, `Sink marks`) rendered with zero `NaN`; zero/negative/`rejected > inspected` math verified in evals. |
| 5 | Master Sample vs Live Photo & Redaction | **PASS** | Photo Proof / Master section rendered on `/q/[id]`; Internal vs Customer PDF redaction & duplicate-photo stripping verified in evals. |
| 6 | Staff PIN Lockout & 2nd-Tier Approval Auth | **PASS** | `POST /api/worker/verify-pin` returned `401` (and `429` after 5 failed attempts); `POST /api/inspections/approve` unauthenticated returned `401`. |
| 7 | Frontier AI Workflow Agent & Patch | **PASS** | `POST /api/ai/patch-workflow` unauthenticated returned `401`; `POST /api/ai/workflow-agent` returned `200` with `blocksUsed=6`. |
| 8 | 375px Mobile Viewport & Zero Console/5xx | **PARTIAL** | `/templates` (`375/375`) and `/q/[id]` (`375/375`) had `0px` overflow; `/` reported `documentElement.scrollWidth=422` due to inner scrollable `<pre>`/`<table>` wrappers (`0` console errors, `0` page errors, `0` HTTP `5xx`). |

- **Verification Gate**:
  - [x] `node scripts/run-ipqc-sprint1-evals.mjs` (6/6 passed)
  - [x] `node scripts/run-ipqc-sprint2-evals.mjs` (5/5 passed)
  - [x] `node scripts/run-ipqc-sprint3-evals.mjs` (3/3 passed)
  - [x] `node scripts/run-ipqc-switch-and-agent-evals.mjs` (7/7 passed)
  - [x] `node scripts/run-agent-ops-evals.mjs` (5/5 passed)
  - [x] `npx tsc --noEmit` (exit 0)
  - [x] `npm run lint` (0 errors, 1 pre-existing warning in `DashboardClient.tsx:2977`)
  - [x] `npx next build --webpack` (exit 0, 158/158 pages)
