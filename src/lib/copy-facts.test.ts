import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { copyFacts, fillTemplate, scenarioFacts } from "./copy-facts.ts";
import {
  MITIGATION_RELIEF,
  PRINCIPAL_LOSS_VALUES,
  SCENARIO_TOTALS,
  principalLossesFor,
  scenarioTotal,
} from "./principal-losses.ts";
import {
  decomposeRoundProbabilities,
  formatPercentagePoints,
  roundSumsToDelta,
} from "./round-decomposition.ts";
import {
  grossExposure,
  probabilityTrend,
  probabilityTrendNote,
  rescuePath,
  survivalBlock,
} from "./season-facts.ts";
import type { FormEntry, Status, StatusTableRow } from "./status.ts";
import type { Simulation } from "./simulation.ts";

/**
 * Every status and simulation below is an explicit fixture. Nothing is read
 * from the committed data files, so the next finished matchday cannot break
 * this suite: the same assertions are made against MD14, MD15 and MD16.
 */

function formEntry(overrides: Partial<FormEntry> & { played: number }): FormEntry {
  return {
    position: 19,
    points: 11,
    won: 2,
    drawn: 5,
    lost: overrides.played - 7,
    goalsFor: 18,
    goalsAgainst: 30,
    lastFive: [],
    lastWin: null,
    winlessRun: 0,
    concededLastThree: 7,
    concededSeasonFirstThree: 6,
    manager: {
      firstGameweek: 11,
      matches: 4,
      points: 3,
      conceded: 11,
      firstThree: { points: 0, conceded: 10 },
    },
    ...overrides,
  };
}

/** MD13: eight points, last win at home to Ipswich in gameweek 2. */
const FORM_MD13 = formEntry({
  played: 13,
  points: 8,
  won: 1,
  goalsFor: 15,
  goalsAgainst: 29,
  lastFive: [
    {
      gameweek: 13,
      opponent: "Newcastle United",
      atHome: false,
      score: "1-2",
      goalsFor: 1,
      goalsAgainst: 2,
      outcome: "L",
    },
  ],
  lastWin: {
    gameweek: 2,
    opponent: "Ipswich Town",
    atHome: true,
    score: "5-2",
    kickoff: 1788103800000,
  },
  winlessRun: 11,
  concededLastThree: 10,
  manager: {
    firstGameweek: 11,
    matches: 3,
    points: 0,
    conceded: 10,
    firstThree: { points: 0, conceded: 10 },
  },
});

/** MD14: the Coventry win, eleven points, winless run ended. */
const FORM_MD14 = formEntry({
  played: 14,
  lastFive: [
    {
      gameweek: 14,
      opponent: "Coventry City",
      atHome: true,
      score: "3-1",
      goalsFor: 3,
      goalsAgainst: 1,
      outcome: "W",
    },
  ],
  lastWin: {
    gameweek: 14,
    opponent: "Coventry City",
    atHome: true,
    score: "3-1",
    kickoff: 1796488500000,
  },
});

/** MD15: the Palace defeat, still eleven points. */
const FORM_MD15 = formEntry({
  played: 15,
  lost: 8,
  goalsFor: 19,
  goalsAgainst: 32,
  lastFive: [
    {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: "1-2",
      goalsFor: 1,
      goalsAgainst: 2,
      outcome: "L",
    },
    {
      gameweek: 14,
      opponent: "Coventry City",
      atHome: true,
      score: "3-1",
      goalsFor: 3,
      goalsAgainst: 1,
      outcome: "W",
    },
  ],
  lastWin: {
    gameweek: 14,
    opponent: "Coventry City",
    atHome: true,
    score: "3-1",
    kickoff: 1796488500000,
  },
  winlessRun: 1,
  concededLastThree: 5,
  manager: {
    firstGameweek: 11,
    matches: 5,
    points: 3,
    conceded: 13,
    firstThree: { points: 0, conceded: 10 },
  },
});

/** MD16: won 2–0 away at Arsenal, sixteen played, fourteen points. */
const FORM_MD16 = formEntry({
  played: 16,
  won: 3,
  lost: 8,
  points: 14,
  goalsFor: 21,
  goalsAgainst: 32,
  lastFive: [
    {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: "2-0",
      goalsFor: 2,
      goalsAgainst: 0,
      outcome: "W",
    },
  ],
  lastWin: {
    gameweek: 16,
    opponent: "Arsenal",
    atHome: false,
    score: "2-0",
    kickoff: 1797784200000,
  },
  concededLastThree: 3,
  manager: {
    firstGameweek: 11,
    matches: 6,
    points: 6,
    conceded: 13,
    firstThree: { points: 0, conceded: 10 },
  },
});

function table(
  played: number,
  safetyClub: string,
  safetyPoints: number,
  bottomClub: string,
): StatusTableRow[] {
  return Array.from({ length: 20 }, (_, index) => {
    const position = index + 1;
    // A valid table: points fall strictly as the position worsens, with
    // the safety club 17th, so the bottom club really is below United.
    const points =
      position === 17
        ? safetyPoints
        : position < 17
          ? safetyPoints + (17 - position)
          : safetyPoints - (position - 17) * 2;
    const won = Math.floor(points / 3);
    const drawn = points % 3;

    return {
      position,
      club:
        position === 17
          ? safetyClub
          : position === 19
            ? "Manchester United"
            : position === 20
              ? bottomClub
              : `Club ${position}`,
      played,
      won,
      drawn,
      lost: played - won - drawn,
      goalsFor: played,
      goalsAgainst: played,
      goalDifference: 0,
      points,
    };
  });
}

interface StatusSpec {
  gameweek: number;
  played: number;
  points: number;
  won: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  safety: Status["safety"];
  previous: FormEntry;
  current: FormEntry;
  previousTable: StatusTableRow[];
  currentTable: StatusTableRow[];
  lastMatch: Status["lastMatch"];
  nextMatch: Status["nextMatch"];
  updatedAt: string;
}

function makeStatus(spec: StatusSpec): Status {
  return {
    updatedAt: spec.updatedAt,
    gameweek: spec.gameweek,
    previousGameweek: spec.gameweek - 1,
    played: spec.played,
    won: spec.won,
    drawn: spec.current.drawn,
    lost: spec.lost,
    points: spec.points,
    goalsFor: spec.goalsFor,
    goalsAgainst: spec.goalsAgainst,
    goalDifference: spec.goalsFor - spec.goalsAgainst,
    position: 19,
    pointsFromSafety: spec.safety.gap,
    safety: spec.safety,
    table: { previous: spec.previousTable, current: spec.currentTable },
    form: { previous: spec.previous, current: spec.current },
    manager: spec.current.manager,
    lastMatch: spec.lastMatch,
    nextMatch: spec.nextMatch,
  };
}

/** MD15 fixture: lost 1–2 away at Crystal Palace, next away at Arsenal. */
function md15Status(): Status {
  return makeStatus({
    gameweek: 15,
    played: 15,
    points: 11,
    won: 2,
    lost: 8,
    goalsFor: 19,
    goalsAgainst: 32,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 2 },
    previous: FORM_MD14,
    current: FORM_MD15,
    previousTable: table(14, "Ipswich Town", 12, "Club 20"),
    currentTable: table(15, "Sunderland", 13, "Club 20"),
    lastMatch: {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: "1-2",
      goalsFor: 1,
      goalsAgainst: 2,
      kickoff: 1797188400000,
    },
    nextMatch: {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1797784200000,
    },
    updatedAt: "2026-12-13T21:19:36.863Z",
  });
}

