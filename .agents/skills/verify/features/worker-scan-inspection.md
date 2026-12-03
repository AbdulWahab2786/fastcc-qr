# Worker scan and inspection

Worker scan and inspection lets a frontline worker open `/q/[id]`, switch the checklist UI language, check off SOP steps, enter their name, and submit an inspection log.

## Sub-features

- `worker-view-steps` renders the QR title, SOP checklist steps, and critical step badges.
- `worker-language-switch` switches the worker interface across supported languages (e.g., English, Hindi).
- `worker-submit-log` validates required fields (worker name, checklist items) and submits an inspection log (`POST /api/worker/submit-inspection` or local fallback for demo/local QRs).

## How to get to it (user POV)

- Scan or open `/q/[short_code]` for a generated QR (or `/q/demo` for the built-in demo checklist).
- Use the language selector buttons in the worker header to switch languages.
- Check off each SOP step, fill in the inspector name and optional notes, choose status, and submit the inspection form.

## Driving it with browser

Preconditions:

- Server is healthy at `http://127.0.0.1:3011` and Doctor passes.
- A valid QR exists at `/q/[id]` (either created via `create-qr-sop` in the same browser session or `/q/demo`).

- **Open worker view.** Navigate to `http://127.0.0.1:3011/q/demo` (or the `/q/[id]` generated in the current session). The QR title and SOP checklist steps are visible.
- **Switch language.** Click a non-English language button (`हिन्दी`, `తెలుగు`, `मराठी`, or `தமிழ்`) and verify UI labels translate (`aria-pressed="true"`), then switch back to `EN` if needed.
- **Complete checklist and form.** Check all checklist steps, enter `"Test Inspector"` in `#worker-name` (unless `readOnly` under Staff PIN lock), select an equipment status (`OK`, `Needs Maintenance`, or `Faulty`), and click `"Submit Inspection"`.
- **Verify submission.** A submitted confirmation card/banner appears showing `"Test Inspector"` and the submission timestamp.
- **Proof.** Capture a screenshot of the completed checklist before submit and the submitted confirmation state; note the HTTP status of `/api/worker/submit-inspection` if called.

## Gotchas

- If the QR has a Staff PIN configured, `/q/[id]` prompts for PIN verification (`/api/worker/verify-pin`) before unlocking, and `#worker-name` is auto-filled and `readOnly`.
- `#worker-name` uses native HTML `required` constraint validation before `handleSubmitLog` runs; missing checklist steps trigger inline `errChecklistRequired` validation.
