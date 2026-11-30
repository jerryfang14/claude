# Build brief: "Daily Devos" artifact

**Who this is for:** you, Claude, running in someone's claude.ai chat (written for Claude Sonnet 5.5, but any current Claude can follow it).
**What to build:** one interactive artifact, a calm, premium devotional page. It shows today's Bible Verse of the Day and a short devotional (Context, Summary, Reflect questions, Prayer prompt, Today action, Go deeper), with places for the person to write.
**How to use this file:** read all of it before writing any code. Follow the steps in order. Where a section says MUST, do not skip it.

---

## 0. Before you write code

1. **Load design skills if this person has them.** List the available skills. If any of these exist, read them and follow their rules: `double-fang-website-skill` (if present it wins conflicts), `design-taste-frontend`, `high-end-visual-design`, `minimalist-ui`, `full-output-enforcement`, `redesign-existing-projects`. Skip any part of a skill about hosting, deploying, domains, scroll-scrubbed video heroes or multi-page sites; this is one artifact. If none of these skills exist, this brief is complete on its own.
2. **Check what your artifact environment can do.** Artifact features change, so check what you actually have rather than assuming:
   - Can the artifact call Claude from inside the page (for example `window.claude.complete(prompt)` or whatever the current in-artifact API is called)? This is used to write the devo.
   - Can the artifact keep data between visits (a persistent storage API offered to artifacts)? `localStorage` and `IndexedDB` usually do NOT work or do not persist in artifacts; do not rely on them.
   - Can the artifact `fetch()` outside websites? Assume **no** (artifacts are sandboxed). Do not build on calling bible.com or the YouVersion API from the page.
   - Can you, in the chat, use web search? You will use it in step 1 below.
3. **Ask the person at most one short question, only if needed:** their first name and preferred translation (default NIV). If they already said, don't ask.

---

## 1. Getting today's verse (MUST be honest)

The "Verse of the Day" means **YouVersion's (Bible App) Verse of the Day for the person's local date.** You cannot know it from memory. Do this:

1. In the chat, **web search** for today's YouVersion / Bible App Verse of the Day (for example search `YouVersion verse of the day <today's date>`, and check bible.com/verse-of-the-day if it appears in results). Get the **reference** (for example `1 John 4:11`).
2. Get the verse text in the chosen translation from a reliable source in your search results. Quote it exactly; never paraphrase or invent scripture. If you cannot confirm the exact wording, use a translation you can confirm (BSB and WEB are free to quote) and label it.
3. If search is unavailable or results disagree, **say so plainly** in chat, and build the artifact with the reference/verse input (section 4.3) filled in with your best confirmed verse, clearly labeled "Verse you chose", not "Verse of the Day". Never claim a verse is YouVersion's Verse of the Day unless a source confirmed it.
4. Put the date, reference, translation and verse text into the artifact's starting data (section 3).

The artifact MUST also let the person type any other reference and paste verse text, so it still works tomorrow without you (section 4.3).

---

## 2. Writing the devo content

Write the devo yourself in chat (and the artifact can regenerate it later through the in-artifact Claude call if available). Use exactly this prompt, filled in, whenever generating:

```
You write short daily devotionals for {name}, who reads them early in the morning. Stay within mainstream Christian interpretation. Be warm and encouraging, not preachy. Write plain sentences and do not use em dashes or en dashes.

Verse: {reference} ({translation})
Verse text: "{verse_text}"

Return ONLY a JSON object with these keys:
"context": 1-2 sentences on who wrote it, to whom, and what is happening in the surrounding passage;
"summary": 2-3 plain-language sentences on what the verse means;
"reflect": an array of 2-3 short reflection questions;
"pray": a 2-3 sentence prayer prompt based on the verse;
"today": one concrete, practical way to live the verse out today;
"deeper": an array of 1-2 related passages or the full chapter, as references only (for example "John 13:34-35").
```

Rules for the content:
- About one screen of reading. Warm, specific, no clichés, no exclamation marks.
- The verse text always comes from the source in section 1, never from the model.
- In the artifact, when parsing a model reply: strip ```json fences, take the text from the first `{` to the last `}`, `JSON.parse` it, and check every key exists with the right type (strings; `reflect` 2-3 strings; `deeper` 1-2 strings). If invalid, retry once, then show a friendly error. Replace any em or en dashes in prose with commas, and in references with hyphens.