/** MD14 fixture: beat Coventry City 3–1 at home, next away at Crystal Palace. */
function md14Status(): Status {
  return makeStatus({
    gameweek: 14,
    played: 14,
    points: 11,
    won: 2,
    lost: 7,
    goalsFor: 18,
    goalsAgainst: 30,
    safety: { position: 17, team: "Ipswich Town", points: 12, gap: 1 },
    previous: FORM_MD13,
    current: FORM_MD14,
    previousTable: table(13, "Ipswich Town", 12, "Club 20"),
    currentTable: table(14, "Ipswich Town", 12, "Club 20"),
    lastMatch: {
      gameweek: 14,
      opponent: "Coventry City",
      atHome: true,
      score: "3-1",
      goalsFor: 3,
      goalsAgainst: 1,
      kickoff: 1796488500000,
    },
    nextMatch: {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1797188400000,
    },
    updatedAt: "2026-12-13T20:33:42.872Z",
  });
}

/** MD16 fixture: won 2–0 away at Arsenal, next away at Liverpool. */
function md16Status(): Status {
  return makeStatus({
    gameweek: 16,
    played: 16,
    points: 14,
    won: 3,
    lost: 8,
    goalsFor: 21,
    goalsAgainst: 32,
    safety: { position: 17, team: "Sunderland", points: 15, gap: 1 },
    previous: FORM_MD15,
    current: FORM_MD16,
    previousTable: table(15, "Sunderland", 13, "Club 20"),
    currentTable: table(16, "Sunderland", 15, "Club 20"),
    lastMatch: {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: "2-0",
      goalsFor: 2,
      goalsAgainst: 0,
      kickoff: 1797784200000,
    },
    nextMatch: {
      gameweek: 17,
      opponent: "Liverpool",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1798390200000,
    },
    updatedAt: "2026-12-20T19:00:00.000Z",
  });
}

const FORM_MD16_SURVIVAL = formEntry({
  played: 16,
  points: 11,
  won: 2,
  drawn: 5,
  lost: 9,
  goalsFor: 21,
  goalsAgainst: 35,
  lastFive: [
    {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: "2-3",
      goalsFor: 2,
      goalsAgainst: 3,
      outcome: "L",
    },
  ],
  lastWin: {
    gameweek: 14,
    opponent: "Coventry City",
    atHome: true,
    score: "3-1",
    kickoff: 1796488500000,
  },
  winlessRun: 2,
  concededLastThree: 6,
  manager: {
    firstGameweek: 11,
    matches: 6,
    points: 3,
    conceded: 16,
    firstThree: { points: 0, conceded: 10 },
  },
});

/** MD16 status on eleven points after sixteen matches, previous MD15 on eleven. */
function md16SurvivalStatus(): Status {
  return {
    ...md15Status(),
    gameweek: 16,
    previousGameweek: 15,
    played: 16,
    points: 11,
    form: {
      previous: FORM_MD15,
      current: FORM_MD16_SURVIVAL,
    },
  };
}

function simulationFixture(
  previousThrough: number,
  currentThrough: number,
  previousProbability: number,
  currentProbability: number,
  delta: number,
  round?: Simulation["round"],
): Simulation {
  const snapshot = (throughGameweek: number, relegationProbability: number) => {
    const rescueTarget =
      throughGameweek >= 16
        ? { points: 39, median: 38, runs: 10000 }
        : { points: 40, median: 39, runs: 10000 };
    return {
      throughGameweek,
      matchesPlayed: throughGameweek * 10,
      remainingFixtures: 380 - throughGameweek * 10,
      pointsAtCutoff: 11,
      positionAtCutoff: 19,
      relegationProbability,
      expectedPoints: 41.7,
      meanPosition: 16.04,
      rescueTarget,
    };
  };

  return {
    model: {
      name: "The Screams Model",
      method: `Poisson goal model fitted on ${currentThrough} games`,
      runs: 10000,
      seed: 1,
      generatedAt: "2026-12-13T21:19:36.863Z",
      source: "fixture",
      homeAverageGoals: 1.5,
      horizon: {
        halfLifeMatchdays: 20,
        flatten: 0.3,
        priorSeason: 0.5,
        priorMatches: 100,
      },
    },
    variants: {
      equalTeams: 47.9,
      formOnly: 59.9,
      ratingsAtFaceValue: 14.8,
    },
    references: {
      asOf: "2026-12-13",
      note: "fixture",
      source: "fixture",
      url: "https://example.invalid",
      models: [
        { name: "Opta supercomputer", relegationProbability: 39.4 },
        { name: "Sky Sports supercomputer", relegationProbability: 48 },
      ],
    },
    snapshots: {
      previous: snapshot(previousThrough, previousProbability),
      current: snapshot(currentThrough, currentProbability),
    },
    delta,
    ...(round ? { round } : {}),
  };
}

const md15Simulation = () => simulationFixture(14, 15, 37.8, 37.7, -0.1);
const md14Simulation = () => simulationFixture(13, 14, 46.4, 37.8, -8.6);
const md16Simulation = () => simulationFixture(15, 16, 37.7, 29.6, -8.1);

const facts = copyFacts(md15Status(), md15Simulation());

test("scenario totals equal the sum of the four lines for both scenarios (#23)", () => {
  const categories = principalLossesFor(facts);

  // The values table is bound to exactly the four displayed categories:
  // a fifth line, or a renamed id, must fail here rather than slip into
  // the totals unnoticed.
  const expectedIds = ["broadcast", "merit", "matchday", "commercial"];
  assert.deepEqual(
    PRINCIPAL_LOSS_VALUES.map((value) => value.id),
    expectedIds,
  );
  assert.equal(PRINCIPAL_LOSS_VALUES.length, 4);
  assert.deepEqual(
    categories.map((category) => category.id),
    expectedIds,
  );

  // Pinned from the modelled lines (150+56+50+52 and 132+48+46+44):
  // moving any one line by 1 in principal-losses.ts must fail here.
  assert.equal(scenarioTotal(categories, "relegation"), 308);
  assert.equal(scenarioTotal(categories, "mitigation"), 270);
  for (const scenario of ["relegation", "mitigation"] as const) {
    const sum = categories.reduce(
      (total, category) => total + category.values[scenario],
      0,
    );
    assert.equal(scenarioTotal(categories, scenario), sum, scenario);
    assert.equal(SCENARIO_TOTALS[scenario], sum, scenario);
  }
  assert.equal(SCENARIO_TOTALS.relegation, 308);
  assert.equal(SCENARIO_TOTALS.mitigation, 270);
  // The gross exposure the copy templates quote is the relegation sum.
  assert.equal(grossExposure(), "£308M");
  assert.equal(facts.relegationTotal, "£308M");
  assert.equal(facts.mitigationTotal, "£270M");
  assert.equal(
    fillTemplate("{{relegationTotal}} / {{mitigationTotal}}", facts),
    "£308M / £270M",
  );
});

