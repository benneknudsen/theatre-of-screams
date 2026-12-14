# Manchester United Crisis Archive v2

A six-file design-engineering handoff for a responsive editorial one-pager: **The Theatre of Screams**. The v2 direction combines a matchday programme, a forensic relegation dossier and a financial audit desk.

## Open the master prototype

Serve the project root over HTTP so the English and Danish JSON files can be loaded:

```sh
cd "man-utd-crisis-v2"
python3 -m http.server 8000
```

Open `http://localhost:8000/reference/vision.html`.

Opening `reference/vision.html` directly still renders the complete English document, theme switcher, clocks, financial comparison and native scrolling. Browser restrictions on local `fetch()` normally prevent language switching from `file://`; use the local server for the complete bilingual flow. Google Fonts and Lenis require a network connection; local font fallbacks and native scrolling remain usable offline.

## Bundle

| File | Purpose |
|---|---|
| `README.md` | Authoritative project, content, behavior and integration specification. |
| `tokens.css` | Shared Matchday Programme and Defcon 1 tokens: palette, type, spacing, geometry, chrome and motion. |
| `components.md` | Component-by-component layout, state, accessibility and responsive matrix. |
| `copy.en.json` | English interface and editorial copy, including the English fallback represented in the HTML. |
| `copy.da.json` | Complete Danish localization with locale-sensitive figures and terminology. |
| `reference/vision.html` | Runnable, editable master one-pager and canonical interaction implementation. |

No build step, package installation, API key or backend is required.

## Narrative order

1. **The Barometer** — one dominant headline and the 41.3% Opta relegation gauge.
2. **Crisis Radar** — victory drought, required survival pace, Pochettino's record and fixture polarity.
3. **The Financial Abyss** — £350M source-scenario exposure, interactive illustrative comparison and debt context.
4. **The Drop Zone** — positions 15–20 with Manchester United's complete supplied record.
5. **Squad Flop Index** — the requested player-data schema and an honest pending state.
6. **Colophon** — historical quotation, editorial sources and the scenario-data disclosure.

## Design system

### Direction

The visual language is deliberately specific to the brief: warm programme stock, royal oxblood ink, British editorial serif, heavy condensed sports typography and compact financial mono data. Depth comes from a working section index, typographic parallax, ruled archival grids and the transition into the nocturnal financial desk — not from floating decorative cards or gradient washes.

The memorable moment is the scale change between **the singular collapse headline / calibrated 41.3% gauge** and **the dense nocturnal audit ledger**. Supporting sections stay quiet enough for those two compositions to lead.

### Color roles

- `#FAF7EF` — Matchday Programme canvas.
- `#4B0F18` — primary oxblood ink and breaking-news ribbon.
- `#C92118` / `#DA291C` — alarm values and crisis state; not decorative accents.
- `#966B08` — historical gold and required-survival pace.
- `#FFFFFF` / `#F2EEE3` — card stock and parchment inset.
- `#111012` / `#1A181C` / `#242127` — independently tuned Defcon 1 neutrals.
- `#160B0F` and its audit tokens — financial surfaces that remain nocturnal in both themes.

All recurring values are semantic custom properties in `tokens.css`; components should consume those variables instead of introducing local colors.

### Typography

- **Barlow Condensed 700–900:** display headlines, large figures, monogram and section titles.
- **Instrument Serif Italic:** commentary, quotations and financial editorial contrast.
- **DM Sans:** body copy, navigation and explanatory text.
- **Space Mono:** source labels, section indexes, timestamps and tabular data.

The font stack is loaded from Google Fonts with deliberate local fallbacks. Body copy remains 16px or larger; micro type is restricted to short metadata.

### Layout and depth

- Desktop rail occupies the left margin; editorial content begins after it rather than sitting underneath it.
- A 4/8px spacing rhythm drives every section, grid and control.
- Sections stay in normal flow. Fixed application chrome reserves its own offset.
- Faint watermarks (`19`, `41.3%`, `1974`) travel at 0.25× relative scroll speed.
- The gauge and pace chart are genuine SVG graphics. Financial bars use proportional CSS transforms.
- Card radius is restrained to 2–4px. Hairline borders are the elevation model; shadows are reserved for transient feedback.

## Interaction specification

### Lenis and native navigation

Lenis 1.1.20 is loaded progressively from jsDelivr. If available and reduced motion is not requested, it handles wheel smoothing and rail/return-link scrolling. Otherwise, native scrolling and native smooth anchor navigation remain functional.

The active section is calculated from each section's position relative to a 42%-of-viewport reading line. The selected rail link receives `aria-current="true"`. Overall document progress drives both the desktop track and the mobile horizontal bar.