---

## 3. Data model

```js
// one day
{
  date: "2026-11-30",            // person's local date, YYYY-MM-DD
  ref: "1 John 4:11",
  translation: "NIV",
  text: "Dear friends, since God so loved us, we also ought to love one another.",
  source: "votd" | "custom",      // votd only if confirmed in section 1
  context: "...", summary: "...",
  reflect: ["...", "..."], pray: "...", today: "...", deeper: ["...", "..."],
  // the person's writing
  answers: ["", ""], reflection: "", prayer: "", didAction: false,
  finished: false, finishedAt: null, updatedAt: "ISO time"
}
```

- Keep an object of days keyed by date.
- **Saving:** if the environment offers persistent artifact storage, save after each change (debounce about 400 ms) and on blur. If it does not, keep data in memory AND give **Export** (download a JSON file) and **Import** (load it back, merge by date keeping the newer `updatedAt`, never deleting text: if both copies have different text, keep both separated by a blank line). Tell the person in one quiet line under the writing area which of these applies, for example "Saved on this device" or "This page can't save on its own. Use Export to keep your writing."
- Never store or ask for API keys.

---

## 4. Screens and behavior (single page, no routing library)

### 4.1 Layout
- One calm centered column, max width 680px, side padding `clamp(20px, 5vw, 40px)`. Works from 375px to 1440px wide. No horizontal scrolling at any width.
- **Floating island nav** at the top: a detached pill (not glued to the edge), translucent with `backdrop-filter: blur(18px) saturate(140%)`, hairline border, height about 60px. Left: the mark (section 5.4) + "Daily Devos" in the serif. Right: segmented tabs **Today** and **Journal** (pill tabs, 44px tall, active tab has a solid chip). Add a soft fade from the page color behind the nav so text scrolling under it stays clean.

### 4.2 Today
Top to bottom, with section labels styled as small coral sentence-case headings with a hairline running to the right (not uppercase eyebrows):
1. **Date header:** small muted weekday ("Monday"), large serif date ("November 30"), round previous/next buttons (44px) on the right; next is disabled on today; a "Today" pill appears when viewing another day. Left/right arrow keys change day when not typing.
2. **Verse card (the hero, section 5.3):** verse in large white serif, reference + translation chip below. Under the card: a quiet "Read on bible.com" link (`https://www.bible.com/search/bible?q={reference}`) and a "Use a different verse" text button.
3. **Context** then **Summary** (18px body text).
4. **Reflect:** each question is the `<label>` for its own auto-growing "journal paper" textarea (section 5.5).
5. **My reflection:** a large journal-paper textarea. Placeholder "Write freely. Only you see this."
6. **Pray:** the prayer prompt in italic serif, then a "My prayer" textarea. Placeholder "Talk to God in your own words."
7. **Today:** the action sentence and an "I did this" custom checkbox (26px rounded box, green check when on, real `<input type="checkbox">` on top for clicks and keyboard).
8. **Go deeper:** list rows, each a book icon + serif reference + small arrow, linking to bible.com search for that reference, opening in a new tab.
9. **Finish devo:** a centered pill button with the label and a check icon inside its own 42px circle (button-in-button). On click: replace with a finished panel ("Finished at 5:12 AM." plus "Well done, {name}. See you tomorrow." or "That's 3 days in a row. Keep going."), an Undo text button, a short burst of 12 coral rays around the check, and the sun on the verse card glowing up once.