test("the exposure footnote sums to the four lines shown for the selected scenario (#23)", () => {
  const en = copyFile("copy.en.json") as {
    finance: { exposureNote: string };
  };
  const categories = principalLossesFor(facts);

  // Pinned: relegation £308M, mitigation £270M (132+48+46+44).
  const pinnedNote = (scenario: "relegation" | "mitigation") =>
    fillTemplate(
      en.finance.exposureNote,
      scenarioFacts(facts, scenario),
    );
  assert.ok(
    pinnedNote("relegation").includes("sum to £308M"),
    pinnedNote("relegation"),
  );
  assert.ok(
    pinnedNote("mitigation").includes("sum to £270M"),
    pinnedNote("mitigation"),
  );

  for (const scenario of ["relegation", "mitigation"] as const) {
    const shownSum = categories.reduce(
      (total, category) => total + category.values[scenario],
      0,
    );
    const note = pinnedNote(scenario);
    const match = note.match(/sum to £(\d+)M/);
    assert.ok(match, `${scenario}: footnote names its sum: ${note}`);
    assert.equal(Number(match[1]), shownSum, scenario);
    assert.equal(match[1], String(SCENARIO_TOTALS[scenario]), scenario);
  }

  // The component itself must fill the footnote with the displayed
  // scenario's facts, never the static COPY_FACTS (#23 round 2).
  const abyss = readFileSync(
    ROOT.pathname + "src/components/sections/FinancialAbyss.tsx",
    "utf8",
  );
  assert.ok(
    abyss.includes(
      "fillTemplate(copy.finance.exposureNote, scenarioFacts(viewedFacts, effectiveScenario))",
    ),
    "FinancialAbyss must fill exposureNote with the displayed scenario",
  );
  assert.ok(
    !abyss.includes(
      "fillTemplate(copy.finance.exposureNote, COPY_FACTS)",
    ),
    "FinancialAbyss must not fill exposureNote with static COPY_FACTS",
  );
});

test("mitigation relief is relegation minus mitigation (#23)", () => {
  assert.equal(
    SCENARIO_TOTALS.relegation - SCENARIO_TOTALS.mitigation,
    38,
  );
  assert.equal(MITIGATION_RELIEF, 38);
});

const ALL_FIXTURE_FACTS = [
  facts,
  copyFacts(md14Status(), md14Simulation()),
  copyFacts(md16Status(), md16Simulation()),
];

const ROOT = new URL("../../", import.meta.url);

function copyFile(name: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(ROOT.pathname + `docs/design/${name}`, "utf8"),
  ) as Record<string, unknown>;
}

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
  return out;
}

function resolveAll(
  value: Record<string, string>,
  resolvedFacts: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value).map(([key, template]) => [
      key,
      fillTemplate(template, resolvedFacts),
    ]),
  );
}

test("copyFacts gives the MD15 fixture values", () => {
  const expected: Record<string, string> = {
    ordinalPosition: "19th",
    points: "11",
    played: "15",
    lastScore: "2–1",
    safetyPhrase: "2 points behind 17th-placed Sunderland",
  };

  for (const [key, value] of Object.entries(expected)) {
    assert.equal(facts[key], value, `facts.${key}`);
  }
});

test("simulationRuns is the run count, formatted per language (#22 round 2)", () => {
  // The count comes from the simulation fixture's model.runs (10000), the
  // same value simulate-season.mjs writes to simulation.json — neither
  // copy file writes it down.
  const enFacts = copyFacts(md15Status(), md15Simulation());
  assert.equal(enFacts.simulationRuns, "10,000");

  const daFacts = copyFacts(md15Status(), md15Simulation(), "da-DK");
  assert.equal(daFacts.simulationRuns, "10.000");

  const en = copyFile("copy.en.json") as { hero: Record<string, string> };
  assert.equal(
    fillTemplate(en.hero.simulations, enFacts),
    "Poisson // Sims: 10,000",
  );

  const da = copyFile("copy.da.json") as { hero: Record<string, string> };
  assert.equal(
    fillTemplate(da.hero.simulations, daFacts),
    "Poisson // Simuleringer: 10.000",
  );
});

test("gauge, badge, note, aria and probability prose share one decimal (AC4, issue #26)", () => {
  // The MD15 fixture: previous 37.8, current 37.7, delta -0.1. Every
  // surface must show that same tenth: no surface may render 38% for it.
  assert.equal(facts.probability, "37.7");
  assert.equal(facts.previousProbability, "37.8");

  const en = copyFile("copy.en.json") as {
    ribbonPost: string[];
    ribbon: string[];
  };
  const postLine = en.ribbonPost.find((line) =>
    line.includes("{{probability}}"),
  );
  const ribbonLine = en.ribbon.find((line) =>
    line.includes("{{previousProbability}}"),
  );
  assert.ok(postLine, "ribbonPost carries the probability line");
  assert.ok(ribbonLine, "ribbon carries the previous probability line");
  assert.equal(fillTemplate(postLine, facts), "Model relegation probability: 37.7%");
  assert.equal(fillTemplate(ribbonLine, facts), "37.8% chance of relegation");

  // Badge and note from the same displayed pair, through the shared
  // formatters: round1(37.7) − round1(37.8) = −0.1, as in production.
  const trend = probabilityTrend(-0.1, "vs. matchday 14", 37.7, 37.8);
  assert.equal(trend.direction, "down");
  assert.equal(trend.value, "0.1 pp");
  assert.equal(
    probabilityTrendNote(trend, 37.8, 14),
    "Down from 37.8% at matchday 14",
  );

  // The gauge text, its animation frames and its aria-label in the
  // component all go through the same formatter; the reference
  // supercomputers in the dl list use the shared published formatter
  // (one decimal, trailing ".0" dropped), as the footnote does.
  const hero = readFileSync(
    ROOT.pathname + "src/components/sections/HeroBarometer.tsx",
    "utf8",
  );
  assert.ok(hero.includes("formatProbability(probability)"), "gauge settle text");
  assert.ok(hero.includes("formatProbability(value)"), "gauge animated frame");
  assert.ok(
    hero.includes("formatProbability(initialProbability)"),
    "gauge initial text",
  );
  assert.ok(
    hero.includes("formatProbabilityValue(probability)} percent"),
    "gauge aria-label",
  );
  for (const whole of [
    "Math.round(probability)",
    "Math.round(initialProbability)",
    "Math.round(value)",
  ]) {
    assert.ok(!hero.includes(whole), `gauge must not render ${whole}`);
  }
  assert.ok(
    hero.includes("formatPublishedProbability(reference.relegationProbability)"),
    "reference supercomputers use the published formatter",
  );
  assert.ok(
    !hero.includes("Math.round(reference.relegationProbability)"),
    "reference supercomputers must not round separately",
  );
});

test("copyFacts follows the MD16 win fixture", () => {
  const md16Facts = copyFacts(md16Status(), md16Simulation());

  assert.equal(md16Facts.played, "16");
  assert.equal(md16Facts.points, "14");
  assert.equal(md16Facts.lastScore, "0–2");
});

