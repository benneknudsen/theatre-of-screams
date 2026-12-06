# Component Matrix — Manchester United Crisis Archive v2

The canonical implementation is `reference/vision.html`. Shared theme values are defined in `tokens.css`; editorial strings live in `copy.en.json` and `copy.da.json`.

## Global anatomy

| Component | Location / selector | Layout rule | Interaction and state contract |
|---|---|---|---|
| Archive header | `.site-header` | Fixed 64px bar; 56px below 768px. Brand owns remaining width; status and controls do not shrink into the brand. | Blurred solid-tint backdrop, not glass cards. Theme and language controls retain 44px minimum targets and visible keyboard focus. |
| Brand return | `.brand` | Monogram plus one truncated archive line; archive text disappears only at the narrowest breakpoint. | Activates the same smooth return to Section 01 as the footer link. Focus is never removed. |
| Match status | `.match-status` | Single non-wrapping snapshot line beside the controls. | Static editorial snapshot, not a live-data promise. Hidden below 1100px to protect control reachability. |
| Breaking ribbon | `.breaking-ribbon`, `.ticker-track` | Fixed directly under the header; two identical lists form a seamless loop. | Duplicate list is `aria-hidden`. Animation stops under reduced motion, and the ribbon becomes manually scrollable. |
| Desktop section rail | `.section-rail` | Fixed left margin, vertically centered; five native anchor links in a stable numbered sequence. | Click uses Lenis when available and native smooth scrolling otherwise. Current section receives `aria-current="true"`, stronger text and an oxblood index. |
| Rail progress | `.rail-track`, `.rail-progress`, `.rail-dot` | A 1px vertical measure independent of link hit areas. | Fill scales from the top; dot translates within the measured track. Both derive from total document progress. Decorative and hidden from assistive technology. |
| Mobile progress | `.mobile-progress` | Three-pixel track fixed below the two-tier header, displayed at 1100px and below. | Horizontal scale, numeric `aria-valuenow` from 0–100. It replaces rather than miniaturizes the desktop rail. |
| Theme control | `#theme-toggle` | Square header button with one coherent outline icon family. | Switches Matchday Programme / Defcon 1, updates icon, accessible name, browser theme color and local storage. Storage failure does not block the in-memory state. |
| Language control | `#language-toggle` | Compact `DA` / `EN` action naming the destination language. | Fetches the matching JSON source, updates all tagged copy, ribbon, metadata, scenario figures and accessible names. Disabled with `aria-busy` during loading; failure produces an explanatory toast. |
| Watermark layer | `.watermark[data-depth]` | Oversized decorative type in the background; parent sections keep normal-flow content above it. | Scroll offset is 0.25× relative section travel. `aria-hidden`; transform removed under reduced motion. |
| Archival grid | `body::before` | Fixed 80px horizontal and vertical rules behind the page. | Non-interactive and theme-aware. No gradient wash or texture image is used. |

## 01 — The Barometer

| Component | Selector | Content / composition | States and implementation notes |
|---|---|---|---|
| Hero editorial block | `.hero-copy` | One technical rule, one dominant condensed heading, one italic serif comment and one scroll cue. | No competing second headline. Text wraps intentionally; no truncation or scripted scrambling. |
| Relegation gauge | `.gauge-svg` | Real 340×340 SVG with calibrated track, 41.3% arc, 60 generated ticks and centered value. | SVG has an accessible label and localized caption. Ticks are created with `createElementNS`, not injected into HTML. Reduced motion leaves the complete graphic intact. |
| Forecast statistics | `.hero-stats` | Three stacked numeral/caption fields separated by hairlines. | Values come from the supplied brief; Danish decimal and ordinal formats are carried in `copy.da.json`. Numbers remain non-wrapping. |

## 02 — Crisis Radar

| Component | Selector | Desktop geometry | Interaction and state contract |
|---|---|---|---|
| Bento register | `.crisis-grid` | Twelve-column grid: clock 7 / mountain 5, record 5 / fixtures 7. All stack below 900px. | Cards share one radius and border elevation model. Hover only strengthens the hairline; content never moves. |
| Victory drought clock | `.clock`, `#clock-*` | Four equal fields; two-by-two below 768px. | Updates every second from the explicit UTC instant equivalent to 30 Aug 2026, 19:30 CEST. Zero-pads hours/minutes/seconds and supports more than 99 days. |
| 40-point comparison | `.pace-chart` | A real responsive SVG with two proportional tracks and a 0–1.5 PPG scale. | Current 0.62 PPG is alarm red; required 1.28 PPG is historical gold. Supporting labels are localized inside the SVG. |
| Historic record | `.record-card` | Large numeral, serif explanation, compact historic footnote. | Pure editorial content; no invented live counter. The year remains 1921 in the source text; the separate watermark references 1974 as an archival motif. |
| Fixture polarity | `.fixture-list` | Two ruled rows, each with type, match, venue and interpretation. | Labels, results and context are supplied source content. No fake ticket, reminder or streaming actions. |

