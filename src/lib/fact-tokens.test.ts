import assert from "node:assert/strict";
import test from "node:test";

import { absurdFacts } from "./absurd-facts.ts";
import type { ChancesData } from "./chances.ts";
import { splitFactNumbers } from "./fact-tokens.ts";
import type { Simulation } from "./simulation.ts";
import type { FormEntry, Status } from "./status.ts";
import type { SnapshotMode } from "../types/snapshot.ts";

const MODES: SnapshotMode[] = ["previous", "current"];

function numericTexts(fact: string): string[] {
  return splitFactNumbers(fact)
    .filter((token) => token.numeric)
    .map((token) => token.text);
}

test("splits a fact into at least two numeric tokens and leaves the prose alone", () => {
  // The input is the sentence the app actually produces for this fixture:
  // the chances total over the matches the current snapshot has played,
  // read back out of `absurdFacts` instead of written down here.
  const chancesData: ChancesData = {
    sourceEntity: "big_chance_missed",
    compSeasonId: 841,
    teamId: 12,
    total: 25,
    players: [{ name: "Alpha", missed: 25 }],
  };
  const played = MD15_STATUS.form.current.played;
  const fact = absurdFacts(
    MD15_STATUS,
    MD15_SIMULATION,
    "current",
    chancesData,
  ).find((candidate) => candidate.includes("big chances missed"));
  if (!fact) assert.fail("absurdFacts produced no big-chances sentence");
  const tokens = splitFactNumbers(fact);

  assert.ok(
    numericTexts(fact).length >= 2,
    `expected at least two numbers in: ${fact}`,
  );
  assert.deepEqual(numericTexts(fact), [
    String(chancesData.total),
    (chancesData.total / played).toFixed(1),
  ]);
  assert.equal(
    tokens.map((token) => token.text).join(""),
    fact,
    "rejoining the tokens must reproduce the sentence",
  );
  assert.equal(
    tokens
      .filter((token) => !token.numeric)
      .map((token) => token.text)
      .join(""),
    " big chances missed —  a match, and counting.",
  );
});

test("keeps currency, percentages, decimals and signed numbers whole", () => {
  assert.deepEqual(
    numericTexts("£210M is the modelled cost of relegation."),
    ["£210M"],
  );
  assert.deepEqual(
    numericTexts("37.8% to go down; 44.9% if every club were exactly average."),
    ["37.8%", "44.9%"],
  );
  assert.deepEqual(
    numericTexts("One point behind the safety line; goal difference −12 to −11."),
    ["−12", "−11"],
  );
  assert.deepEqual(numericTexts("then a 3–1 at home to the leaders."), ["3–1"]);
});

test("word boundaries leave identifiers alone and never split a scoreline", () => {
  const cases: [string, string[]][] = [
    ["then a 3–1 at home to the leaders.", ["3–1"]],
    ["£210M is the modelled cost of relegation.", ["£210M"]],
    ["goal difference −12 to −11.", ["−12", "−11"]],
    ["37.8% to go down.", ["37.8%"]],
    ["1.7 a match, and counting.", ["1.7"]],
    ["current", []],
    ["matchday13form", []],
  ];

  for (const [fact, expected] of cases) {
    assert.deepEqual(numericTexts(fact), expected, fact);
    assert.equal(
      splitFactNumbers(fact)
        .map((token) => token.text)
        .join(""),
      fact,
      `tokenising changed: ${fact}`,
    );
  }
});

/** Explicit fixtures only: nothing below reads the committed data files. */
function formEntry(overrides: Partial<FormEntry>): FormEntry {
  return {
    position: 19,
    played: 15,
    points: 11,
    won: 2,
    drawn: 5,
    lost: 8,
    goalsFor: 19,
    goalsAgainst: 32,
    lastFive: [],
    lastWin: null,
    winlessRun: 1,
    concededLastThree: 5,
    concededSeasonFirstThree: 6,
    manager: {
      firstGameweek: 11,
      matches: 5,
      points: 3,
      conceded: 13,
      firstThree: { points: 0, conceded: 10 },
    },
    ...overrides,
  };
}