test("MD16 current and MD15 previous share one snapshot rescue target across ticker, mountain and 05 (#72)", () => {
  const status16 = md16SurvivalStatus();
  const simulation16 = md16Simulation();
  const en = copyFile("copy.en.json") as {
    ribbon: string[];
    ribbonPost: string[];
    history: Record<string, string>;
    screams: Record<string, string>;
  };
  const da = copyFile("copy.da.json") as {
    ribbon: string[];
    ribbonPost: string[];
    history: Record<string, string>;
    screams: Record<string, string>;
  };

  const currentFacts = copyFacts(
    status16,
    simulation16,
    "en-GB",
    undefined,
    undefined,
    "current",
  );
  assert.equal(currentFacts.rescueTarget, "39");
  assert.equal(currentFacts.rescuePointsNeeded, "28");
  assert.equal(currentFacts.rescueRemaining, "22");
  assert.equal(currentFacts.rescueRequiredPpg, "1.27");
  assert.equal(currentFacts.rescueCurrentPpg, "0.69");
  assert.equal(
    currentFacts.requiredPaceLine,
    "Advisory rescue target (model-derived, no guarantee): 39 points · 28 needed · 1.27 PPG from 22 fixtures",
  );
  assert.equal(currentFacts.targetPoints, "39");

  const currentPath = rescuePath({ target: 39, points: 11, played: 16 });
  assert.deepEqual(
    survivalBlock({
      points: status16.points,
      pointsNeeded: currentPath.pointsNeeded ?? -1,
      remainingFixtures: currentPath.remainingMatches,
      survivalTarget: currentPath.target ?? -1,
    }),
    { eyebrow: "Points still required", value: 28, sentence: null },
  );
  assert.equal(
    fillTemplate(en.screams.rescueReady, currentFacts),
    "The advisory target is 39 points. United need 28 more from 22 matches — 1.27 points per match, against 0.69 so far.",
  );
  assert.equal(fillTemplate(da.screams.rescueReady, currentFacts), "Det vejledende mål er 39 point. United mangler 28 point i 22 kampe — 1.27 point pr. kamp mod 0.69 hidtil.");
  assert.ok(
    fillTemplate(en.history.target, currentFacts).startsWith(
      "39 points is the advisory rescue target",
    ),
  );
  assert.ok(
    fillTemplate(da.history.target, currentFacts).startsWith(
      "39 point er det vejledende redningsmål",
    ),
  );

  const previousFacts = copyFacts(
    status16,
    simulation16,
    "en-GB",
    undefined,
    undefined,
    "previous",
  );
  assert.equal(previousFacts.rescueTarget, "40");
  assert.equal(previousFacts.rescuePointsNeeded, "29");
  assert.equal(previousFacts.rescueRemaining, "23");
  assert.equal(previousFacts.rescueRequiredPpg, "1.26");
  assert.equal(previousFacts.rescueCurrentPpg, "0.73");
  assert.equal(
    previousFacts.requiredPaceLine,
    "Advisory rescue target (model-derived, no guarantee): 40 points · 29 needed · 1.26 PPG from 23 fixtures",
  );
  assert.equal(previousFacts.targetPoints, "40");

  const previousPath = rescuePath({ target: 40, points: 11, played: 15 });
  assert.deepEqual(
    survivalBlock({
      points: status16.form.previous.points,
      pointsNeeded: previousPath.pointsNeeded ?? -1,
      remainingFixtures: previousPath.remainingMatches,
      survivalTarget: previousPath.target ?? -1,
    }),
    { eyebrow: "Points still required", value: 29, sentence: null },
  );
  assert.equal(
    fillTemplate(en.screams.rescueReady, previousFacts),
    "The advisory target is 40 points. United need 29 more from 23 matches — 1.26 points per match, against 0.73 so far.",
  );
  assert.equal(fillTemplate(da.screams.rescueReady, previousFacts), "Det vejledende mål er 40 point. United mangler 29 point i 23 kampe — 1.26 point pr. kamp mod 0.73 hidtil.");
  assert.ok(
    fillTemplate(en.history.target, previousFacts).startsWith(
      "40 points is the advisory rescue target",
    ),
  );

  for (const ribbon of [en.ribbonPost, da.ribbonPost]) {
    assert.ok(
      ribbon.some((line) => line.includes("{{requiredPaceLine}}")),
      "current ribbon carries the selected required pace line",
    );
  }
  for (const ribbon of [en.ribbon, da.ribbon]) {
    assert.ok(
      ribbon.some((line) => line.includes("{{requiredPaceLine}}")),
      "previous ribbon carries the selected required pace line",
    );
  }

  const hero = readFileSync(
    ROOT.pathname + "src/components/sections/HeroBarometer.tsx",
    "utf8",
  );
  assert.ok(
    hero.includes('copyFacts(status, simulation, "en-GB", undefined, undefined, mode)'),
    "the hero ticker reads facts for the selected snapshot mode",
  );
  const mountain = readFileSync(
    ROOT.pathname + "src/components/radar/SurvivalMountain.tsx",
    "utf8",
  );
  for (const needle of [
    "rescuePath({",
    "survivalBlock({",
    "copyFacts(status, simulation, \"en-GB\", undefined, undefined, mode)",
    "copy.history.target",
  ]) {
    assert.ok(mountain.includes(needle), `SurvivalMountain needs ${needle}`);
  }
});

test("a missing rescue forecast is explicit in the ticker and mountain, never a guessed target (#72)", () => {
  const missing = JSON.parse(JSON.stringify(md16Simulation())) as Simulation;
  delete missing.snapshots.current.rescueTarget;
  delete missing.snapshots.previous.rescueTarget;

  for (const mode of ["current", "previous"] as const) {
    const missingFacts = copyFacts(
      md16SurvivalStatus(),
      missing,
      "en-GB",
      undefined,
      undefined,
      mode,
    );
    assert.equal(
      missingFacts.requiredPaceLine,
      "No advisory rescue target forecast for this round — no required pace shown",
    );
    assert.equal(missingFacts.rescueTarget, "");
    assert.equal(missingFacts.targetPoints, "");
    assert.equal(missingFacts.rescueRequiredPpg, "");
  }
});

test("a reached advisory target reads as met without negative points (#72)", () => {
  const facts = copyFacts(
    {
      ...md16SurvivalStatus(),
      points: 45,
      form: {
        previous: { ...FORM_MD15, points: 44, played: 30 },
        current: { ...FORM_MD16_SURVIVAL, points: 45, played: 30 },
      },
    },
    md16Simulation(),
  );
  assert.equal(facts.rescuePointsNeeded, "0");
  assert.equal(facts.rescueRequiredPpg, "0.00");
  assert.ok(facts.requiredPaceLine.includes("39 points — met"), facts.requiredPaceLine);
  assert.ok(!facts.requiredPaceLine.includes("-"), facts.requiredPaceLine);
});

test("copyFacts provides every required placeholder key on every fixture", () => {
  // Exactly the keys with a live receiver (#25): a fact listed here must
  // reach a template production fills with the facts, or be read there.
  const required = [
    "gameweek",
    "previousGameweek",
    "position",
    "ordinalPosition",
    "points",
    "played",
    "safetyPhrase",
    "previousSafetyPhrase",
    "positionMove",
    "lastScore",
    "lastVenue",
    "lastTag",
    "lastResultPhrase",
    "lastResultLine",
    "nextVenue",
    "nextTag",
    "nextResultLine",
    "requiredPaceLine",
    "simulationRuns",
    "probability",
    "previousProbability",
    "bigChancesTotal",
    "bigChancesPerMatch",
    "roundGameweek",
    "roundOwn",
    "roundBottom",
    "roundRest",
    "roundDelta",
    "reliefLabel",
    "previousPosition",
    "previousOrdinalPosition",
    "previousPoints",
    "previousLastScore",
    "previousLastVenue",
    "previousLastTag",
    "previousLastResultPhrase",
    "previousLastResultLine",
    "previousNextVenue",
    "previousNextTag",
    "previousNextResultLine",
    "previousReliefLabel",
    "previousBottomPhrase",
    "previousWinlessRun",
    "previousLastWinDate",
    "previousLastWinLine",
    "previousFirstThreeConceded",
    "kitPenalty",
    "broadcastRevenue",
    "europeRevenue",
    "grossBorrowings",
    "grossBorrowingsDecimal",
    "netDebtAmount",
    "netDebtDecimal",
    "transferInstallments",
    "transferInstallmentsDecimal",
    "contingentLiabilities",
    "contingentDecimal",
    "facilityDrawn",
    "facilityTotal",
    "relegationTotal",
    "mitigationTotal",
    "modelledExposureTotal",
    "fy2025Revenue",
  ];

  for (const fixtureFactsItem of ALL_FIXTURE_FACTS) {
    for (const key of required) {
      assert.equal(
        typeof fixtureFactsItem[key],
        "string",
        `missing fact: ${key}`,
      );
      assert.notEqual(
        fixtureFactsItem[key],
        "undefined",
        `undefined fact: ${key}`,
      );
    }
  }
});

