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
  - [ ] `npm run lint`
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