function statusFixture(
  previous: FormEntry,
  current: FormEntry,
  lastMatch: Status["lastMatch"],
): Status {
  return {
    updatedAt: "2026-12-13T21:19:36.863Z",
    gameweek: current.played,
    previousGameweek: previous.played,
    played: current.played,
    won: current.won,
    drawn: current.drawn,
    lost: current.lost,
    points: current.points,
    goalsFor: current.goalsFor,
    goalsAgainst: current.goalsAgainst,
    goalDifference: current.goalsFor - current.goalsAgainst,
    position: 19,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 2 },
    table: { previous: [], current: [] },
    form: { previous, current },
    manager: current.manager,
    lastMatch,
    nextMatch: null,
  };
}

function simulationFixture(
  previousThrough: number,
  currentThrough: number,
  previousProbability: number,
  currentProbability: number,
): Simulation {
  const snapshot = (
    throughGameweek: number,
    relegationProbability: number,
  ) => ({
    throughGameweek,
    matchesPlayed: throughGameweek * 10,
    remainingFixtures: 380 - throughGameweek * 10,
    pointsAtCutoff: 11,
    positionAtCutoff: 19,
    relegationProbability,
    expectedPoints: 41.7,
    meanPosition: 16.04,
  });

  return {
    model: {
      name: "The Screams Model",
      method: "Poisson goal model",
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
    delta: -0.1,
  };
}

/** Explicit MD15 fixture: lost 1–2 away at Crystal Palace, 15 played, 11 points. */
const MD15_STATUS = statusFixture(
  formEntry({
    played: 14,
    lost: 7,
    goalsFor: 18,
    goalsAgainst: 30,
    winlessRun: 0,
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
  }),
  formEntry({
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
    ],
  }),
  {
    gameweek: 15,
    opponent: "Crystal Palace",
    atHome: false,
    score: "1-2",
    goalsFor: 1,
    goalsAgainst: 2,
    kickoff: 1797188400000,
  },
);

const MD15_SIMULATION = simulationFixture(14, 15, 37.8, 37.7);

/** Explicit MD16 fixture: won 2–0 away, 16 played, 14 points. */
const MD16_STATUS = statusFixture(
  formEntry({ winlessRun: 1 }),
  formEntry({
    played: 16,
    won: 3,
    lost: 8,
    points: 14,
    goalsFor: 21,
    winlessRun: 0,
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
    manager: {
      firstGameweek: 11,
      matches: 6,
      points: 6,
      conceded: 13,
      firstThree: { points: 0, conceded: 10 },
    },
  }),
  {
    gameweek: 16,
    opponent: "Arsenal",
    atHome: false,
    score: "2-0",
    goalsFor: 2,
    goalsAgainst: 0,
    kickoff: 1797784200000,
  },
);

const MD16_SIMULATION = simulationFixture(15, 16, 37.7, 29.6);

test("MD16-variant facts reassemble exactly and carry the new numbers", () => {
  for (const mode of MODES) {
    for (const fact of absurdFacts(MD16_STATUS, MD16_SIMULATION, mode)) {
      const tokens = splitFactNumbers(fact);

      assert.equal(
        tokens.map((token) => token.text).join(""),
        fact,
        `tokenising changed: ${fact}`,
      );
      assert.ok(
        tokens.some((token) => token.numeric),
        `no number spotted in: ${fact}`,
      );
    }
  }

  const post = absurdFacts(MD16_STATUS, MD16_SIMULATION, "current");
  assert.ok(post.some((fact) => fact.startsWith("14 points banked")), post.join("\n"));
  assert.ok(
    post.some((fact) => fact.startsWith("1 league game without a win, then a")),
    post.join("\n"),
  );
});

test("every MD15-fixture fact reassembles exactly and carries a number", () => {
  for (const mode of MODES) {
    for (const fact of absurdFacts(MD15_STATUS, MD15_SIMULATION, mode)) {
      const tokens = splitFactNumbers(fact);

      assert.equal(
        tokens.map((token) => token.text).join(""),
        fact,
        `tokenising changed: ${fact}`,
      );
      assert.ok(
        tokens.some((token) => token.numeric),
        `no number spotted in: ${fact}`,
      );
    }
  }
});