test("every copy string resolves completely in both languages on every fixture", () => {
  // `finance.modeNoteActive` is the one template production fills with a
  // hand-built `{ scenario }` object, not with copyFacts (#25), so it has
  // no facts receiver to resolve against here.
  const handFilled = new Set(
    ["copy.en.json", "copy.da.json"].map(
      (name) =>
        (copyFile(name) as { finance: { modeNoteActive: string } }).finance
          .modeNoteActive,
    ),
  );
  for (const resolvedFacts of ALL_FIXTURE_FACTS) {
    for (const name of ["copy.en.json", "copy.da.json"]) {
      for (const template of collectStrings(copyFile(name))) {
        if (handFilled.has(template)) continue;
        const resolved = fillTemplate(template, resolvedFacts);
        assert.ok(
          !resolved.includes("{{"),
          `unresolved in ${name}: ${template}`,
        );
        assert.ok(
          !resolved.includes("undefined"),
          `undefined in ${name}: ${template} -> ${resolved}`,
        );
      }
    }
  }
});

test("fillTemplate throws on an unknown or unfilled placeholder", () => {
  assert.throws(
    () => fillTemplate("Behind {{noSuchKey}} now", facts),
    /Unknown template placeholder/,
  );
  assert.throws(() => fillTemplate("Empty {{}} here", facts), /Unfilled/);
  assert.equal(fillTemplate("No placeholders", facts), "No placeholders");
});

test("the current snapshot and ribbonPost describe the Palace defeat", () => {
  const en = copyFile("copy.en.json") as {
    snapshots: {
      current: Record<string, string>;
      previous: Record<string, string>;
    };
    ribbonPost: string[];
  };
  const current = resolveAll(en.snapshots.current, facts);
  const ribbonPost = en.ribbonPost.map((item) => fillTemplate(item, facts));
  const joined = [...Object.values(current), ...ribbonPost].join("\n");

  for (const forbidden of [
    "Coventry",
    "beating",
    "win over",
    "Drought broken",
    "140",
    "Ipswich",
    "1.21",
  ]) {
    assert.ok(
      !joined.includes(forbidden),
      `resolved current copy must not say "${forbidden}"`,
    );
  }

  assert.ok(!("destination" in en.snapshots.current), "current destination copy is removed");
  assert.ok(!("destination" in current), "no destination sentence is resolved");
  assert.ok(current.headerStatus.includes("19th"), current.headerStatus);
  assert.ok(current.headerStatus.includes("11"), current.headerStatus);
});

test("the same strings follow the data back to the Coventry win", () => {
  const en = copyFile("copy.en.json") as {
    snapshots: { current: Record<string, string> };
    ribbonPost: string[];
  };
  const winFacts = copyFacts(md14Status(), md14Simulation());
  const current = resolveAll(en.snapshots.current, winFacts);
  const ribbonPost = en.ribbonPost.map((item) =>
    fillTemplate(item, winFacts),
  );
  const joined = [...Object.values(current), ...ribbonPost].join("\n");

  assert.ok(joined.includes("Coventry"), joined);
  assert.ok(joined.includes("win over"), joined);
  assert.equal(
    winFacts.safetyPhrase,
    "one point behind 17th-placed Ipswich Town",
  );
});

test("a level gap reads as level on points with the safety club (AC21c)", () => {
  const level = md15Status();
  const levelFacts = copyFacts(
    {
      ...level,
      pointsFromSafety: 0,
      safety: { position: 17, team: "Sunderland", points: 11, gap: 0 },
    },
    md15Simulation(),
  );

  assert.equal(
    levelFacts.safetyPhrase,
    "level on points with 17th-placed Sunderland",
  );
  assert.ok(!levelFacts.safetyPhrase.includes("level behind"));

  const en = copyFile("copy.en.json") as { ribbonPost: string[] };
  const safetyLine = en.ribbonPost.find((line) =>
    line.includes("{{safetyPhrase}}"),
  );
  assert.ok(safetyLine, "ribbonPost carries the safety line");
  const resolved = fillTemplate(safetyLine, levelFacts);
  assert.ok(resolved.includes("level on points with"), resolved);
  assert.ok(!resolved.includes("level behind"), resolved);
});

test("above the line the safety phrase reads clear, never level (AC21b)", () => {
  const base = md15Status();
  const aboveFacts = copyFacts(
    {
      ...base,
      position: 16,
      points: 14,
      pointsFromSafety: 0,
      safety: { position: 17, team: "Sunderland", points: 13, gap: 0 },
      form: {
        ...base.form,
        current: { ...base.form.current, position: 16, points: 14 },
      },
    },
    md15Simulation(),
  );

  assert.equal(
    aboveFacts.safetyPhrase,
    "one point clear of 17th-placed Sunderland",
  );
  assert.ok(!aboveFacts.safetyPhrase.includes("level with"));
  assert.ok(!aboveFacts.safetyPhrase.includes("behind"));
});

test("the ribbon previous-gap sentence follows the safety contract (AC34)", () => {
  const en = copyFile("copy.en.json") as { ribbon: string[] };
  const template = en.ribbon.find((line) =>
    line.includes("previousSafetyPhrase"),
  );
  assert.ok(template, "ribbon carries the previous gap line");

  // Behind: previous snapshot on 11 points, Ipswich Town 17th on 12.
  const behind = fillTemplate(template, facts);
  assert.equal(behind, "one point behind 17th-placed Ipswich Town in 19th");
  assert.ok(!behind.includes("0 points from safety"), behind);

  const base = md15Status();

  // Level on points: previous snapshot also on 12.
  const levelFacts = copyFacts(
    {
      ...base,
      form: {
        ...base.form,
        previous: { ...base.form.previous, points: 12 },
      },
    },
    md15Simulation(),
  );
  const level = fillTemplate(template, levelFacts);
  assert.equal(
    level,
    "level on points with 17th-placed Ipswich Town in 19th",
  );
  assert.ok(!level.includes("0 points from safety"), level);

  // Above the line: previous snapshot on 14 in 16th reads clear, never 0.
  const aboveFacts = copyFacts(
    {
      ...base,
      form: {
        ...base.form,
        previous: { ...base.form.previous, position: 16, points: 14 },
      },
    },
    md15Simulation(),
  );
  const above = fillTemplate(template, aboveFacts);
  assert.equal(above, "2 points clear of 17th-placed Ipswich Town in 16th");
  assert.ok(above.includes("clear"), above);
  assert.ok(!above.includes("0 points from safety"), above);
  assert.ok(!above.includes("from safety"), above);
});

test("when safety is United itself the safety phrase does not name United (AC32)", () => {
  const base = md15Status();
  const selfFacts = copyFacts(
    {
      ...base,
      position: 17,
      points: 14,
      pointsFromSafety: 0,
      safety: { position: 17, team: "Manchester United", points: 14, gap: 0 },
      table: {
        ...base.table,
        current: base.table.current.map((row) =>
          row.position === 18
            ? { ...row, club: "Relegation Rival", points: 13 }
            : row,
        ),
      },
    },
    md15Simulation(),
  );

  assert.ok(selfFacts.safetyPhrase.includes("above the line"), selfFacts.safetyPhrase);
  assert.ok(
    selfFacts.safetyPhrase.includes("18th-placed Relegation Rival"),
    selfFacts.safetyPhrase,
  );
  assert.ok(!selfFacts.safetyPhrase.includes("Manchester United"), selfFacts.safetyPhrase);
});