## 03 — Forensic Financial Audit

| Component | Selector | Composition | States and implementation notes |
|---|---|---|---|
| Nocturnal audit frame | `.finance-inner` | Layered near-black oxblood surfaces retained in both themes, with a 120px ledger grid. | Readable text tokens are independently assigned; this is not a flat red banner.
| Scenario total | `#audit-total` | Right-aligned display figure on wide screens; left-aligned when stacked. | `aria-live` is carried by the scenario note, avoiding repeated announcement of every animation frame. |
| Scenario control | `.scenario-switch` | Two-button group with text labels and 44px targets. One column below 420px. | `aria-pressed` exposes selection. Relegation is the source-backed default; mitigation is explicitly labelled illustrative. |
| Exposure bars | `.audit-bars` | Five labelled CSS data tracks and right-aligned tabular values. | Scale is absolute loss / £150M, so relative magnitudes remain truthful. Bars animate with transform only, never width. Labels wrap before values can collide.
| Audit metric cards | `.audit-grid`, `.audit-card` | Six-column asymmetric grid; broadcast receives extra weight. Cards become two-column and then single-column. | Selected scenario commits to one local state, then updates cards, bars and total from the same values. Figures animate for at most 380ms; reduced motion sets final values immediately. |
| Balance-sheet callout | `.balance-sheet` | Editorial statement plus two strongly separated liabilities. | £1.1B gross debt and £417M installments stay constant across scenario comparison because no alternate values are supplied. |

### Financial scenario values

The default values reproduce the brief exactly. The comparison exists to satisfy the interactive comparison brief without disguising itself as an additional source.

| Metric | Relegation (source brief) | Mitigation (illustrative model) |
|---|---:|---:|
| Adidas partnership | −£42M | −£36M |
| Broadcast rights | −£150M | −£132M |
| Merit & prizes | −£56M | −£48M |
| Matchday & hospitality | −£50M | −£46M |
| Commercial fallout | −£52M | −£44M |
| **Total** | **−£350M** | **−£250M** |

## 04 — Drop Zone

| Component | Selector | Layout rule | Interaction and state contract |
|---|---|---|---|
| League register | `.league-table` | Semantic table with fixed column proportions and non-wrapping tabular figures. United's detailed record sits within the club cell rather than adding a mobile-breaking column. | No invented sorting, pagination or controls. Static editorial standings remain a table at every width. |
| Relegation divider | `.relegation-rule` | Full-width text rule with a directional glyph. | Uses text and an arrow as well as color; it is not a color-only boundary. |
| Manchester United row | `.united-row` | Tinted row, alarm-colored club and points, detailed W/D/L and goals record, destination outlined label. | Text and border reinforce the alert. Destination is archived scenario copy, not a feed-driven status. |

## 05 — Squad Flop Index

| Component | Selector | Layout rule | Interaction and state contract |
|---|---|---|---|
| Metric schema | `.squad-columns` | Six data columns on desktop; primary identity fields retained on mobile. | Establishes the required data contract without rendering fictitious rows. |
| Empty evidence state | `.squad-empty` | Two-column message and source requirement, stacked on mobile. | Honest, readable and actionable. The brief supplies no player ratings, so no real athlete is assigned an invented score, minute count or error tally. Populate only from a verified extract. |

## Footer and feedback

| Component | Selector | Behavior |
|---|---|---|
| Historical quotation | `.historical-quote` | Large Instrument Serif counterpoint to the condensed section headings; includes a named source and date. |
| Editorial disclosure | `.source-note`, `.disclaimer` | Separates named editorial sources from the prototype's lack of independent verification. |
| Return action | `.back-link` | Native anchor with Lenis enhancement, keyboard focus and a bounded functional SVG icon. |
| Toast | `#toast` | Reserved for operational feedback such as unavailable language files. Native `hidden` semantics are always respected; automatic dismissal does not interrupt the page. |

## Responsive and accessibility contract

- Breakpoints reorganize at 1100px (rail), 900px (hero, crisis and finance), 768px (phone), and 420px (narrow phone).
- Content stays in normal flow. Fixed chrome reserves explicit space; watermarks and decorative grid layers are the only overlapping background elements.
- Body copy is at least 16px, with 1.5–1.75 line height and controlled reading widths. Compact mono labels are reserved for metadata, not long-form reading.
- All actions are native anchors or buttons, keyboard reachable, visibly focused and at least 44px high.
- Both themes define foreground, background, border, muted text and focus independently. Financial surfaces use their own high-contrast nocturnal tokens.
- Lenis, the ticker, parallax, scenario transitions and CSS transitions are reduced-motion aware. Content and controls do not depend on animation.
- Google Fonts and Lenis are network enhancements. Local fallback fonts, native scrolling and complete English HTML keep the document readable if either request fails.
