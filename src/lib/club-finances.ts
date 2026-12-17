/**
 * Sourced Manchester United plc club-finance figures for the editorial
 * baseline card in §03 Financial Abyss (issue #59). Every displayed amount
 * is derived from the constants below; the copy files hold no figures and
 * the card does not read status, simulation, snapshot or scenario data.
 *
 * Kept in a leaf module (relative imports only, no `@/` alias) so the
 * `node --test` suites can import it directly.
 */

export const UNITED_FINANCE_SOURCES = {
  fy2026ResultsRelease:
    "https://www.sec.gov/Archives/edgar/data/1549107/000110465926109806/tm2625945d1_ex99-1.htm",
  fy2026AnnualReport:
    "https://www.sec.gov/Archives/edgar/data/1549107/000110465926110384/manu-20260630x20f.htm",
  q1Fy2027Results:
    "https://www.sec.gov/Archives/edgar/data/1549107/000110465926129933/tm2630154d1_ex99-1.htm",
  fy2025AnnualReport:
    "https://www.sec.gov/Archives/edgar/data/1549107/000110465925091251/manu-20250630x20f.htm",
  fy2023AnnualReport:
    "https://www.sec.gov/Archives/edgar/data/1549107/000110465923112170/manu-20230630x20f.htm",
  fy2021AnnualReport:
    "https://www.sec.gov/Archives/edgar/data/1549107/000110465921117363/manu-20210630x20f.htm",
} as const;

export type UnitedFinanceSourceId = keyof typeof UNITED_FINANCE_SOURCES;

export interface AnnualNetLoss {
  readonly fiscalYear: number;
  /** Exact Form 20-F "Loss for the year" in £'000; positive means a loss. */
  readonly netLossThousands: number;
  readonly sourceId: UnitedFinanceSourceId;
}

/**
 * Seven consecutive annual net losses, FY2020–FY2026, each from the filing
 * that carries its unrounded £'000 figure. Cumulative losses are summed from
 * these exact thousands and never from per-year rounded £M values.
 */
export const UNITED_ANNUAL_NET_LOSSES: readonly AnnualNetLoss[] = [
  {
    fiscalYear: 2020,
    netLossThousands: 23_233,
    sourceId: "fy2021AnnualReport",
  },
  {
    fiscalYear: 2021,
    netLossThousands: 92_216,
    sourceId: "fy2021AnnualReport",
  },
  {
    fiscalYear: 2022,
    netLossThousands: 115_510,
    sourceId: "fy2023AnnualReport",
  },
  {
    fiscalYear: 2023,
    netLossThousands: 28_678,
    sourceId: "fy2023AnnualReport",
  },
  {
    fiscalYear: 2024,
    netLossThousands: 113_159,
    sourceId: "fy2025AnnualReport",
  },
  {
    fiscalYear: 2025,
    netLossThousands: 33_023,
    sourceId: "fy2025AnnualReport",
  },
  {
    fiscalYear: 2026,
    netLossThousands: 42_954,
    sourceId: "fy2026AnnualReport",
  },
] as const;

function netLossThousandsFor(fiscalYear: number): number {
  const entry = UNITED_ANNUAL_NET_LOSSES.find(
    (candidate) => candidate.fiscalYear === fiscalYear,
  );
  if (!entry) {
    throw new Error(`Missing annual net loss for FY${fiscalYear}`);
  }
  return entry.netLossThousands;
}

/**
 * FY2026 actuals, from the FY2026 Form 20-F (revenue and operating profit in
 * £M; net loss exact in £'000) and the 23 September 2026 results release.
 */
export const UNITED_FY2026_ACTUALS = {
  fiscalYear: 2026,
  periodEnd: "2026-06-30",
  resultsRelease: {
    sourceId: "fy2026ResultsRelease",
    date: "2026-09-23",
  },
  revenue: {
    millions: 677.6,
    sourceId: "fy2026AnnualReport",
    date: "2026-06-30",
  },
  operatingProfit: {
    millions: 22.635,
    sourceId: "fy2026AnnualReport",
    date: "2026-06-30",
  },
  netLoss: {
    thousands: netLossThousandsFor(2026),
    sourceId: "fy2026AnnualReport",
    date: "2026-06-30",
  },
} as const;

/** FY2027 revenue guidance, reiterated on 19 November 2026 (Q1 FY2027). */
export const UNITED_FY2027_GUIDANCE = {
  fiscalYear: 2027,
  lowMillions: 740,
  highMillions: 760,
  sourceId: "q1Fy2027Results",
  date: "2026-11-19",
} as const;

/** First fiscal year in the loss window (FY2020). */
export const UNITED_LOSS_WINDOW_START_YEAR =
  UNITED_ANNUAL_NET_LOSSES[0].fiscalYear;

/** Number of consecutive loss years in the window (7). */
export const UNITED_LOSS_YEAR_COUNT = UNITED_ANNUAL_NET_LOSSES.length;

/** Cumulative net loss from the unrounded £'000 entries (448,773). */
export const UNITED_CUMULATIVE_NET_LOSS_THOUSANDS =
  UNITED_ANNUAL_NET_LOSSES.reduce(
    (total, entry) => total + entry.netLossThousands,
    0,
  );

/** The same cumulative loss in £M before display rounding (448.773). */
export const UNITED_CUMULATIVE_NET_LOSS_MILLIONS =
  UNITED_CUMULATIVE_NET_LOSS_THOUSANDS / 1_000;

const LONG_DATE_EN_GB = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** A £M amount with the page's audited style: 677.6 → "£677.6M". */
export function formatMillions(millions: number): string {
  return `£${millions.toFixed(1)}M`;
}

/** A forward revenue range: 740–760 → "£740–760M" (en dash). */
export function formatGuidanceRange(
  lowMillions: number,
  highMillions: number,
): string {
  return `£${lowMillions}–${highMillions}M`;
}

/** An ISO calendar date in en-GB prose, UTC: "2026-11-19" → "19 November 2026". */
export function formatIsoDate(isoDate: string): string {
  return LONG_DATE_EN_GB.format(new Date(`${isoDate}T00:00:00.000Z`));
}