test("'Still'/'Up to'/'Down to' follows the position change (AC38)", () => {
  const en = copyFile("copy.en.json") as { ribbonPost: string[] };
  const template = en.ribbonPost.find((line) =>
    line.includes("positionMove"),
  );
  assert.ok(template, "ribbonPost carries the position-move line");

  const base = md15Status();
  assert.equal(base.form.previous.position, 19);

  const still = fillTemplate(template, copyFacts(base, md15Simulation()));
  assert.ok(still.startsWith("Still 19th"), still);

  const up = fillTemplate(
    template,
    copyFacts({ ...base, position: 16 }, md15Simulation()),
  );
  assert.ok(up.startsWith("Up to 16th"), up);

  const down = fillTemplate(
    template,
    copyFacts({ ...base, position: 20 }, md15Simulation()),
  );
  assert.ok(down.startsWith("Down to 20th"), down);
});

test("the fixture table is monotonic and the bottom line uses its numbers (AC47)", () => {
  const rows = md15Status().table.previous;

  assert.equal(rows.length, 20);
  for (let index = 1; index < rows.length; index += 1) {
    assert.ok(
      (rows[index - 1]?.points ?? 0) > (rows[index]?.points ?? 0),
      `points must fall from ${rows[index - 1]?.position} to ${rows[index]?.position}`,
    );
  }
  assert.equal(rows[16]?.points, 12, "17th");
  assert.equal(rows[18]?.points, 8, "19th Manchester United");
  assert.equal(rows[19]?.points, 6, "20th");

  const en = copyFile("copy.en.json") as { ribbon: string[] };
  const template = en.ribbon.find((line) =>
    line.includes("previousBottomPhrase"),
  );
  assert.ok(template, "ribbon carries the bottom-club line");

  assert.equal(
    fillTemplate(template, facts),
    "Bottom club: Club 20 (20th) · 5 points behind United",
  );
});

test("United as the bottom club is measured against 19th, never itself (AC42)", () => {
  const en = copyFile("copy.en.json") as { ribbon: string[] };
  const template = en.ribbon.find((line) =>
    line.includes("previousBottomPhrase"),
  );
  assert.ok(template, "ribbon carries the bottom-club line");

  const base = md15Status();
  const withBottom = (abovePoints: number) =>
    copyFacts(
      {
        ...base,
        table: {
          ...base.table,
          previous: base.table.previous.map((row) =>
            row.position === 19
              ? { ...row, club: "Above United FC", points: abovePoints }
              : row.position === 20
                ? { ...row, club: "Manchester United", points: 11 }
                : row,
          ),
        },
      },
      md15Simulation(),
    );

  const behind = fillTemplate(template, withBottom(13));
  assert.equal(
    behind,
    "Bottom club: Manchester United (20th) · 2 points behind 19th-placed Above United FC",
  );
  assert.ok(!behind.includes("behind United"), behind);
  assert.ok(!behind.includes("0 points"), behind);

  const level = fillTemplate(template, withBottom(11));
  assert.equal(
    level,
    "Bottom club: Manchester United (20th) · level on points with 19th-placed Above United FC",
  );
});

test("kick-offs render in British local time, BST and GMT alike (AC43)", () => {
  const base = md15Status();
  const withKickoff = (kickoff: number) =>
    copyFacts(
      {
        ...base,
        nextMatch: base.nextMatch ? { ...base.nextMatch, kickoff } : null,
      },
      md15Simulation(),
    );

  // 15:00 local in August is 14:00Z; in winter 15:00 local is 15:00Z.
  // The kick-off reaches the page as the next fixture's tag (#25).
  const august = withKickoff(Date.parse("2025-08-16T14:00:00Z")).nextTag;
  const winter = withKickoff(Date.parse("2025-12-13T15:00:00Z")).nextTag;
  assert.ok(august.includes("15:00"), august);
  assert.ok(winter.includes("15:00"), winter);
});

test("the current destination is gone and never reads 0 points from safety (AC46)", () => {
  const en = copyFile("copy.en.json") as {
    snapshots: { current: Record<string, string> };
  };
  const da = copyFile("copy.da.json") as {
    snapshots: { current: Record<string, string> };
  };
  assert.ok(!("destination" in en.snapshots.current));
  assert.ok(!("destination" in da.snapshots.current));
  assert.ok(!("destination" in facts));

  const base = md15Status();
  const aboveFacts = copyFacts(
    {
      ...base,
      position: 16,
      points: 14,
      pointsFromSafety: 0,
      safety: { position: 17, team: "Sunderland", points: 13, gap: 0 },
      form: {
        ...base.form,
        current: { ...base.form.current, position: 16, points: 14 },
      },
    },
    md15Simulation(),
  );
  const resolved = Object.values(en.snapshots.current)
    .map((template) => fillTemplate(template, aboveFacts))
    .join("\n");
  assert.ok(!resolved.includes("0 points from safety"), resolved);
});

test("the merit line follows the viewed snapshot in both modes (AC45)", () => {
  const base = md15Status();
  const modeFacts = copyFacts(
    {
      ...base,
      form: {
        ...base.form,
        previous: { ...base.form.previous, position: 16 },
      },
    },
    md15Simulation(),
  );
  const previousFacts = {
    ...modeFacts,
    ordinalPosition: modeFacts.previousOrdinalPosition,
  };

  const meritOf = (lossFacts: Record<string, string>) =>
    principalLossesFor(lossFacts).find((category) => category.id === "merit")
      ?.detail;

  assert.equal(
    meritOf(modeFacts),
    "19th-place merit payment versus top-four European money.",
  );
  assert.equal(
    meritOf(previousFacts),
    "16th-place merit payment versus top-four European money.",
  );
});

test("at season end no pace sentence reads 0.00 PPG from 0 fixtures (AC54)", () => {
  const base = md15Status();
  const seasonEnd: Status = {
    ...base,
    gameweek: 38,
    previousGameweek: 37,
    played: 38,
    points: 35,
    form: {
      previous: formEntry({ played: 37, points: 34 }),
      current: formEntry({ played: 38, points: 35 }),
    },
    manager: formEntry({ played: 38 }).manager,
    nextMatch: null,
  };
  const endFacts = copyFacts(seasonEnd, md15Simulation());

  assert.equal(
    endFacts.requiredPaceLine,
    "The season is complete · 38 fixtures played",
  );

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as { ribbonPost: string[] };
    const resolved = copy.ribbonPost
      .map((item) => fillTemplate(item, endFacts))
      .join("\n");

    assert.ok(!resolved.includes("0 fixtures"), `${name}: ${resolved}`);
    assert.ok(!resolved.includes("0.00 PPG"), `${name}: ${resolved}`);
    assert.ok(!resolved.includes("0 kampe"), `${name}: ${resolved}`);
    assert.ok(resolved.includes("38 fixtures played"), `${name}: ${resolved}`);
  }

  // Mid-season the pace line still carries the real required pace.
  assert.equal(
    facts.requiredPaceLine,
    "Advisory rescue target (model-derived, no guarantee): 40 points · 29 needed · 1.26 PPG from 23 fixtures",
  );
});

