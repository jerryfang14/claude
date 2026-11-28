# Daily Devos: design package

The single input to the build. Copy marked "verbatim" ships as written.

## 1. Brief and premise

- **Name:** Daily Devos (renamed from "Morning Devos" by Jerry).
- **What:** one self-contained HTML file, `daily-devos.html`, opened by double-click from `file://`. No server, no build step, no install, works offline.
- **Owner:** Jerry, first-year university student. Reads at about 5:00 AM (America/Toronto) on a MacBook, mostly in **Chrome**. Sometimes iPhone/iPad.
- **Content mode:** Mode A by default (YouVersion Verse of the Day + Claude), with B and C always available.
- **Backup:** Chrome auto-backup file, suggested at `~/Documents/daily-devos-journal.json`.
- **Chosen direction:** dawn verse card (concept 1) + labels above each section with a hairline (concept 2).
- **Primary action:** "Finish devo" (one label, used everywhere it appears).

## 2. Verified facts the build depends on

- YouVersion Platform API: base `https://api.youversion.com/v1`, header `X-YVP-App-Key`.
  - `GET /v1/verse-of-the-days/{day}` (day 1-366, local day of year) returns `{ day, passage_id, image_id }`.
  - `GET /v1/bibles/{id}/passages/{passage_id}?format=text` returns `{ id, content, reference }`. Ranges cannot cross chapters.
  - `GET /v1/bibles?language_ranges[]=en&page_size=99` lists only Bibles the key is licensed for. NIV (111) needs the publisher license accepted in the Platform portal; BSB (3034) is license-free.
  - `GET /v1/bibles/{id}` gives `copyright` (fallback `promotional_content`): required attribution.
  - Errors: 401 bad key (`fault.faultstring`), 403 not licensed, 404 not found (`message`), 429 has no CORS headers so the browser sees a network error.
- CORS from `file://` (tested in Chromium, Origin `null`): YouVersion preflight `Access-Control-Allow-Origin: *`, response echoes `null`; Anthropic preflight `*` with `anthropic-beta`, `anthropic-dangerous-direct-browser-access`, `anthropic-version`, `content-type`, `x-api-key` allowed. Both readable. `file://` is a secure context in Chrome and `showSaveFilePicker` exists.
- Claude: `POST https://api.anthropic.com/v1/messages`, `anthropic-version: 2026-10-21`, model `claude-sonnet-5-5`, `output_config: { effort: "low", format: { type: "json_schema", schema } }`, `fallbacks: "default"` with `anthropic-beta: server-side-fallback-2026-07-01`. Read blocks by type, check `stop_reason` for `refusal` and `max_tokens`. No sampling params.

## 3. Design read and dials

> Reading this as: a personal devotional journal app for one first-year student reading at 5 AM, with a calm dawn-lit editorial language, leaning toward one self-contained HTML file, vanilla JS, an inline-SVG dawn card and quiet ruled writing surfaces.

- DESIGN_VARIANCE 5 (one calm centered column is the point), MOTION_INTENSITY 4 (sunrise on load, gentle entrances, a small finish moment), VISUAL_DENSITY 3 (one screen of reading, lots of air).

## 4. Skill roles in this build

- **double-fang-website-skill:** process, gates, token structure, shape and motion rules, copy gate, audit.
- **design-taste-frontend:** design read, dials, anti-slop rules, pre-flight matrix.
- **high-end-visual-design:** floating island nav, double-bezel verse shell, button-in-button CTA, custom easing.
- **minimalist-ui:** hairline system, boxless sections, `kbd` keys, restraint.
- **industrial-brutalist-ui (accent only):** `gap: 1px` hairline calendar grid and one oversized numeral (the streak).
- **dataviz:** stat tiles and the one hero figure in Journal.
- **full-output-enforcement:** one complete file, no placeholders.
- **redesign-existing-projects:** audit pass on v1 before shipping.
- **Deliberate deviations:** serif is used because the brief names Newsreader and scripture is an editorial register; app-style spacing (48-64px between blocks) instead of marketing-section padding; no burger menu because three tabs always fit; section labels are sentence-case headings, not uppercase eyebrows.

## 5. Brand system

### Palette (light / dark)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FCFBFE` | `#13111A` | page |
| `--field` | `#F6F4FA` | `#1B1825` | writing paper, quiet surfaces |
| `--ink` | `#1D1A26` | `#EFEAF5` | text, primary button fill |
| `--muted` | `#6B6578` | `#A39CB2` | secondary text (5.4:1 / 7.1:1) |
| `--hairline` | `#E8E4EF` | `#2B2737` | dividers |
| `--ring` | `#8D869E` | `#6F6884` | input borders (3.4:1 / 3.6:1) |
| `--accent` | `#C4462D` | `#EE927C` | the one accent: labels, focus, selection (4.8:1 / 8.1:1) |
| `--success` | `#2F7A52` | `#7FD3A4` | done states (with icon + text) |
| `--danger` | `#B42318` | `#F2B8B0` | errors (with icon + text) |
| Dawn | `#261D50` `#553878` `#B8516B` `#EE8A5C`, sun `#FFE1A6` | same | verse card only |

The handoff's dark accent `#FF8C6E` was 100% saturated; `#EE927C` keeps the hue under 80%. Pure white and black are not used.

### Type

