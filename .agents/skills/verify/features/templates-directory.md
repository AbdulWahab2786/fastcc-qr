# Templates directory

Templates directory lets users browse 100 industry compliance checklists across 10 verticals at `/templates`, filter by industry or inspection frequency, search by keyword, inspect a template at `/templates/[slug]`, and launch it into the Home Workbench.

## Sub-features

- `templates-list` renders the full templates directory and total count at `/templates`.
- `templates-filter` filters templates by search query, frequency (`Daily`, `Weekly`, `Monthly`), and industry vertical pills.
- `templates-detail` opens `/templates/[slug]` showing the checklist steps and compliance metadata.
- `templates-launch` opens `/?seoTemplate=<slug>` from the detail page and prefills the Home Workbench.

## How to get to it (user POV)

- Click `Templates` in the navbar or navigate to `/templates`.
- Type in the search box (`Search SOP templates`), click a frequency pill (`Daily`, `Weekly`, `Monthly`), or click an industry pill.
- Click any template card to open `/templates/[slug]`, then click `Convert to Live QR Sticker (Free)` to load it in the generator (`/?seoTemplate=<slug>`).

## Driving it with browser

Preconditions:

- Server is healthy at `http://127.0.0.1:3011` and Doctor passes.

- **Open directory.** Navigate to `http://127.0.0.1:3011/templates`. The search input, frequency filter buttons (`All Frequencies`, `Daily`, `Weekly`, `Monthly`), `Industry Verticals` pills, and template cards render.
- **Filter by frequency and search.** Click `Daily`, then fill the search input with `"Fire"`. The visible template cards narrow to matching results, and `Reset all filters` appears.
- **Open detail page.** Click a matching template card link to navigate to `/templates/[slug]`. The template title, SOP steps, and inspection checklist items render.
- **Launch into workbench.** Click `Convert to Live QR Sticker (Free)` to navigate to `/?seoTemplate=<slug>`. The Home Workbench opens with the `SOP / Checklist` tab selected and the template title/steps preloaded.
- **Proof.** Capture a screenshot of the filtered `/templates` view and the preloaded `/?seoTemplate=<slug>` workbench.

## Gotchas

- Clear filters using `Reset all filters` (filter header), `Reset Filters` (empty state), or `aria-label="Clear search"` before testing another query so prior filters do not hide expected cards.
- The navbar `Templates` link is hidden below `640px` (`hidden sm:inline-flex`), and template detail pages render two `Convert to Live QR Sticker (Free)` links below `1024px` (sidebar + sticky bottom bar).
- First navigation to `/templates` or `/templates/[slug]` in `next dev` triggers on-demand Turbopack compilation; allow a few seconds for initial load.