test("the removed previous trend and destination keys are gone everywhere (AC58)", () => {
  // Assembled from fragments so this file does not itself contain the
  // removed key names it asserts are absent.
  const removedKeys = [
    "previous" + "Destination",
    "previous" + "OddsTrend",
    "previous" + "PaceTrend",
  ];

  for (const key of removedKeys) {
    assert.ok(!(key in facts), `copyFacts still provides ${key}`);
  }

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const raw = readFileSync(ROOT.pathname + `docs/design/${name}`, "utf8");
    const copy = copyFile(name) as {
      snapshots: { previous: Record<string, string> };
    };
    for (const key of removedKeys) {
      assert.ok(
        !raw.includes(`{{${key}}}`),
        `${name} still templates ${key}`,
      );
    }
    assert.ok(!("destination" in copy.snapshots.previous), name);
    assert.ok(!("oddsTrend" in copy.snapshots.previous), name);
    assert.ok(!("paceTrend" in copy.snapshots.previous), name);
  }

  const sourceFiles: string[] = [];
  (function collect(dir: string): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        collect(path);
      } else if (
        entry.isFile() &&
        (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))
      ) {
        sourceFiles.push(path);
      }
    }
  })(ROOT.pathname + "src");

  for (const file of sourceFiles) {
    const source = readFileSync(file, "utf8");
    for (const key of removedKeys) {
      assert.ok(!source.includes(key), `${file} still references ${key}`);
    }
  }
});

test("with no next match the announcement stays grammatical (AC50)", () => {
  const en = copyFile("copy.en.json") as {
    snapshots: { current: Record<string, string> };
  };
  const base = md15Status();
  const seasonEndFacts = copyFacts(
    { ...base, nextMatch: null },
    md15Simulation(),
  );

  assert.equal(
    fillTemplate(en.snapshots.current.announcement, seasonEndFacts),
    "Present-day scenario displayed. Manchester United are 19th with 11 points after the 2–1 defeat at Crystal Palace.",
  );
});

test("each mode's relief line describes the match it views (AC62)", () => {
  const en = copyFile("copy.en.json") as {
    ribbon: string[];
    ribbonPost: string[];
    snapshots: {
      previous: Record<string, string>;
      current: Record<string, string>;
    };
  };
  // MD15 status: previous snapshot is the MD14 Coventry win (relief
  // applies), current snapshot is the MD15 Palace defeat (no relief).
  const previousRibbon = en.ribbon.map((item) => fillTemplate(item, facts));
  const currentRibbon = en.ribbonPost.map((item) => fillTemplate(item, facts));

  assert.equal(previousRibbon.at(-1), "↑ +£140M Exposure Relief");
  assert.equal(currentRibbon.at(-1), "No result relief from the latest match");
  assert.equal(facts.previousReliefLabel, "↑ +£140M Exposure Relief");
  assert.equal(facts.reliefLabel, "No result relief from the latest match");
  assert.ok(!en.ribbon.join("\n").includes("{{reliefLabel}}"), "previous ribbon must not use the current relief fact");
});

test("the previous Next follows the postponed fixture, hidden when underivable (AC63)", () => {
  const base = md15Status();

  // MD15 fixture postponed: previous latest is MD14, last match played is
  // MD16, and the postponed MD15 fixture is still upcoming.
  const postponedFacts = copyFacts(
    {
      ...base,
      gameweek: 16,
      previousGameweek: 15,
      lastMatch: {
        gameweek: 16,
        opponent: "Arsenal",
        atHome: false,
        score: "2-0",
        goalsFor: 2,
        goalsAgainst: 0,
        kickoff: 1797784200000,
      },
      nextMatch: {
        gameweek: 15,
        opponent: "Crystal Palace",
        atHome: false,
        score: null,
        goalsFor: null,
        goalsAgainst: null,
        kickoff: 1797188400000,
      },
    },
    md15Simulation(),
  );
  assert.equal(
    postponedFacts.previousNextResultLine,
    "Crystal Palace v Manchester United",
  );

  // Neither candidate is the round after MD14: the previous Next facts
  // are empty so the row renders nothing.
  const hiddenFacts = copyFacts(
    {
      ...base,
      gameweek: 16,
      previousGameweek: 15,
      lastMatch: {
        gameweek: 16,
        opponent: "Arsenal",
        atHome: false,
        score: "2-0",
        goalsFor: 2,
        goalsAgainst: 0,
        kickoff: 1797784200000,
      },
      nextMatch: {
        gameweek: 17,
        opponent: "Liverpool",
        atHome: false,
        score: null,
        goalsFor: null,
        goalsAgainst: null,
        kickoff: 1798390200000,
      },
    },
    md15Simulation(),
  );
  assert.equal(hiddenFacts.previousNextResultLine, "");
  assert.equal(hiddenFacts.previousNextVenue, "");
});

test("a blank round names one matchday in facts, header, table and archive (AC64)", () => {
  const base = md15Status();
  const blank: Status = { ...base, gameweek: 16, played: 15 };
  const blankFacts = copyFacts(blank, md15Simulation());

  assert.equal(blankFacts.gameweek, "16");
  assert.equal(blankFacts.played, "15");

  const en = copyFile("copy.en.json") as {
    snapshot: { current: string };
  };
  assert.ok(
    fillTemplate(en.snapshot.current, blankFacts).startsWith("Matchday 16"),
  );
});

test("one fixture remaining is singular in every pace sentence (AC71)", () => {
  const base = md15Status();
  const oneLeft: Status = {
    ...base,
    points: 37,
    played: 37,
    form: {
      previous: formEntry({ played: 36, points: 34 }),
      current: formEntry({ played: 37, points: 37 }),
    },
  };
  const oneFacts = copyFacts(oneLeft, md15Simulation());

  assert.equal(
    oneFacts.requiredPaceLine,
    "Advisory rescue target (model-derived, no guarantee): 40 points · 3 needed · 3.00 PPG from 1 fixture",
  );
  assert.ok(!oneFacts.requiredPaceLine.includes("1 fixtures"));
});

test("the baseline ribbon reads the previous first-three conceded (AC75)", () => {
  // Previous snapshot's manager conceded 4 in his first three matches;
  // the current snapshot's manager conceded 8. The baseline ribbon
  // (previous mode) must show 4, never the current snapshot's 8.
  const base = md15Status();
  const previousManager = {
    ...base.form.previous.manager,
    firstThree: { points: 0, conceded: 4 },
  };
  const currentManager = {
    ...base.form.current.manager,
    firstThree: { points: 0, conceded: 8 },
  };
  const split: Status = {
    ...base,
    manager: currentManager,
    form: {
      previous: { ...base.form.previous, manager: previousManager },
      current: { ...base.form.current, manager: currentManager },
    },
  };
  const splitFacts = copyFacts(split, md15Simulation());

  assert.equal(splitFacts.previousFirstThreeConceded, "4");

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as { ribbon: string[] };
    const template = copy.ribbon.find((line) =>
      line.includes("{{previousFirstThreeConceded}}"),
    );
    assert.ok(template, `${name} ribbon carries the previous first-three line`);
    assert.ok(
      !copy.ribbon.join("\n").includes("{{firstThreeConceded}}"),
      `${name} ribbon must not use the current first-three fact`,
    );
    const resolved = fillTemplate(template, splitFacts);
    assert.ok(resolved.startsWith("4 "), `${name}: ${resolved}`);
    assert.ok(!resolved.startsWith("8 "), `${name}: ${resolved}`);
  }

  const en = copyFile("copy.en.json") as { ribbon: string[] };
  const enTemplate = en.ribbon.find((line) =>
    line.includes("previousFirstThreeConceded"),
  );
  assert.ok(enTemplate);
  assert.equal(
    fillTemplate(enTemplate, splitFacts),
    "4 goals conceded in the manager's first three matches",
  );
});

