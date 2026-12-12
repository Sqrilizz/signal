# SIGNAL / WRAPPED

Open-source TikTok Wrapped. Users upload their TikTok data export, the browser unpacks it locally and builds a personal, shareable report.

No backend. No database. No file upload. The ZIP never leaves the browser.

Two visual directions are included and switchable from the floating theme control:

- **Mistral** — dark grid, centered hero, orange geometry, pixel icons, full-bleed data rows.
- **Scrapbook** — warm paper, tape, stickers, handwritten notes, ticket-style data pages.

## What it does

- Accepts a TikTok ZIP or JSON export.
- Unpacks and parses it in a Web Worker.
- Finds `user_data_tiktok.json` or merges multiple JSON files.
- Picks the year with the most watch-history records.
- Builds a 10–13 slide report: scale, months, daily heatmap, peak hour, watch-time estimate, repeats, sharing, messages, searches, comments, taste and side data.
- Estimates active watch time from intervals between watch-history records.
- Masks chat names and comment mentions by default.
- Exports a PNG card and creates a short share link with compressed summary stats.
- Offers an optional "Load titles" action for the top-3 repeated videos. It sends only those public video IDs to `tikwm.com`; the export and stats stay local.
- Ships with Russian, English and Estonian UI.
- Ships with two switchable visual themes: **Mistral** (dark grid, orange geometry, pixel icons) and **Scrapbook** (paper, tape, stickers, handwritten notes).

## Run locally

```bash
cd signal
python3 -m http.server 8766
```

Open `http://127.0.0.1:8766/`.

Do not open `index.html` through `file://`: Web Workers and module loading are restricted there.

## Deploy to GitHub Pages

This folder is a standalone static site. The default deployment target is `https://sqrilizz.github.io/signal/`.

1. Copy the contents of `signal/` to the root of a new repository.
2. Update `config.js` and the `og:*` / `canonical` URLs in `index.html` if your repository name or domain differs.
3. Push to `main`.
4. Open repository Settings → Pages → Build and deployment → Source: GitHub Actions.
5. The included workflow in `.github/workflows/pages.yml` deploys the site.

If you keep the site in a subfolder instead, change the workflow `path:` to that folder.

## Files

- `index.html` — landing, report shell and shared view.
- `styles.css` — base layout and shared components.
- `theme-mistral.css` — default Mistral theme.
- `theme-scrapbook.css` — scrapbook theme.
- `theme.js` — theme switch and persistence.
- `app.js` — upload flow, report renderer, charts, i18n, sharing.
- `aggregate.js` — pure data aggregation, runs inside the worker.
- `worker.js` — unzip and parse pipeline.
- `locales.js` — RU / EN / ET strings.
- `vendor/fflate.js` — local copy of fflate, used for unzip and share-link compression.
- `config.js` — GitHub link, site URL and file-size limit.
- `og.png` — 1200×630 social preview image.
- `tools/og.html` — source used to render `og.png`.

## How watch time is estimated

TikTok exports do not include video duration. The report uses timestamps:

1. Sort watch-history records by time.
2. Measure the interval to the next record.
3. Cap each interval at 120 seconds to drop pauses.
4. Sum the intervals and convert to hours.

The report also shows a lower bound (60-second cap) and an upper bound (300-second cap). It is an estimate of active viewing, not screen time.

## Privacy model

- The file is read with `File.arrayBuffer()` and processed inside a Web Worker.
- No network request contains the export, the stats or chat names.
- The generated report keeps message names and comment mentions masked by default.
- The share link contains only aggregate numbers: total records, unique videos, repeats, hours, messages, searches, top repeat count and a few hashtags. It does not contain message text, names, email, phone, IP or ad identifiers.
- Title enrichment is opt-in. When a user presses "Load titles", the browser sends the top-3 public video IDs to `tikwm.com`. Nothing else leaves the browser. If you want a strict zero-network build, hide or remove the enrichment button.
- The PNG card is generated locally with Canvas.

If you fork this and add a backend, update the landing copy. The current promise is client-side only.

## Data caveats

- Watch history is a list of records, not a list of unique fully watched videos. The report shows records, unique videos and repeats separately.
- Some sections have different retention windows. Likes, shares, logins and Live may not cover the whole year.
- The year is chosen by the highest watch-history count. If a user exports in January, the previous year may win.
- Video titles and authors are not resolved. The report links repeated videos by ID. Resolving metadata requires a backend or a browser-side API proxy, which would break the no-backend model.
- Large exports can use a lot of memory. The current limit is 600 MB.
- Old or non-standard exports may not include watch history. In that case the report renders a shorter version with the sections that are available.

## Add a language

1. Add a locale object to `locales.js`.
2. Add an `<option>` to every `.lang-select` in `index.html`.
3. Add the locale to `LOCALE_MAP` and `detectLocale()` in `app.js`.
4. Translate the keys.

If you fork the project, update `config.js`, the Open Graph URLs and the canonical URL to your own domain.

Missing keys fall back to Russian.

## License

MIT. See `LICENSE`.
