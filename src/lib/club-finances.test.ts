import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import {
  UNITED_ANNUAL_NET_LOSSES,
  UNITED_CUMULATIVE_NET_LOSS_MILLIONS,
  UNITED_CUMULATIVE_NET_LOSS_THOUSANDS,
  UNITED_FINANCE_SOURCES,
  UNITED_FY2026_ACTUALS,
  UNITED_FY2027_GUIDANCE,
  UNITED_LOSS_WINDOW_START_YEAR,
  UNITED_LOSS_YEAR_COUNT,
  formatGuidanceRange,
  formatIsoDate,
  formatMillions,
} from "./club-finances.ts";
import { copyFacts, fillTemplate } from "./copy-facts.ts";
import { benchmarkAxisTicks } from "./chart-axis.ts";
import { largestLossId } from "./largest-loss.ts";
import { principalLossesFor } from "./principal-losses.ts";
import type { Status } from "./status.ts";
import type { Simulation } from "./simulation.ts";

const ROOT = new URL("../../", import.meta.url);

function readCommittedJson<T>(name: string): T {
  return JSON.parse(
    readFileSync(join(ROOT.pathname, "src", "data", name), "utf8"),
  ) as T;
}

const status = readCommittedJson<Status>("status.json");
const simulation = readCommittedJson<Simulation>("simulation.json");

const NEW_FACT_KEYS = [
  "unitedRevenue",
  "unitedOperatingProfit",
  "unitedNetLoss",
  "unitedCumulativeLoss",
  "lossYearCount",
  "actualYear",
  "guidanceYear",
  "lossWindowStartYear",
  "guidanceDate",
] as const;