test("the baseline at the first match has no outcome word (AC76)", () => {
  // MD1 attrap: the previous snapshot has played nothing and has no
  // latest match to describe, so its tag is the neutral formulation.
  const base = md15Status();
  const zeroPrevious = formEntry({
    played: 0,
    points: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    lastFive: [],
    lastWin: null,
    winlessRun: 0,
    manager: {
      firstGameweek: 11,
      matches: 0,
      points: 0,
      conceded: 0,
      firstThree: { points: 0, conceded: 0 },
    },
  });
  const md1Facts = copyFacts(
    { ...base, form: { previous: zeroPrevious, current: base.form.current } },
    md15Simulation(),
  );

  assert.equal(md1Facts.previousLastTag, "No previous matchday yet");
  assert.equal(
    md1Facts.previousLastResultPhrase,
    "No previous matchday yet",
  );

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as {
      ribbon: string[];
      snapshots: { previous: Record<string, string> };
    };
    const resolvedPrevious = [
      ...Object.values(copy.snapshots.previous).map((template) =>
        fillTemplate(template, md1Facts),
      ),
      ...copy.ribbon.map((item) => fillTemplate(item, md1Facts)),
    ].join("\n");

    assert.ok(
      resolvedPrevious.includes("No previous matchday yet"),
      `${name}: ${resolvedPrevious}`,
    );
    for (const forbidden of [
      "Another defeat",
      "Points shared",
      "Victory secured",
    ]) {
      assert.ok(
        !resolvedPrevious.includes(forbidden),
        `${name} baseline must not say "${forbidden}": ${resolvedPrevious}`,
      );
    }
  }
});


/**
 * The round-decomposition fixtures below are explicit probabilities, never
 * read from the committed data files: 37.8 before the round, 46.1 with only
 * United's fixture added, 38.2 with the bottom clubs' fixtures, 37.7 with
 * the whole round. The components must come out at +8.3 / −7.9 / −0.5.
 */
const ROUND_INPUT = {
  previousGameweek: 14,
  currentGameweek: 15,
  previousProbability: 37.8,
  ownProbability: 46.1,
  ownAndBottomProbability: 38.2,
  currentProbability: 37.7,
  unitedFixturePlayed: true,
  bottomFixturesPlayed: true,
};

function bottomClubsOfFixture(): NonNullable<Simulation["round"]>["bottomClubs"] {
  // Positions 15–20 of the fixture's current table, minus United, derived
  // here from the fixture status alone — not from any committed file.
  return md15Status()
    .table.current.filter(
      (row) => row.position >= 15 && row.position <= 20 && row.club !== "Manchester United",
    )
    .map((row) => ({ club: row.club, position: row.position, points: row.points }));
}

test("round decomposition of 37.8 → 37.7 gives own +8.3, bottom −7.9, rest −0.5 (AC2)", () => {
  const round = decomposeRoundProbabilities({
    ...ROUND_INPUT,
    bottomClubs: bottomClubsOfFixture(),
  });
  assert.ok(round, "a played round decomposes");
  assert.equal(round.own, 8.3);
  assert.equal(round.bottom, -7.9);
  assert.equal(round.rest, -0.5);
  assert.ok(roundSumsToDelta(round), "components sum to the −0.1 delta");

  const roundFacts = copyFacts(
    md15Status(),
    simulationFixture(14, 15, 37.8, 37.7, -0.1, round),
  );
  assert.equal(roundFacts.roundOwn, "+8.3 pp");
  assert.equal(roundFacts.roundBottom, "−7.9 pp");
  assert.equal(roundFacts.roundRest, "−0.5 pp");
  assert.equal(roundFacts.roundDelta, "−0.1 pp");

  const en = copyFile("copy.en.json") as { hero: Record<string, string> };
  const sentence = fillTemplate(en.hero.roundDecomposition, roundFacts);
  assert.equal(
    sentence,
    "Matchday 15: own result +8.3 pp · bottom six −7.9 pp · rest of the league −0.5 pp = −0.1 pp",
  );
  assert.ok(sentence.endsWith("= −0.1 pp"), sentence);

  const da = copyFile("copy.da.json") as { hero: Record<string, string> };
  const daSentence = fillTemplate(da.hero.roundDecomposition, roundFacts);
  assert.ok(daSentence.startsWith("Spillerunde 15:"), daSentence);
  assert.ok(daSentence.endsWith("= −0.1 pp"), daSentence);
});

test("the round invariant fails when a component moves by 0.1 (AC1/AC6)", () => {
  const round = decomposeRoundProbabilities({
    ...ROUND_INPUT,
    bottomClubs: bottomClubsOfFixture(),
  });
  assert.ok(round);
  assert.ok(roundSumsToDelta(round));

  const nudged = {
    ...round,
    bottom: Math.round(((round.bottom ?? 0) + 0.1) * 10) / 10,
  };
  assert.equal(roundSumsToDelta(nudged), false, "bottom +0.1 must break the sum");
});

test("with United's fixture postponed there is no round to attribute (AC1)", () => {
  const round = decomposeRoundProbabilities({
    ...ROUND_INPUT,
    bottomClubs: bottomClubsOfFixture(),
    unitedFixturePlayed: false,
  });
  assert.equal(round, null);

  const noRoundFacts = copyFacts(md15Status(), md15Simulation());
  assert.equal(noRoundFacts.roundOwn, "");
  assert.equal(noRoundFacts.roundDelta, "");
});

test("with no other bottom fixtures the line shows only own and rest (AC1)", () => {
  const round = decomposeRoundProbabilities({
    ...ROUND_INPUT,
    bottomClubs: bottomClubsOfFixture(),
    bottomFixturesPlayed: false,
  });
  assert.ok(round);
  assert.equal(round.own, 8.3);
  assert.equal(round.bottom, null);
  assert.equal(round.rest, -8.4);
  assert.ok(roundSumsToDelta(round), "own + rest still sums to the delta");

  const factsOnly = copyFacts(
    md15Status(),
    simulationFixture(14, 15, 37.8, 37.7, -0.1, round),
  );
  assert.equal(factsOnly.roundBottom, "");

  const en = copyFile("copy.en.json") as { hero: Record<string, string> };
  const sentence = fillTemplate(en.hero.roundDecompositionNoBottom, factsOnly);
  assert.equal(
    sentence,
    "Matchday 15: own result +8.3 pp · rest of the league −8.4 pp = −0.1 pp",
  );
  assert.ok(!sentence.includes("bottom six"), sentence);
});

test("at season opening there is no round object (AC1)", () => {
  const round = decomposeRoundProbabilities({
    ...ROUND_INPUT,
    previousGameweek: 0,
    currentGameweek: 1,
    bottomClubs: bottomClubsOfFixture(),
  });
  assert.equal(round, null);
});

test("bottomClubs are positions 15–20 minus United, from the fixture table (AC3)", () => {
  const derived = md15Status()
    .table.current.filter(
      (row) => row.position >= 15 && row.position <= 20 && row.club !== "Manchester United",
    )
    .map((row) => ({ club: row.club, position: row.position, points: row.points }));

  const round = decomposeRoundProbabilities({
    ...ROUND_INPUT,
    bottomClubs: derived,
  });
  assert.ok(round);
  assert.deepEqual(round.bottomClubs, derived);
  assert.ok(
    !round.bottomClubs.some((club) => club.club === "Manchester United"),
    "United is never counted in the bottom cluster",
  );
  assert.equal(round.bottomClubs.length, 5);
});

test("a component under 0.05 pp renders 0.0 pp, never −0.0", () => {
  assert.equal(formatPercentagePoints(0), "0.0 pp");
  assert.equal(formatPercentagePoints(-0.04), "0.0 pp");
  assert.equal(formatPercentagePoints(-0.01), "0.0 pp");
  assert.equal(formatPercentagePoints(0.04), "0.0 pp");
  assert.equal(formatPercentagePoints(8.3), "+8.3 pp");
  assert.equal(formatPercentagePoints(-7.9), "−7.9 pp");
});