### Theme switcher

The header control switches between Matchday Programme and Defcon 1. The selected theme:

- updates `data-theme` on the root element;
- swaps the outline sun/moon icon and accessible action label;
- updates the browser `theme-color` metadata;
- persists through `localStorage` when storage is available.

Theme selection still works for the current page if storage is blocked. The financial section retains its own audit palette in either theme.

### Language switcher

`DA` / `EN` names the language being switched to. The control retrieves `copy.en.json` or `copy.da.json`, caches the dictionary, and updates:

- all `data-i18n` text nodes;
- explicitly tagged accessible labels;
- document language, title and description;
- the two ticker lists;
- scenario names, notes and currency formats;
- decimal formatting in the relegation gauge.

Copy is inserted using `textContent`, never interpreted as HTML. Failed loads leave the current language intact and explain the HTTP-server requirement in a status toast.

### Financial comparison

The source-backed **Relegation scenario** totals −£350M. Selecting **Mitigation scenario** updates the total, five metric cards, five bar values and five proportional tracks from one state object.

The mitigation values (−£306M total, the sum of the five mitigation lines) are an **illustrative interactive comparison**, not supplied reporting, club guidance or audited data. This is disclosed beside the control, in the component matrix and in this README. The £1.1B debt and £417M transfer installments do not change because no alternative debt scenario was supplied.

### Victory drought clock

The last win is stored as the unambiguous UTC timestamp `2026-08-30T17:30:00Z`, equivalent to 19:30 CEST on 30 August 2026. The counter computes elapsed days, hours, minutes and seconds every second from the viewer's current time. It is an elapsed-time calculation, not a network-fed football result.

## Content provenance and limits

The page is a **designed editorial scenario**, not a live Manchester United data product.

- Match results, table standings, financial exposure, probabilities, debt and historical claims reproduce the supplied kickoff brief.
- Source names listed in the footer are the names provided in that brief. The prototype does not claim to have queried Premier League PulseLive, Opta or The Times.
- Numbers have not been independently verified or connected to a live feed.
- The kickoff brief supplies **no player-level ratings, minutes, duel percentages or blunder totals**. The Squad Flop Index therefore displays a deliberate pending state. Do not replace it with invented athlete judgments; populate it only from a verified FotMob/Sofascore extract.
- The alternative mitigation model is labelled illustrative everywhere it is described.

## Responsive and accessible behavior

- Rail navigation becomes a top progress indicator at 1100px and below.
- The hero becomes a single-column reading sequence on tablet and phone.
- Crisis cards, audit metrics, scenario controls, debt figures and the footer reorganize rather than scale down uniformly.
- The league table retains five essential columns; United's detailed record is nested in the club cell to avoid horizontal scrolling.
- Every interactive control is a native button or anchor with at least a 44px target and visible `:focus-visible` treatment.
- Meaningful states use text and shape as well as color. The ticker duplicate and decorative watermarks are hidden from assistive technology.
- Reduced motion disables Lenis, ticker animation, parallax and nonessential transitions while preserving all content, controls and final chart values.

## Extending the handoff

### Add verified player data

Add a repeated player-row template beneath `.squad-columns`, sourced from a verified local dataset. Each row needs jersey, name, position, minutes, duels won %, rating and defensive-error tally. Keep ratings as editorial sourced data, include the provider and extraction date, and remove the pending state only when at least one verified row exists.

### Replace illustrative financial comparisons

Edit the `financialData` object in `reference/vision.html`. Values are signed integers in pounds; bars normalize against £150M. If a comparison becomes sourced rather than illustrative, update both copy files, `components.md`, and this provenance section together.

### Add or revise editorial strings

Change the matching key in **both** copy JSON files and the English HTML fallback. Keys are dot-separated and resolved by `data-i18n`. For accessible names, use `data-i18n-aria`. Dynamic financial formatting belongs in the existing formatting functions rather than in copy strings.

### Reuse the design tokens

Link `tokens.css` from the new artifact and place theme-specific values only in `:root` and `:root[data-theme="dark"]`. Consume the semantic custom properties in components. Keep the financial audit tokens separate from ordinary light/dark surfaces.

## Known constraints

- Network access is required for the exact hosted fonts, Lenis enhancement and HTTP-served language files.
- There is no live sports API, persistence backend, authentication, export workflow or automated verification included in this static handoff.
- Player-level index data remains intentionally unpopulated pending a verified source.
- The mitigation comparison is illustrative; all other principal figures follow the supplied editorial brief.