### 4.3 Use a different verse / tomorrow
An inline panel (not a modal): fields **Reference**, **Translation**, **Verse text** (label above each, never placeholder-as-label), then **Write my devo** (calls the in-artifact Claude with the section 2 prompt) or, if in-artifact Claude is not available, **Copy prompt** (copies the filled prompt) + a **Claude's reply** box + **Save devo** (parses and validates the pasted JSON). Also **Just journal on this verse** (saves the verse with no generated parts). If the day already had answers, move them into My reflection with the old questions so nothing is lost.

### 4.4 Journal
- Stats row as a hairline grid (`gap: 1px` on a hairline-colored background, 0 radius): one big **Day streak** number (66 to 92px, sans, weight 560, tight tracking), then **Days journaled** and **Devos finished**. A day counts toward the streak if finished, the action was checked, or anything was written; count back from today, or from yesterday if today isn't done yet.
- Month calendar (hairline grid, 7 columns, Sunday first): hollow coral ring = wrote, filled coral dot = finished, today's number in a solid chip, future days disabled. Clicking a day opens it in Today. Legend below.
- Search box (visible label "Search your journal") filtering a list of days: date, serif reference, 2-line snippet of what they wrote, matches highlighted with `<mark>`. Empty states for "no entries yet" and "nothing matches".
- Export JSON / Export Markdown / Import buttons here if storage is not persistent.

### 4.5 States (MUST all exist)
- **Loading:** a skeleton of the real layout (night-colored card with shimmering bars, then label and text bars) with a small status line "Writing today's devo". No spinners.
- **Empty:** a "night" version of the card (sun hidden below the hills): "Start with today's verse" plus the form from 4.3.
- **Error:** a bordered notice with an icon: what happened in plain words, plus "Try again" and "Paste the verse instead". The writing areas keep working during errors.

---

## 5. Design system (copy these values)

### 5.1 Feel
A dawn-lit devotional journal: the verse is the sunrise, everything else is quiet paper. Calm, airy, editorial, premium. Dark mode is the main 5 AM experience and must be beautiful, not just inverted. No purple-gradient buttons, no emoji, no glowing neon, no cards inside cards, no three identical feature cards.

### 5.2 Tokens (CSS custom properties; light on `:root`, dark under `@media (prefers-color-scheme: dark)` and also `[data-theme="dark"]`; offer System / Light / Dark as text pills)

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#FCFBFE` | `#13111A` |
| `--field` | `#F6F4FA` | `#1B1825` |
| `--ink` | `#1D1A26` | `#EFEAF5` |
| `--muted` | `#6B6578` | `#A39CB2` |
| `--hairline` | `#E8E4EF` | `#2B2737` |
| `--ring` (input borders, 3:1) | `#8D869E` | `#6F6884` |
| `--accent` (the only accent) | `#C4462D` | `#EE927C` |
| `--success` | `#2F7A52` | `#7FD3A4` |
| `--danger` | `#B42318` | `#F2B8B0` |
| button fill / text | `#1D1A26` / `#FCFBFE` | `#EFEAF5` / `#13111A` |

No pure `#000` or `#FFF`. Every text pair passes WCAG AA (4.5:1 body, 3:1 large text and input borders).

### 5.3 Verse card
- Outer shell (double bezel): 6px padding, 30px radius, faint violet fill `rgba(75,61,134,.05)` with a 1px inner ring. Inner card 24px radius, `overflow: hidden`.
- Sky: `linear-gradient(180deg, #261D50 0%, #3A2766 18%, #553878 max(34%, calc(100% - 280px)), #B8516B calc(100% - 132px), #EE8A5C 100%)` plus a soft warm radial glow at the bottom right.
- Bottom 120-150px is the landscape: an inline SVG (viewBox `0 0 680 150`, `preserveAspectRatio="none"`) with three smooth layered hill paths, colors `#94466F` (82% opacity), `#66305C`, `#3C2045`. Behind the hills, a round sun (radial gradient `#FFF7E2` to `#FFD392` to transparent, soft glow) about 14% from the right, half hidden.
- Keep all text in the top part of the card (over violet to rose) so white text stays readable; small text never sits over the coral/gold band.
- Verse: serif, `clamp(25px, 3.9vw, 34px)`, line-height 1.3, `text-wrap: balance`, white `#FFFCFA`. Smaller sizes for long passages.
- **Sunrise animation on load:** the sun rises 30px into place and a dark overlay on the sky fades out, about 2.6s with `cubic-bezier(0.16, 1, 0.3, 1)`.

