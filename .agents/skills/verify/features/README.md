# FastCC QR verification map

This directory is the maintained source for verifying the user-facing behavior of FastCC QR. Read this index before driving the app, then follow the matching feature file.

## Baseline preconditions

- Start an isolated Next.js dev server at `http://127.0.0.1:3011` (`npx.cmd next dev -p 3011 --hostname 127.0.0.1` with `BypassSandbox: true`, `IsDaemon: true`).
- Run the **Doctor** check in `SKILL.md` and require `HomeStatus = 200`, `HasBrandTitle = True`, and `TemplatesStatus = 200`.
- Never drive an instance on port `3000` or any server not started by this verification run.

## Driving conventions

- Drive the browser UI using Antigravity's `browser` subagent (`TypeName: "browser"`, `Model: "flash"`).
- Prefer accessible names, `aria-label`s, button text, and route paths over CSS selectors or DOM positions.
- Note that guest mode allows up to `GUEST_DEMO_QR_LIMIT` demo QRs per browser (`fastcc_guest_qr_count_v1` in `localStorage`) and per IP (`/api/qr/guest-quota`).
- Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the initial or final screen.
- UI proof requires a host-verified screenshot from `BROWSER_HOST_FACTS` and observed DOM/text confirmation.
- Mutation proof (creating a QR SOP or submitting an inspection) requires verifying the persisted result on a second view (e.g. opening `/q/[id]` or `/studio/[id]`).
- Record the feature ID and entry point used with every artifact.
- If a precondition is unmet (e.g., guest quota exhausted or missing Supabase/AI keys), report the failure and unmet precondition rather than weakening the journey.

## Feature entry contract

Each feature file starts with an H1 title and one summary paragraph, followed by four H2 sections in order:
1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with browser` (starting with `Preconditions:`)
4. `Gotchas`

## Features

- [Create a QR SOP](./create-qr-sop.md) covers generating a live/demo QR SOP from `/` via manual entry or template selection and opening `/studio/[id]` and `/q/[id]`.
- [Worker scan and inspection](./worker-scan-inspection.md) covers opening `/q/[id]`, switching worker language, checking SOP steps, and submitting an inspection log.
- [Studio edit and export](./studio-edit-export.md) covers opening `/studio/[id]`, editing SOP details/theme, saving, and triggering PNG/SVG/print exports.
- [Templates directory](./templates-directory.md) covers browsing `/templates`, filtering by industry/frequency, searching, opening `/templates/[slug]`, and launching into `/?template=...`.