- **Newsreader** (serif, roman + italic, weight 400 pinned, optical size 6-72 kept): verse, date, wordmark, prayer prompt.
- **Figtree** (sans, 300-900): UI and body at 17px / 1.65, labels 13px/600, numbers in stat tiles.
- Both embedded as base64 woff2 (latin subset, SIL OFL), with `Georgia, "New York", serif` and `system-ui` fallbacks.

### Mark

A half sun rising in the dip of an open book whose page edges double as two hills. Coral-to-gold disc, ink strokes. Used in the nav and the favicon.

### Shape rule (documented, followed everywhere)

1. Verse card: double bezel, outer 30px radius with 6px padding, inner 24px.
2. Interactive controls (buttons, tabs, chips, theme pills): full pill. Text fields: 14px.
3. Data surfaces (calendar, stats): 0 radius, `gap: 1px` hairline grid.

### Motion rule

- `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` for entrances, `--ease-spring: cubic-bezier(0.32, 0.72, 0, 1)` for interaction. Transform and opacity only.
- Sunrise on load (sun rises 14px, sky brightens), section fade-up stagger on day change, finish-devo rays. All off under `prefers-reduced-motion`.
- No scroll listeners. The nav shadow uses an IntersectionObserver sentinel.

## 6. Screens

### Today (`#today`, `#today/YYYY-MM-DD`)
Date header (weekday line, serif date, round prev/next buttons, "Today" pill when away) → verse card → Context → Summary → Reflect (question as label, ruled answer box each) → My reflection → Pray (italic serif prompt) → My prayer → Today (action + "I did this") → Go deeper (bible.com links) → Finish devo.
Empty, loading (skeleton of the real layout) and error states for every mode. My reflection and My prayer always work, devo or not.

### Journal (`#journal`)
Stats (streak as the one hero figure, days journaled, devos finished) → month calendar (hollow dot = wrote, filled dot = finished) → search → entry list (date, reference, two-line snippet). Click opens the day in Today.

### Settings (`#settings`)
Daily devo mode → Keys (YouVersion, Anthropic, each with Test connection) → Translation → Your name → Appearance (System / Light / Dark) → Backup (file, export JSON, export Markdown, import) → About.

## 7. Copy (verbatim)

- Nav: `Daily Devos` · `Today` · `Journal` · `Settings`. Skip link: `Skip to content`.
- Today header: weekday (`Saturday`), date (`November 28`), streak suffix when 2+ days: `3 days in a row`. Buttons: `Previous day`, `Next day`, `Today`.
- Section labels: `Context`, `Summary`, `Reflect`, `My reflection`, `Pray`, `My prayer`, `Today`, `Go deeper`.
- Placeholders: answers `Write your answer`; reflection `Write freely. Only you see this.`; prayer `Talk to God in your own words.`
- Checkbox: `I did this`. CTA: `Finish devo`. Finished: `Finished at 5:12 AM.` + `Undo`.
- Finish messages (rotating): `Well done, {name}. See you tomorrow.` / `That's {n} days in a row. Keep going.` / `Grace for today. See you tomorrow.`
- Loading: `Getting today's verse` (screen reader).
- Mode A empty past day: `No devo saved for this day.` + `Get this day's verse` + `Use a different verse`.
- Mode A after a failed fetch: `Today's verse didn't load` / `Try again in a moment, or paste it from the Bible App.`
- Manual modes: `Start with today's verse` / `Add a verse for this day`, fields `Reference`, `Translation`, `Verse text`, `Claude's reply`; buttons `Copy prompt`, `Open Claude`, `Save devo`, `Write my devo`, `Just journal on this verse`.
- Errors: `Couldn't reach YouVersion. You might be offline, or the app key hit its limit. Try again in a minute.` / `YouVersion didn't accept the app key. Check it in Settings.` / `Your app key isn't licensed for {abbr}. Pick another translation in Settings.` / `Claude didn't accept the API key. Check it in Settings.` / `Claude's reply wasn't a complete devo. Try again.` / `Couldn't save. Export your journal now so nothing is lost.`
- Save indicator: `Saved`. Backup reminder: `It's been a while since your last backup.` + `Back up now`.
- Storage notice: `This window can't save. Private browsing or a preview can block storage, so anything you write here disappears when you close it. Export before you leave.`
- Keys note: `Keys stay in this browser on this computer. They're never exported. Don't share this browser profile.`
- About: `Verse of the Day and Bible text from YouVersion. Devotional notes are written with AI (Claude) and can be wrong; check them against Scripture.`

## 8. Copy rules

No em or en dashes, no exclamation marks, no "Oops", sentence case, no stock words. Claude is asked not to use dashes; any it returns in prose become commas, in references they become hyphens. Scripture text is never altered.

## 9. Tests (Playwright with Chromium, from `design/tests`)

- `node selftest.cjs`: 72 checks against the real file on `file://`: autosave across a browser restart, IndexedDB and localStorage repair, export, clear, import and merge, Mode A with mocked YouVersion and Claude (headers, day of year, JSON schema, NIV to BSB fallback, errors, retries), Mode C copy and paste, custom verses, streaks, keyboard, search, calendar, theme, blocked storage, midnight rollover, backup reminder and the backup file.
- `node shots.cjs <dir>`: every screen at 1440, 768 and 375 in light and dark, plus an overflow and console check.
- `node states.cjs <dir>`: loading, error, empty, manual, custom, finished and tested-settings states.
- Last run: 72/72 passed, no console errors. Lighthouse desktop 100/100/100/91 and mobile 94/100/100/91 (performance, accessibility, best practices, SEO); the remaining flags are server-only (compression, minify, robots.txt).