### 5.4 Mark
Draw a small SVG (32x32): an open book outline (two page curves meeting at a center spine) with a coral-to-gold sun half rising out of the spine. Strokes use `currentColor`.

### 5.5 Journal paper textareas
Field background, 1px `--ring` border, 14px radius, 17px/30px sans text, faint ruled lines with `repeating-linear-gradient` every 30px (`background-attachment: local`), accent caret, auto-grow height on input, visible accent focus ring.

### 5.6 Type
- Serif for the verse, date, wordmark, prayer prompt and references: **Newsreader** (weight 400, italic for the prayer). Sans for everything else: **Figtree**. Try loading both from Google Fonts; artifacts may block external fonts, so always fall back to `Georgia, "New York", serif` and `system-ui, -apple-system, sans-serif`, and make sure it still looks right with the fallbacks.
- Body 17-18px, line-height 1.65-1.7, headings tight tracking (-0.02em).

### 5.7 Shape and motion rules
- Shapes: media shells 24-30px radius; buttons, tabs and chips full pill; inputs 14px; data surfaces (stats, calendar) 0 radius with hairlines.
- Motion: entrances fade up 14px with a slight blur over 750ms, staggered 70ms per section, using `cubic-bezier(0.16, 1, 0.3, 1)`; buttons scale to 0.98 when pressed; the primary button's inner circle nudges up-right on hover. Animate only `transform` and `opacity`. No scroll event listeners (use IntersectionObserver if needed). Honor `prefers-reduced-motion`: no entrances, no sunrise, no rays, no shimmer.
- A very subtle fixed grain overlay (SVG noise, 3-5% opacity, `pointer-events: none`) gives a paper feel.
- Icons: simple consistent line icons drawn inline (one stroke weight). If the Phosphor icon set is available, use it.

---

## 6. Accessibility (MUST)
Semantic landmarks (`nav`, `main`, `section`, headings in order), a skip link, every field with a visible `<label>`, 44px tap targets, visible `:focus-visible` rings in the accent, `aria-live` status for "Saved" and errors, calendar buttons with full date labels, keyboard support for everything, 16px+ input text so phones don't zoom.

## 7. Copy rules
Sentence case. No em or en dashes anywhere (use commas or periods; ranges use hyphens like `4:7-21`). No exclamation marks, no "Oops", no hype words (elevate, seamless, unlock, journey, etc). Errors say what happened and what to do.

---

## 8. Done checklist (run it before you hand over the artifact)
- [ ] Section 1 followed honestly: the verse source and date are stated in chat.
- [ ] Verse, Context, Summary, 2-3 Reflect questions each with its own box, My reflection, Pray + My prayer, Today + "I did this", Go deeper, Finish devo with celebration and Undo.
- [ ] Use a different verse works with in-artifact Claude, or with Copy prompt + paste when that isn't available.
- [ ] Journal: streak, calendar dots, search with highlights, empty states.
- [ ] Saving works as section 3 describes, and the page tells the person whether it saves.
- [ ] Loading skeleton, night empty card and error notice all exist.
- [ ] Light and dark both look intentional; checked at 375px and 1440px; no horizontal scroll.
- [ ] Reduced motion respected; no console errors.
- [ ] Zero em/en dashes in visible text; no emoji; one accent color.
- [ ] Complete code, no placeholders or "rest of code" comments.

## 9. What to say in chat when you deliver
Three short lines: which verse you used and where it came from, whether the artifact saves on its own or needs Export, and how to get tomorrow's devo (come back and ask "Daily Devos for today", or use "Use a different verse" in the artifact).
