# Create a QR SOP

Create a QR SOP lets a visitor or signed-in owner configure a QR code with SOP checklist steps from the Home Workbench (`/`) and generate a live scannable QR linking to `/q/[id]` and `/studio/[id]`.

## Sub-features

- `create-template-pill` loads a pre-built industry checklist into the workbench.
- `create-manual-url` configures a title and destination URL or manual checklist.
- `create-generate-live` persists the QR record (guest demo or owner) and reveals the live QR links.
- `create-cross-view` opens the generated `/q/[id]` or `/studio/[id]` route and confirms the title and steps match.

## How to get to it (user POV)

- Open `/` and use the `Instant QR Workbench` section.
- Click one of the 4 inline industry template pills under `Start from Industry Template`, or pick a card from the below-the-fold `#templates` gallery (`Load in Workbench`).
- Switch tabs in `QR Generator Mode` (`AI Video-to-SOP`, `AI Paper-to-Form`, `Standard URL`, `SOP / Checklist`) and click `Generate Live QR` or `Generate Permanent QR`.
- Open `/?seoTemplate=<slug>` from the `/templates` directory to prefill an SEO template (or `/?template=<id>` for a preset).

## Driving it with browser

Preconditions:

- Server is healthy at `http://127.0.0.1:3011` and Doctor passes.
- Guest demo quota is not exhausted (fresh browser session or `fastcc_guest_qr_count_v1` < `GUEST_DEMO_QR_LIMIT`).

- **Open workbench.** Navigate to `http://127.0.0.1:3011/`. The `Instant QR Workbench` section (`aria-label="Instant QR Workbench"`) and `QR Generator Mode` tablist are visible.
- **Select a mode and enter title.** Click the `Standard URL` tab (or select a quick template pill). Fill `#url-title` (`Label / SOP Title`) with `"Verify Pump #01 SOP"` and `#url-target` (`Destination URL or Reference Link`) with `"https://example.com/pump-01"`.
- **Generate live QR.** Click the `Generate Live QR` button (or `Generate Permanent QR`). Wait for the confirmation banner (`Demo QR generated` or `Saved 1 QR to Dashboard`) and live `Open Label Studio` (`/studio/[id]`) and `Test Worker Scan View` (`/q/[id]`) links to appear.
- **Confirm persistence.** Follow the generated `/q/[id]` link (or `/studio/[id]`). The target page renders `"Verify Pump #01 SOP"` rather than a 404 or fallback error.
- **Proof.** Capture a screenshot of the generated QR state on `/` and the reopened `/q/[id]` (or `/studio/[id]`) view, and record the generated `short_code` / URL.

## Gotchas

- Guest mode (`anon` or local fallback) is capped by `GUEST_DEMO_QR_LIMIT` in `localStorage` (`fastcc_guest_qr_count_v1`) and `/api/qr/guest-quota`. If quota is reached, report the unmet precondition instead of bypassing it.
- `AI Video-to-SOP` and `AI Paper-to-Form` AI tabs require `GEMINI_API_KEY` and/or signed-in auth; do not treat those as unauthenticated baseline paths unless configured.
