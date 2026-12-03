# Studio edit and export

Studio edit and export lets an operator or guest open `/studio/[id]`, edit QR metadata and SOP steps, customize the QR label theme/style, save changes, and trigger PNG/SVG/browser print exports.

## Sub-features

- `studio-load` loads the QR record, SOP steps, and live QR preview at `/studio/[id]`.
- `studio-edit-save` updates the QR title (`#studio-title`) or SOP steps and persists the changes.
- `studio-theme-export` switches QR label themes/colors in the `Design & Logo` tab and triggers `Download PNG`, `Download SVG`, or `Print / Save as PDF` (`window.print()`).

## How to get to it (user POV)

- Click `Open Label Studio` (`/studio/[id]`) after generating a QR on `/`, or navigate directly to `/studio/[id]`.
- On the `SOP & Details` tab (`#studio-tab-sop`), edit `#studio-title`, `#studio-subtitle`, `#studio-category`, `#studio-summary` (or `#studio-destination-url` for URL QRs), or checklist steps and click `Save Changes`.
- Switch to the `Design & Logo` tab (`#studio-tab-design`) to use the theme picker and `Download PNG` / `Download SVG` / `Print / Save as PDF` buttons.

## Driving it with browser

Preconditions:

- Server is healthy at `http://127.0.0.1:3011` and Doctor passes.
- For persistence (`Save Changes`): an authenticated owner session for the QR (`user_id = auth.uid()`), or an offline `localStorage` QR (`!hasSupabaseEnv()`). Unauthenticated Supabase guest QRs and `/studio/demo` load for preview/export but block saving.

- **Open studio.** Navigate to `http://127.0.0.1:3011/studio/[id]`. The QR preview and `SOP & Details` editor load without runtime errors.
- **Edit and save (when authorized).** Update `#studio-title` (e.g., append `" (Updated)"`), verify `"Unsaved changes"` appears, and click `Save Changes`. A `Changes saved` confirmation appears and `Unsaved changes` clears.
- **Confirm persistence.** Open `Worker View` (`/q/[id]`) or reload `/studio/[id]` and confirm the updated title is displayed.
- **Trigger export.** Click the `Design & Logo` tab (`#studio-tab-design`), select a label theme option (e.g., `Simple Tag`), and click `Download PNG` or `Download SVG` (or `Print / Save as PDF`) and verify no console/page error occurs.
- **Proof.** Capture screenshots of the edited studio view, the `Design & Logo` tab, and the cross-checked `/q/[id]` view.

## Gotchas

- When Supabase is configured, `/studio/demo` and unauthenticated guest QRs (`user_id IS NULL`) set `canPersistChanges = false` and show `"Demo preview — sign in and create your own QR to save changes permanently."` on `Save Changes`; exports (`Download PNG` / `Download SVG`) still work.
- Paid-tier exports (e.g., CSV audit export, custom logo, watermark removal) are gated by `isPaidPlan`; A4 bulk sticker sheet printing lives in `/dashboard` (`BulkPrintModal`), not `/studio/[id]`.
