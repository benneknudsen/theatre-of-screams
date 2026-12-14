# The Theatre of Screams — Manchester United Crisis Archive

> An editorial forensic dossier mapping Manchester United's projected relegation battle across the 2026/27 Premier League campaign.

**Live Deployment:** [https://theatreofscreams.live](https://theatreofscreams.live)  
**Repository:** [https://github.com/benneknudsen/theatre-of-screams](https://github.com/benneknudsen/theatre-of-screams)

---

## Overview

*The Theatre of Screams* is a high-craft editorial data dashboard that treats Manchester United's historically catastrophic 2026/27 season as a corporate bankruptcy and sports collapse investigation. Styled like an investigation dossier from *The Athletic* or *The New York Times*, it combines real-time Premier League data with forensic financial projections and Opta statistical models.

The project demonstrates advanced **Next.js 16 App Router (Turbopack)** patterns, custom SVG data visualisations built without heavyweight charting libraries, client-side snapshot state management, and strict **WCAG 2.2 AA** accessibility.

---

## Key Features

### 1. Matchday Snapshot State Engine
The dashboard includes an interactive snapshot state engine (`SnapshotContext`), allowing users to switch between two canonical timeline states:
- **Pre-Match (Round 13 Baseline):** 19th place, 8 points, −14 goal difference, 41.3% relegation probability, and a 96-day win drought.
- **Post-Coventry (Present Day):** The confirmed 3–1 victory over Coventry City lifting the club to 17th place, 11 points, breaking the win drought (0 days), and securing **+£140M in downside relief**.

### 2. Live PulseLive Premier League Integration
- Fetches official Premier League table standings via PulseLive API routes.
- Strict schema validation with **Zod** (`src/lib/types/premier-league.ts`).

### 3. Custom SVG & Data Visualisation Craft
- **§01 Opta Relegation Gauge:** A mathematical 340×340 half-circle SVG gauge (`strokeDasharray`, 180° sweep, 13 tick marks, moving alarm needle).
- **§02 Clock of Despair:** A live 1-second interval counter tracking days, hours, minutes and seconds since the previous win, with a drought-broken relief mode.
- **§02 Survival Mountain:** Dynamic PPG tracker projecting the pace required to reach the traditional 40-point safety mark (1.28 PPG reduced to 1.21 PPG).
- **§03 Forensic Financial Abyss:** A nocturnal audit ledger (`#160B0F`) that remains dark across both themes. Visualises a 5-pillar revenue contraction model (A.01–A.05) scaled against an absolute £150M divisor, comparing gross exposure (−£350M) against contractual player wage mitigations (−£250M).
- **§04 The Drop Zone:** Full semantic standings table with responsive mobile layout and inline cell labels.

### 4. Dual Editorial Design Themes
- **Matchday Programme:** High-contrast archival newsprint palette (`#FAF5EB` cream canvas, `#0E0709` deep carbon text, `#DA291C` Manchester alarm red).
- **Defcon 1:** Emergency tactical dark mode (`#0B0406` void canvas, glowing neon accents, elevated surface borders).

---

## Tech Stack & Architecture

- **Framework:** Next.js 16.5.0 (App Router, Turbopack, Partial Prerendering, Cache Components)
- **Language:** TypeScript 5.9 (Strict Mode)
- **Styling:** Tailwind CSS v4 + Design Tokens via `@theme` & CSS custom properties
- **Typography:** Barlow Condensed (Display), Instrument Serif (Editorial quotes), Space Mono (Financial & stat figures), DM Sans (Body copy)
- **Smooth Scrolling:** Lenis 1.3 (`SmoothScroll.tsx`) with automatic `prefers-reduced-motion` detection
- **Icons:** Lucide React
- **Validation:** Zod 4
- **SEO & Social:** Dynamic edge-compatible OpenGraph (`/opengraph-image`), Twitter Card, dynamic app icon (`/icon`), `robots.ts`, and `sitemap.ts`.

---

## Project Structure

```
src/
├── app/
│   ├── icon.tsx           # Dynamic SVG-backed 32x32 app icon
│   ├── opengraph-image.tsx# Dynamic 1200x630 editorial OG image
│   ├── twitter-image.tsx  # Dynamic Twitter card export
│   ├── robots.ts          # Search crawler directives
│   ├── sitemap.ts         # Automated sitemap generator
│   ├── layout.tsx         # Root layout with font definitions & theme bootstrap
│   └── page.tsx           # Complete dashboard assembly page
├── components/
│   ├── abyss/             # §03 Financial loss waterfall & balance sheet components
│   ├── archive/           # §04 Drop zone table & absurdity index
│   ├── layout/            # Header, StickySectionRail, ThemeSwitch, SmoothScroll
│   ├── radar/             # §02 ClockOfDespair, SurvivalMountain
│   ├── sections/          # Major composite sections (§01 Hero, §02 Radar, etc.)
│   └── ui/                # TrendBadge, Pills, SectionHeading primitives
├── context/
│   └── SnapshotContext.tsx# Present day vs Pre-match timeline state machine
├── lib/
│   ├── api/premier-league.ts # PulseLive fetcher with custom origin headers
│   └── data-transformer.ts   # Standings and delta calculations
└── types/
    └── snapshot.ts        # Data contracts for metric states
```

---

## Getting Started

### Prerequisites
- Node.js 20+ (tested on Node 22)
- npm (the lockfile is `package-lock.json`; there is no pnpm/yarn lock)

### Installation

```bash
git clone https://github.com/benneknudsen/theatre-of-screams.git
cd theatre-of-screams
npm install
```

### Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the live dashboard.

### Verification Gate

Run the complete production validation suite — `npm run check` runs the whole chain: `next typegen`, `tsc --noEmit`, ESLint, every `test:*` suite in `package.json` (each a `node --test` run; the list in `package.json` is the source of truth) and the production build:

```bash
npm run check
```

All tests are `node --test` over pure modules — no network, no browser, no secrets.

---

## License

MIT © 2026 Benjamin Schou
