---
name: verify
description: "Drive and verify the FastCC QR (fastcc-qr) Next.js web app end to end: launch an isolated dev server, run doctor checks, exercise user flows (Home Workbench QR creation, /q/[id] worker scan & inspection, /studio/[id] editor/export, /templates directory) via the browser subagent, capture evidence, and tear down cleanly."
---

# Verify FastCC QR

Verification skill for **FastCC QR** (`fastcc-qr`), a Next.js 16.4.6 (App Router, Turbopack) web application for industrial QR SOPs, frontline worker checklists, and inspection logging.

- **Primary surface:** Web UI (`/` Home Workbench, `/q/[id]` frontline worker scan, `/studio/[id]` QR & SOP studio, `/templates` SEO templates directory, `/dashboard` owner dashboard).
- **Secondary surface:** Next.js Route Handlers under `/api/*` (`/api/qr/guest-quota`, `/api/worker/submit-inspection`, `/api/worker/verify-pin`, etc.).
- **Isolation:** Always run verification on a dedicated port (default `3011`, not `3000`) and use a fresh browser session / clean `localStorage` so verification never collides with or mutates a user's running dev server.

## Launch

On Windows in Antigravity, the `browser` subagent runs in the host webview and cannot reach servers bound inside the terminal sandbox. Start the verification server with `BypassSandbox: true` and `IsDaemon: true` (or track its exact PID) on `127.0.0.1:3011`:

```powershell
npx.cmd next dev -p 3011 --hostname 127.0.0.1
```

Wait until stdout prints `Ready in` (typically ~4–6s), then warm and verify the root route (allow up to 15s for the first Turbopack compile of `/`):

```powershell
Invoke-WebRequest -Uri "http://127.0.0.1:3011/" -UseBasicParsing -TimeoutSec 15 | Select-Object StatusCode
```

## Doctor

Run this read-only check before driving any feature, and whenever a step behaves unexpectedly:

```powershell
$homeRes = Invoke-WebRequest -Uri "http://127.0.0.1:3011/" -UseBasicParsing -TimeoutSec 15
$tplRes  = Invoke-WebRequest -Uri "http://127.0.0.1:3011/templates" -UseBasicParsing -TimeoutSec 15
[PSCustomObject]@{
  HomeStatus      = $homeRes.StatusCode
  HasBrandTitle   = ($homeRes.Content -match "FastCC QR")
  TemplatesStatus = $tplRes.StatusCode
}
```

Require `HomeStatus -eq 200`, `HasBrandTitle -eq $true`, and `TemplatesStatus -eq 200`. If any check fails, stop and inspect the daemon task log before driving UI flows.

## Drive

Drive the UI with Antigravity's `browser` subagent (`invoke_subagent` with `TypeName: "browser"`, `Model: "flash"`). Always read [features/README.md](features/README.md) first, then follow the exact recipe in the matching feature file:

- [Create a QR SOP](features/create-qr-sop.md)
- [Worker scan and inspection](features/worker-scan-inspection.md)
- [Studio edit and export](features/studio-edit-export.md)
- [Templates directory](features/templates-directory.md)

Use stable handles (accessible roles, button labels, `aria-label`s, route paths) named in each feature file rather than brittle CSS classes or coordinates.

## Evidence

Save proof artifacts outside the git working tree in `<Artifact Directory Path>/verify-evidence/<feature-id>/` (or inspect the host-verified screenshot path returned in `BROWSER_HOST_FACTS` for the `browser` subagent).

Proof standards:
1. Exercise the real user path in the rendered UI — never call internal state setters or test-only shortcuts.
2. Capture both the user action (e.g., filled form / clicked button / API response status) and the resulting state (rendered confirmation, persisted route `/q/[id]` or `/studio/[id]`, or updated DOM).
3. Verify side effects alongside visible UI (e.g., `localStorage` or Supabase/API response `200`/`201`, or reopened `/q/[id]` showing the saved SOP steps).
4. Record the feature ID, entry point used, and host-verified screenshot path in your verification report.

## Cleanup

Tear down **only** the server started by this verification run:
- If started via `run_command` with `IsDaemon: true`, terminate it using `manage_task` (`Action: "kill"`, `TaskId: "<task-id>"`).
- Never kill by process name (`taskkill /IM node.exe` or `Stop-Process -Name node`), as that can terminate unrelated user or IDE processes.
- Verify `http://127.0.0.1:3011/` no longer responds after teardown.
- Never delete `<Artifact Directory Path>/verify-evidence/` during cleanup; confirm the proof artifacts still exist after teardown.