const EXPECTED_SOURCES = {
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

function financesOf(name: string): Record<string, string> {
  const parsed = JSON.parse(
    readFileSync(ROOT.pathname + `docs/design/${name}`, "utf8"),
  ) as { finance: { finances: Record<string, string> } };
  return parsed.finance.finances;
}

function componentSource(name: string): string {
  return readFileSync(ROOT.pathname + `src/components/${name}`, "utf8");
}

test("seven-year calculation sums unrounded £'000 values, never per-year rounded £M", () => {
  assert.deepEqual(
    UNITED_ANNUAL_NET_LOSSES.map((entry) => entry.fiscalYear),
    [2020, 2021, 2022, 2023, 2024, 2025, 2026],
  );
  assert.deepEqual(
    UNITED_ANNUAL_NET_LOSSES.map(
      ({ fiscalYear, netLossThousands, sourceId }) => [
        fiscalYear,
        netLossThousands,
        sourceId,
      ],
    ),
    [
      [2020, 23_233, "fy2021AnnualReport"],
      [2021, 92_216, "fy2021AnnualReport"],
      [2022, 115_510, "fy2023AnnualReport"],
      [2023, 28_678, "fy2023AnnualReport"],
      [2024, 113_159, "fy2025AnnualReport"],
      [2025, 33_023, "fy2025AnnualReport"],
      [2026, 42_954, "fy2026AnnualReport"],
    ],
  );
  assert.equal(UNITED_ANNUAL_NET_LOSSES.length, 7);
  assert.equal(UNITED_LOSS_YEAR_COUNT, 7);
  assert.equal(UNITED_LOSS_WINDOW_START_YEAR, 2020);
  for (const entry of UNITED_ANNUAL_NET_LOSSES) {
    assert.ok(
      entry.netLossThousands > 0,
      `FY${entry.fiscalYear} must be a loss`,
    );
  }

  const exactSum = 23_233 + 92_216 + 115_510 + 28_678 + 113_159 + 33_023 + 42_954;
  assert.equal(exactSum, 448_773);
  assert.equal(
    UNITED_CUMULATIVE_NET_LOSS_THOUSANDS,
    UNITED_ANNUAL_NET_LOSSES.reduce(
      (total, entry) => total + entry.netLossThousands,
      0,
    ),
  );
  assert.equal(UNITED_CUMULATIVE_NET_LOSS_THOUSANDS, 448_773);
  assert.equal(UNITED_CUMULATIVE_NET_LOSS_MILLIONS, 448.773);
  assert.equal(
    formatMillions(UNITED_CUMULATIVE_NET_LOSS_MILLIONS),
    "£448.8M",
  );

  // Rounded-per-year arithmetic would be 448.8 £M, not the unrounded 448.773.
  const roundedPerYear = UNITED_ANNUAL_NET_LOSSES.reduce(
    (total, entry) =>
      total + Math.round((entry.netLossThousands / 1_000) * 10) / 10,
    0,
  );
  assert.notEqual(roundedPerYear, UNITED_CUMULATIVE_NET_LOSS_MILLIONS);
});

test("source metadata resolves every figure to its exact SEC filing", () => {
  assert.deepEqual(UNITED_FINANCE_SOURCES, EXPECTED_SOURCES);
  for (const url of Object.values(UNITED_FINANCE_SOURCES)) {
    assert.ok(
      url.startsWith("https://www.sec.gov/"),
      `not an SEC URL: ${url}`,
    );
  }

  const expectedLossSourceByYear: Record<number, string> = {
    2020: EXPECTED_SOURCES.fy2021AnnualReport,
    2021: EXPECTED_SOURCES.fy2021AnnualReport,
    2022: EXPECTED_SOURCES.fy2023AnnualReport,
    2023: EXPECTED_SOURCES.fy2023AnnualReport,
    2024: EXPECTED_SOURCES.fy2025AnnualReport,
    2025: EXPECTED_SOURCES.fy2025AnnualReport,
    2026: EXPECTED_SOURCES.fy2026AnnualReport,
  };
  for (const entry of UNITED_ANNUAL_NET_LOSSES) {
    assert.ok(entry.sourceId in UNITED_FINANCE_SOURCES);
    assert.equal(
      UNITED_FINANCE_SOURCES[entry.sourceId],
      expectedLossSourceByYear[entry.fiscalYear],
      `FY${entry.fiscalYear}`,
    );
  }

  for (const [label, metric] of [
    ["revenue", UNITED_FY2026_ACTUALS.revenue],
    ["operating profit", UNITED_FY2026_ACTUALS.operatingProfit],
    ["net loss", UNITED_FY2026_ACTUALS.netLoss],
  ] as const) {
    assert.ok(
      metric.sourceId in UNITED_FINANCE_SOURCES,
      `${label} source id`,
    );
    assert.match(metric.date, /^\d{4}-\d{2}-\d{2}$/, `${label} date`);
    assert.ok(formatIsoDate(metric.date).length > 0, `${label} date formats`);
  }
  assert.ok(
    UNITED_FY2026_ACTUALS.resultsRelease.sourceId in UNITED_FINANCE_SOURCES,
  );
  assert.match(UNITED_FY2026_ACTUALS.resultsRelease.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(
    UNITED_FY2026_ACTUALS.resultsRelease.date,
    "2026-09-23",
  );
  assert.ok(UNITED_FY2027_GUIDANCE.sourceId in UNITED_FINANCE_SOURCES);
  assert.equal(UNITED_FY2027_GUIDANCE.date, "2026-11-19");
  assert.equal(formatIsoDate(UNITED_FY2027_GUIDANCE.date), "19 November 2026");
});

test("guidance label composes the en-dash range and en-GB date from ISO", () => {
  assert.equal(
    formatGuidanceRange(
      UNITED_FY2027_GUIDANCE.lowMillions,
      UNITED_FY2027_GUIDANCE.highMillions,
    ),
    "£740–760M",
  );
  assert.equal(formatGuidanceRange(1, 2), "£1–2M");
  assert.equal(formatIsoDate("2026-11-19"), "19 November 2026");
  assert.equal(formatIsoDate("2026-01-02"), "2 January 2026");

  const facts = copyFacts(status, simulation);
  assert.equal(facts.guidanceDate, "19 November 2026");
  const en = financesOf("copy.en.json");
  const da = financesOf("copy.da.json");
  assert.equal(
    fillTemplate(en.periodGuidance, facts),
    "FY2027 forecast, reiterated 19 November 2026",
  );
  assert.ok(en.periodGuidance.includes("{{guidanceYear}}"));
  assert.ok(en.periodGuidance.includes("{{guidanceDate}}"));
  assert.ok(da.periodGuidance.includes("{{guidanceDate}}"));
  assert.ok(!/November|2026/.test(en.periodGuidance));
  assert.ok(!/November|2026/.test(da.periodGuidance));
});

test("displayed FY2026 figures use uppercase M and the sourced values", () => {
  const facts = copyFacts(status, simulation);
  assert.equal(facts.unitedRevenue, "£677.6M");
  assert.equal(facts.unitedOperatingProfit, "£22.6M");
  assert.equal(facts.unitedNetLoss, "£43.0M");
  assert.equal(facts.unitedCumulativeLoss, "£448.8M");
  assert.equal(
    formatMillions(UNITED_FY2026_ACTUALS.revenue.millions),
    "£677.6M",
  );
  assert.equal(
    formatMillions(UNITED_FY2026_ACTUALS.operatingProfit.millions),
    "£22.6M",
  );
  assert.equal(
    formatMillions(UNITED_FY2026_ACTUALS.netLoss.thousands / 1_000),
    "£43.0M",
  );
  for (const value of [
    facts.unitedRevenue,
    facts.unitedOperatingProfit,
    facts.unitedNetLoss,
    facts.unitedCumulativeLoss,
  ]) {
    assert.match(value, /^£\d+\.\dM$/);
    assert.ok(!value.endsWith("m"), `lowercase m in ${value}`);
  }
});

const ENGLISH_NUMBER_WORD =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/i;
const DANISH_NUMBER_WORD =
  /\b(en|et|to|tre|fire|fem|seks|syv|otte|ni|ti|elleve|tolv|tretten|fjorten|femten|seksten|sytten|atten|nitten|tyve|tredive|fyrre|halvtreds|tres|halvfjerds|firs|halvfems|første|anden|tredje|fjerde|femte|sjette|syvende|ottende|niende|tiende)\b/i;

function placeholdersOf(value: string): string[] {
  return [...value.matchAll(/\{\{(\w+)\}\}/g)]
    .map((match) => match[1])
    .sort();
}

test("finance.finances copy contract: parity, no literal figures and full resolution", () => {
  const en = financesOf("copy.en.json");
  const da = financesOf("copy.da.json");
  assert.ok(en && typeof en === "object");
  assert.ok(da && typeof da === "object");
  assert.deepEqual(Object.keys(da), Object.keys(en));

  for (const key of Object.keys(en)) {
    assert.equal(typeof en[key], "string", `en.${key}`);
    assert.equal(typeof da[key], "string", `da.${key}`);
    assert.deepEqual(
      placeholdersOf(da[key]),
      placeholdersOf(en[key]),
      `placeholder parity for ${key}`,
    );
    for (const [lang, template] of [
      ["en", en[key]],
      ["da", da[key]],
    ] as const) {
      const stripped = template.replace(/\{\{[^}]*\}\}/g, "");
      assert.ok(
        !/\d/.test(stripped),
        `${lang}.${key} contains a digit: ${template}`,
      );
      const numberWord =
        lang === "en" ? ENGLISH_NUMBER_WORD : DANISH_NUMBER_WORD;
      assert.ok(
        !numberWord.test(stripped),
        `${lang}.${key} contains a number word: ${template}`,
      );
    }
  }

  const facts = copyFacts(status, simulation);
  for (const [lang, object] of [
    ["en", en],
    ["da", da],
  ] as const) {
    for (const [key, template] of Object.entries(object)) {
      const resolved = fillTemplate(template, facts);
      assert.ok(
        !resolved.includes("undefined"),
        `${lang}.${key} rendered undefined: ${resolved}`,
      );
      assert.ok(
        !resolved.includes("{{"),
        `${lang}.${key} left a placeholder: ${resolved}`,
      );
    }
  }
});

test("club-finance facts are independent of scenario, snapshot and matchday changes", () => {
  const mutatedStatus: Status = {
    ...status,
    gameweek: status.gameweek + 5,
    previousGameweek: status.previousGameweek + 4,
    played: status.played + 5,
    points: status.points + 15,
    position: 20,
    lastMatch: status.lastMatch
      ? {
          ...status.lastMatch,
          gameweek: status.gameweek + 5,
          opponent: "Fixture Rival",
          score: "5-0",
          goalsFor: 5,
          goalsAgainst: 0,
        }
      : null,
    nextMatch: null,
    form: {
      previous: {
        ...status.form.previous,
        position: 18,
        points: status.form.previous.points + 3,
      },
      current: {
        ...status.form.current,
        position: 20,
        points: status.form.current.points + 15,
        played: status.form.current.played + 5,
      },
    },
  };
  const mutatedSimulation: Simulation = {
    ...simulation,
    delta: 42,
    model: {
      ...simulation.model,
      runs: 123,
      generatedAt: "2030-01-01T00:00:00.000Z",
    },
    snapshots: {
      previous: {
        ...simulation.snapshots.previous,
        throughGameweek: 1,
        pointsAtCutoff: 0,
        positionAtCutoff: 20,
        relegationProbability: 91.2,
      },
      current: {
        ...simulation.snapshots.current,
        throughGameweek: 30,
        pointsAtCutoff: 60,
        positionAtCutoff: 1,
        relegationProbability: 3.4,
      },
    },
  };

  const baseFacts = copyFacts(status, simulation);
  const mutatedFacts = copyFacts(mutatedStatus, mutatedSimulation);
  assert.notEqual(baseFacts.probability, mutatedFacts.probability);
  for (const key of NEW_FACT_KEYS) {
    assert.equal(
      baseFacts[key],
      mutatedFacts[key],
      `${key} must not depend on status or simulation`,
    );
    assert.notEqual(baseFacts[key], undefined, `missing fact ${key}`);
  }

  const component = componentSource("abyss/ClubFinances.tsx");
  for (const token of [
    "useSnapshot",
    "SnapshotContext",
    "useState",
    "principalLossesFor",
    "SCENARIO_TOTALS",
    "scenarioValue",
    "scenarioFacts",
    "reliefFor",
    '"use client"',
  ]) {
    assert.ok(
      !component.includes(token),
      `ClubFinances.tsx must not contain ${token}`,
    );
  }
});

test("ClubFinances is wired into §03 between the balance sheet and the footnotes", () => {
  const abyss = componentSource("sections/FinancialAbyss.tsx");
  const balanceIndex = abyss.indexOf("BALANCE_FIGURES.map(");
  const cardIndex = abyss.indexOf("<ClubFinances");
  const exposureIndex = abyss.indexOf("copy.finance.exposureNote");
  assert.ok(balanceIndex >= 0, "balance-sheet block marker missing");
  assert.ok(cardIndex >= 0, "<ClubFinances /> not rendered");
  assert.ok(exposureIndex >= 0, "exposureNote footnote marker missing");
  assert.ok(
    balanceIndex < cardIndex,
    "<ClubFinances /> must follow the balance-sheet block",
  );
  assert.ok(
    cardIndex < exposureIndex,
    "<ClubFinances /> must precede the exposureNote footnote",
  );
  assert.ok(
    abyss.includes(
      'import { ClubFinances } from "@/components/abyss/ClubFinances";',
    ),
    "FinancialAbyss must import ClubFinances",
  );

  const component = componentSource("abyss/ClubFinances.tsx");
  assert.ok(component.includes("copyFacts(status, simulation)"));
  for (const key of Object.keys(financesOf("copy.en.json"))) {
    assert.ok(
      component.includes(`fillTemplate(copy.finance.finances.${key}, COPY_FACTS)`),
      `ClubFinances must fill copy.finance.finances.${key} with COPY_FACTS`,
    );
  }
  assert.ok(component.includes("UNITED_FINANCE_SOURCES["));
  assert.ok(component.includes('target="_blank"'));
  assert.ok(component.includes('rel="noopener noreferrer"'));
  assert.ok(component.includes("<table"));
  assert.ok(component.includes("<caption"));
  assert.ok(component.includes('scope="col"'));
  assert.ok(component.includes('scope="row"'));
  assert.ok(
    component.includes("whitespace-normal"),
    "caption/value copy must wrap instead of clipping",
  );
  assert.ok(
    !component.includes("overflow-x-auto"),
    "ClubFinances.tsx must not rely on horizontal scrolling",
  );
  assert.ok(
    !component.includes("min-w-["),
    "ClubFinances.tsx must not force a minimum width wider than mobile",
  );
  assert.ok(
    component.includes("sm:hidden"),
    "ClubFinances must render the stacked mobile layout below sm",
  );
  assert.ok(
    component.includes("hidden sm:"),
    "ClubFinances must render the table layout from sm up",
  );
});

test("the gate runs the club-finances suite right after test:finance", () => {
  const pkg = JSON.parse(
    readFileSync(ROOT.pathname + "package.json", "utf8"),
  ) as { scripts: Record<string, string> };
  assert.equal(
    pkg.scripts["test:clubfinances"],
    "node --test --experimental-strip-types src/lib/club-finances.test.ts",
  );
  const check = pkg.scripts.check;
  const financeIndex = check.indexOf("npm run test:finance");
  const clubIndex = check.indexOf("npm run test:clubfinances");
  assert.ok(financeIndex >= 0, "test:finance missing from check");
  assert.ok(clubIndex > financeIndex, "test:clubfinances must follow test:finance");
  assert.equal(
    check.slice(
      financeIndex,
      clubIndex + "npm run test:clubfinances".length,
    ),
    "npm run test:finance && npm run test:clubfinances",
  );
});

test("chart axes and largest-loss helper share one readable scale (#78)", () => {
  assert.deepEqual(benchmarkAxisTicks(), ["0", "0.5", "1.0", "1.5", "2.0"]);

  const categories = principalLossesFor(copyFacts(status, simulation));
  assert.equal(largestLossId(categories, "relegation"), "broadcast");
  assert.equal(largestLossId(categories, "mitigation"), "broadcast");

  const hero = componentSource("sections/HeroBarometer.tsx");
  for (const label of ["0", "50%", "100%"]) {
    assert.match(
      hero,
      new RegExp(`<text[^>]*>${label.replace("%", "\\%")}</text>`),
      `HeroBarometer must render ${label} as an SVG text label`,
    );
  }

  const radar = componentSource("sections/CrisisRadar.tsx");
  assert.ok(
    radar.includes("benchmarkAxisTicks"),
    "CrisisRadar must render the shared benchmark axis ticks",
  );

  const waterfall = componentSource("abyss/LossWaterfall.tsx");
  for (const needle of [
    "largestLossId",
    "Largest loss",
    "Other losses",
  ]) {
    assert.ok(
      waterfall.includes(needle),
      `LossWaterfall must include ${needle}`,
    );
  }
  const chartLabel = (
    JSON.parse(
      readFileSync(ROOT.pathname + "docs/design/copy.en.json", "utf8"),
    ) as { finance: { chartLabel: string } }
  ).finance.chartLabel;
  const heading = waterfall.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? "";
  const resolvedHeading = heading.replace(
    "{copy.finance.chartLabel}",
    chartLabel,
  );
  assert.ok(
    heading.includes("copy.finance.chartLabel"),
    "LossWaterfall heading must contain copy.finance.chartLabel",
  );
  assert.ok(
    !resolvedHeading.includes(`${chartLabel} · £M`),
    "LossWaterfall heading must not duplicate the unit as '£ million · £M'",
  );
  assert.ok(
    !resolvedHeading.includes("£ million · £M"),
    "LossWaterfall heading must not show '£ million · £M'",
  );
  assert.ok(
    !waterfall.includes('"broadcast"'),
    "LossWaterfall must derive the largest loss instead of hardcoding broadcast",
  );

  const abyss = componentSource("sections/FinancialAbyss.tsx");
  for (const needle of [
    "formatMillions(",
    "formatFullMillions(",
    "largestLossId",
  ]) {
    assert.ok(
      abyss.includes(needle),
      `FinancialAbyss must include ${needle}`,
    );
  }
});
