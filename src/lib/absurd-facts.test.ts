import assert from "node:assert/strict";
import test from "node:test";

import { absurdFacts } from "./absurd-facts.ts";
import { formatProbability } from "./model-facts.ts";
import {
  exposureFor,
  grossExposure,
  homeFirstScore,
  lastResultLine,
  shortClubName,
} from "./season-facts.ts";
import type { Simulation, SimulationSnapshot } from "./simulation.ts";
import type {
  FormEntry,
  FormMatch,
  Status,
  StatusTable,
  StatusTableRow,
} from "./status.ts";
import {
  SQUAD_ENTITY_KEYS,
  type SquadData,
  type SquadEntities,
  type SquadPlayer,
} from "./squad.ts";
import type { SnapshotMode } from "../types/snapshot.ts";

/**
 * Every input below is an explicit fixture: no committed data file is read,
 * so these sentences are checked against the matches they name, whatever
 * matchday the feed has reached.
 */

const PRE: SnapshotMode = "previous";
const POST: SnapshotMode = "current";

/** The match the previous snapshot knows, with a score the next one shares. */
const NEWCASTLE: FormMatch = {
  gameweek: 10,
  opponent: "Newcastle United",
  atHome: false,
  score: "1-2",
  goalsFor: 1,
  goalsAgainst: 2,
  outcome: "L",
};

/**
 * The match only the present-day snapshot knows about. "9-0" is deliberately a
 * scoreline no other fixture match carries, so the pre-match test can prove the
 * previous snapshot does not contain it instead of guessing from prose.
 */
const UNPLAYED: FormMatch = {
  gameweek: 14,
  opponent: "Coventry City",
  atHome: true,
  score: "9-0",
  goalsFor: 9,
  goalsAgainst: 0,
  outcome: "W",
};

/** Explicit MD16 fixture match: won 2–0 away, 16 played, 14 points. */
const MD16_MATCH: FormMatch = {
  gameweek: 16,
  opponent: "Arsenal",
  atHome: false,
  score: "2-0",
  goalsFor: 2,
  goalsAgainst: 0,
  outcome: "W",
};

interface FormOverrides {
  previous?: Partial<FormEntry>;
  current?: Partial<FormEntry>;
}

function previousForm(overrides: Partial<FormEntry> = {}): FormEntry {
  return {
    position: 19,
    played: 10,
    points: 4,
    won: 1,
    drawn: 1,
    lost: 8,
    goalsFor: 12,
    goalsAgainst: 20,
    lastFive: [NEWCASTLE],
    lastWin: null,
    winlessRun: 6,
    concededLastThree: 6,
    concededSeasonFirstThree: 6,
    manager: {
      firstGameweek: 11,
      matches: 0,
      points: 0,
      conceded: 0,
      firstThree: { points: 0, conceded: 0 },
    },
    ...overrides,
  };
}

function currentForm(overrides: Partial<FormEntry> = {}): FormEntry {
  return {
    position: 19,
    played: 11,
    points: 10,
    won: 3,
    drawn: 1,
    lost: 7,
    goalsFor: 20,
    goalsAgainst: 22,
    lastFive: [UNPLAYED, NEWCASTLE],
    lastWin: null,
    winlessRun: 0,
    concededLastThree: 6,
    concededSeasonFirstThree: 6,
    manager: {
      firstGameweek: 11,
      matches: 1,
      points: 3,
      conceded: 0,
      firstThree: { points: 3, conceded: 0 },
    },
    ...overrides,
  };
}

const ROW_TEMPLATE: StatusTableRow = {
  position: 1,
  club: "Club 1",
  played: 11,
  won: 3,
  drawn: 1,
  lost: 7,
  goalsFor: 20,
  goalsAgainst: 22,
  goalDifference: -2,
  points: 10,
};

/**
 * Two-row table the neighbour sentence can read without borrowing a committed
 * position: the neighbour club sits immediately above United in both
 * snapshots, with a different gap so the mode selection is observable.
 */
function tableFixture(): StatusTable {
  const row = (overrides: Partial<StatusTableRow>): StatusTableRow => ({
    ...ROW_TEMPLATE,
    ...overrides,
  });

  return {
    previous: [
      row({
        position: 18,
        club: "Sunderland",
        points: 9,
        goalDifference: -11,
      }),
      row({
        position: 19,
        club: "Manchester United",
        points: 8,
        goalDifference: -12,
      }),
    ],
    current: [
      row({
        position: 18,
        club: "Sunderland",
        points: 15,
        goalDifference: -8,
      }),
      row({
        position: 19,
        club: "Manchester United",
        points: 11,
        goalDifference: -12,
      }),
    ],
  };
}

/**
 * An explicit status whose latest match is the Coventry win, so the
 * present-day exposure is the net £210M while the previous snapshot still
 * shows the gross £350M. Tests overwrite the fields they control.
 */
function statusFixture(
  formOverrides: FormOverrides = {},
  overrides: Partial<Omit<Status, "form">> = {},
): Status {
  return {
    updatedAt: "2026-12-13T20:33:42.872Z",
    gameweek: 11,
    previousGameweek: 10,
    played: 11,
    won: 3,
    drawn: 1,
    lost: 7,
    points: 10,
    goalsFor: 20,
    goalsAgainst: 22,
    goalDifference: -2,
    position: 19,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 12, gap: 2 },
    table: tableFixture(),
    manager: {
      firstGameweek: 11,
      matches: 1,
      points: 3,
      conceded: 0,
      firstThree: { points: 3, conceded: 0 },
    },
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
    ...overrides,
    form: {
      previous: previousForm(formOverrides.previous),
      current: currentForm(formOverrides.current),
    },
  };
}

function simulationFixture(overrides: Partial<Simulation> = {}): Simulation {
  const snapshot = (
    throughGameweek: number,
    pointsAtCutoff: number,
    relegationProbability: number,
    expectedPoints: number,
  ) => ({
    throughGameweek,
    matchesPlayed: throughGameweek * 10,
    remainingFixtures: 380 - throughGameweek * 10,
    pointsAtCutoff,
    positionAtCutoff: 19,
    relegationProbability,
    expectedPoints,
    meanPosition: 16.04,
  });

  return {
    model: {
      name: "The Screams Model",
      method: "Poisson goal model",
      runs: 10000,
      seed: 1,
      generatedAt: "2026-12-13T20:33:42.872Z",
      source: "fixture",
      homeAverageGoals: 1.5,
      horizon: {
        halfLifeMatchdays: 20,
        flatten: 0.3,
        priorSeason: 0.5,
        priorMatches: 100,
      },
    },
    variants: { equalTeams: 50, formOnly: 59.9, ratingsAtFaceValue: 14.8 },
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
      previous: snapshot(10, 4, 12.3, 30.6),
      current: snapshot(11, 10, 87.6, 55.5),
    },
    delta: 75.3,
    ...overrides,
  };
}

function playerFixture(
  id: number,
  name: string,
  bigChancesMissed: number,
): SquadPlayer {
  return {
    id,
    name,
    shirt: id,
    position: "Midfielder",
    nation: "England",
    ageYears: 25,
    appearances: 11,
    minutes: 900,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    errorsLeadingToGoal: 0,
    bigChancesMissed,
    duelsWon: 0,
  };
}

/** An explicit squad: player 0 has four big chances missed, player 1 none. */
function squadFixture(overrides: Partial<SquadData> = {}): SquadData {
  const entities = Object.fromEntries(
    SQUAD_ENTITY_KEYS.map((key) => [key, "ok"]),
  ) as SquadEntities;

  return {
    updatedAt: "2026-12-13T20:33:42.872Z",
    compSeason: 841,
    teamId: 12,
    entities,
    players: [playerFixture(1, "Alpha", 4), playerFixture(2, "Beta", 0)],
    ...overrides,
  };
}

/** Adds `delta` to player 0's misses and leaves every other player alone. */
function withExtraBigChances(squad: SquadData, delta: number): SquadData {
  return {
    ...squad,
    players: squad.players.map((player, index) =>
      index === 0
        ? { ...player, bigChancesMissed: player.bigChancesMissed + delta }
        : player,
    ),
  };
}

function squeezeCurrentSnapshot(
  overrides: Partial<SimulationSnapshot>,
): Simulation {
  const simulation = simulationFixture();

  return {
    ...simulation,
    snapshots: {
      ...simulation.snapshots,
      current: { ...simulation.snapshots.current, ...overrides },
    },
  };
}

function bigChancesTotal(squad: SquadData): number {
  return squad.players.reduce(
    (total, player) => total + player.bigChancesMissed,
    0,
  );
}

function factContaining(needle: string, list: string[]): string {
  const match = list.find((fact) => fact.includes(needle));
  if (!match) assert.fail(`no fact contains "${needle}"`);
  return match;
}

/**
 * The fixture block must stay a block of at least five sentences. (The same
 * shape on the committed files is asserted in season-invariants.test.ts.)
 */
test("the fixture files produce at least five distinct, number-led sentences in both modes", () => {
  for (const mode of [PRE, POST]) {
    const list = absurdFacts(
      statusFixture(),
      simulationFixture(),
      squadFixture(),
      mode,
    );

    assert.ok(list.length >= 5, `${mode} needs at least five facts`);
    assert.equal(new Set(list).size, list.length, "no sentence may repeat");

    for (const fact of list) {
      assert.ok(fact.trim().length > 0, "no empty sentence");
      assert.ok(fact.length <= 90, `sentence is too long: ${fact}`);
      assert.match(
        fact,
        /^(?:\d|£)/,
        `every line must open with a derived number: ${fact}`,
      );
    }
  }
});

test("the big-chances sentence follows the squad total by exactly the delta", () => {
  const status = statusFixture();
  const simulation = simulationFixture();
  const squad = squadFixture();
  const base = bigChancesTotal(squad);

  const before = factContaining(
    "big chances missed",
    absurdFacts(status, simulation, squad, POST),
  );

  const delta = 10;
  const mutated = withExtraBigChances(squad, delta);
  const after = factContaining(
    "big chances missed",
    absurdFacts(status, simulation, mutated, POST),
  );

  assert.equal(bigChancesTotal(mutated), base + delta);
  assert.ok(before.startsWith(`${base} big chances missed`), before);
  assert.ok(after.startsWith(`${base + delta} big chances missed`), after);
  assert.ok(
    after.includes(
      `${((base + delta) / status.form.current.played).toFixed(1)} a match`,
    ),
    after,
  );
});

test("a missing big-chances entity drops the sentence instead of publishing zeros", () => {
  const squad = squadFixture();
  const failedFeed: SquadData = {
    ...squad,
    entities: { ...squad.entities, big_chances_missed: "missing" },
    players: squad.players.map((player) => ({
      ...player,
      bigChancesMissed: 0,
    })),
  };
  const list = absurdFacts(
    statusFixture(),
    simulationFixture(),
    failedFeed,
    POST,
  );

  assert.ok(list.length >= 5, "the block still has five facts without it");
  assert.equal(
    list.find((fact) => fact.includes("big chances")),
    undefined,
    "the sentence must be gone, not rewritten",
  );
});

test("the squad sentence is omitted when the entity map is absent", () => {
  const squad = squadFixture();
  const list = absurdFacts(
    statusFixture(),
    simulationFixture(),
    { ...squad, entities: undefined },
    POST,
  );

  assert.ok(list.length >= 5);
  assert.ok(!list.some((fact) => fact.includes("big chances")));
});

test("the model sentence follows the simulation's equal-teams variant", () => {
  const simulation = simulationFixture();
  const before = factContaining(
    "if every club were exactly average",
    absurdFacts(statusFixture(), simulation, squadFixture(), POST),
  );

  const mutated = {
    ...simulation,
    variants: { ...simulation.variants, equalTeams: 90.7 },
  };
  const after = factContaining(
    "if every club were exactly average",
    absurdFacts(statusFixture(), mutated, squadFixture(), POST),
  );

  assert.ok(
    before.includes(formatProbability(simulation.variants.equalTeams)),
    before,
  );
  assert.ok(after.includes(formatProbability(mutated.variants.equalTeams)), after);
  assert.notEqual(after, before);
});

test("the winless sentence is driven by the fixture's run and latest result", () => {
  const simulation = simulationFixture();
  const squad = squadFixture();
  const latest = UNPLAYED;
  const result = `${latest.score.replace("-", "–")} at home to ${shortClubName(latest.opponent)}`;

  const six = factContaining(
    "without a win",
    absurdFacts(
      statusFixture({ current: { winlessRun: 6 } }),
      simulation,
      squad,
      POST,
    ),
  );
  assert.ok(six.startsWith("6 league games without a win, the latest a"), six);
  assert.ok(six.includes(result), six);

  const one = factContaining(
    "without a win",
    absurdFacts(
      statusFixture({ current: { winlessRun: 1 } }),
      simulation,
      squad,
      POST,
    ),
  );
  assert.ok(one.startsWith("1 league game without a win"), one);

  const none = factContaining(
    "without a win",
    absurdFacts(
      statusFixture({ current: { winlessRun: 0 }, previous: { winlessRun: 0 } }),
      simulation,
      squad,
      POST,
    ),
  );
  assert.ok(none.startsWith("0 league games without a win"), none);
  assert.ok(none.includes("kept it that way"), none);
});

test("an away defeat reads home team first, matching lastResultLine (AC31)", () => {
  const palaceDefeat: FormMatch = {
    gameweek: 15,
    opponent: "Crystal Palace",
    atHome: false,
    score: "1-2",
    goalsFor: 1,
    goalsAgainst: 2,
    outcome: "L",
  };

  const list = absurdFacts(
    statusFixture({
      current: { winlessRun: 1, lastFive: [palaceDefeat, NEWCASTLE] },
    }),
    simulationFixture(),
    squadFixture(),
    POST,
  );
  const fact = factContaining("without a win", list);

  assert.ok(fact.includes("a 2–1 away at Crystal Palace"), fact);
  assert.ok(lastResultLine(palaceDefeat).includes(homeFirstScore(palaceDefeat)), lastResultLine(palaceDefeat));
  assert.ok(fact.includes(homeFirstScore(palaceDefeat)), fact);
});

test("a home win reads home team first in the winless sentence", () => {
  const coventryWin: FormMatch = {
    gameweek: 14,
    opponent: "Coventry City",
    atHome: true,
    score: "3-1",
    goalsFor: 3,
    goalsAgainst: 1,
    outcome: "W",
  };

  const list = absurdFacts(
    statusFixture({
      current: { winlessRun: 0, lastFive: [coventryWin, NEWCASTLE] },
      previous: { winlessRun: 2 },
    }),
    simulationFixture(),
    squadFixture(),
    POST,
  );
  const fact = factContaining("without a win", list);

  assert.ok(fact.includes("then a 3–1 at home to Coventry"), fact);
  assert.ok(fact.includes(homeFirstScore(coventryWin)), fact);
});

test("a broken run is attributed to the previous snapshot's count", () => {
  const list = absurdFacts(
    statusFixture({ current: { winlessRun: 0 }, previous: { winlessRun: 4 } }),
    simulationFixture(),
    squadFixture(),
    POST,
  );
  const after = factContaining("without a win", list);

  assert.ok(after.startsWith("4 league games without a win, then a"), after);
  assert.ok(
    after.includes(
      `${UNPLAYED.score.replace("-", "–")} at home to ${shortClubName(UNPLAYED.opponent)}`,
    ),
    after,
  );
});

test("the pre-match view reads the previous snapshot and never the unplayed result", () => {
  const status = statusFixture();
  const simulation = simulationFixture();
  const squad = squadFixture();

  const previousScores = status.form.previous.lastFive.map((match) => match.score);
  assert.ok(
    !previousScores.includes(UNPLAYED.score),
    "fixture precondition: the previous snapshot must not carry the unplayed result",
  );

  const list = absurdFacts(status, simulation, squad, PRE);
  const unplayedResult = UNPLAYED.score.replace("-", "–");
  const unplayedOpponent = shortClubName(UNPLAYED.opponent);

  for (const fact of list) {
    assert.ok(
      !fact.includes(unplayedOpponent),
      `pre-match fact names the unplayed opponent: ${fact}`,
    );
    assert.ok(
      !fact.includes(unplayedResult),
      `pre-match fact uses the unplayed scoreline: ${fact}`,
    );
    assert.ok(
      !fact.includes("big chances"),
      "squad facts belong to the present-day feed",
    );
  }

  assert.ok(
    list.some((fact) => fact.startsWith(exposureFor(status.form.previous))),
    "the pre-match exposure comes from the previous snapshot",
  );
  assert.ok(
    !list.some((fact) => fact.includes(exposureFor(status.form.current))),
  );
  assert.ok(
    list.some((fact) =>
      fact.startsWith(
        formatProbability(simulation.snapshots.previous.relegationProbability),
      ),
    ),
  );
  assert.ok(
    list.some((fact) =>
      fact.startsWith(`${status.form.previous.points} points banked`),
    ),
  );
});

test("the present-day view reads only the current snapshot", () => {
  const status = statusFixture();
  const simulation = simulationFixture();
  const list = absurdFacts(status, simulation, squadFixture(), POST);

  assert.ok(
    list.some((fact) =>
      fact.startsWith(
        formatProbability(simulation.snapshots.current.relegationProbability),
      ),
    ),
  );
  assert.ok(
    list.some((fact) =>
      fact.startsWith(`${status.form.current.points} points banked`),
    ),
  );
  assert.ok(
    list.some((fact) => fact.startsWith(exposureFor(status.form.current))),
  );
  assert.ok(!list.some((fact) => fact.includes(grossExposure())));
  assert.ok(
    list.some((fact) =>
      fact.includes(
        `${UNPLAYED.score.replace("-", "–")} at home to ${shortClubName(UNPLAYED.opponent)}`,
      ),
    ),
  );
});

test("a mode reads only its own form snapshot", () => {
  const status = statusFixture({
    previous: { points: 3, goalsAgainst: 33, played: 10 },
    current: { points: 10, goalsAgainst: 22, played: 11 },
  });
  const simulation = simulationFixture();
  const squad = squadFixture();
  const pre = absurdFacts(status, simulation, squad, PRE);
  const post = absurdFacts(status, simulation, squad, POST);

  assert.ok(pre.some((fact) => fact.startsWith("3 points banked")));
  assert.ok(
    pre.some((fact) =>
      fact.startsWith(`${(33 / 10).toFixed(1)} goals conceded`),
    ),
  );
  assert.ok(!post.some((fact) => fact.startsWith("3 points banked")));
  assert.ok(post.some((fact) => fact.startsWith("10 points banked")));
  assert.ok(
    post.some((fact) =>
      fact.startsWith(`${(22 / 11).toFixed(1)} goals conceded`),
    ),
  );
});

test("a mode reads only its own model snapshot", () => {
  const status = statusFixture();
  const simulation = simulationFixture();
  const squad = squadFixture();
  const pre = absurdFacts(status, simulation, squad, PRE);
  const post = absurdFacts(status, simulation, squad, POST);
  const { previous, current } = simulation.snapshots;

  assert.ok(
    pre.some((fact) =>
      fact.startsWith(
        `${formatProbability(previous.relegationProbability)} to go down from ${previous.pointsAtCutoff} points at matchday ${previous.throughGameweek}`,
      ),
    ),
  );
  assert.ok(
    pre.some((fact) =>
      fact.startsWith(
        `${status.form.previous.points} points banked; the model still expects ${Math.round(previous.expectedPoints)} by May`,
      ),
    ),
  );
  assert.ok(
    !pre.some((fact) =>
      fact.startsWith(
        `${formatProbability(current.relegationProbability)} to go down`,
      ),
    ),
  );
  assert.ok(
    post.some((fact) =>
      fact.startsWith(
        `${status.form.current.points} points banked; the model still expects ${Math.round(current.expectedPoints)} by May`,
      ),
    ),
  );
});

test("every number in the index is read from an input, not hardcoded", () => {
  const status = statusFixture();
  const simulation = simulationFixture();
  const squad = squadFixture();
  const baseline = absurdFacts(status, simulation, squad, POST);
  const delta = 7;

  // Position 18 is the neighbour row in tableFixture(); mutating it by
  // position keeps this assertion free of any club name.
  const table = status.table.current.map((row) =>
    row.position === 18 ? { ...row, points: row.points + delta } : row,
  );
  const squadWithMoreMisses = withExtraBigChances(squad, delta);

  const mutations: [string, string[]][] = [
    [
      "status.form.current.points",
      absurdFacts(
        statusFixture({
          current: { points: status.form.current.points + delta },
        }),
        simulation,
        squad,
        POST,
      ),
    ],
    [
      "status.form.current.goalsAgainst",
      absurdFacts(
        statusFixture({
          current: { goalsAgainst: status.form.current.goalsAgainst + delta },
        }),
        simulation,
        squad,
        POST,
      ),
    ],
    [
      "status.form.current.played",
      absurdFacts(
        statusFixture({
          current: { played: status.form.current.played + 1 },
        }),
        simulation,
        squad,
        POST,
      ),
    ],
    [
      "status.form.current.winlessRun",
      absurdFacts(
        statusFixture({
          current: { winlessRun: status.form.current.winlessRun + delta },
        }),
        simulation,
        squad,
        POST,
      ),
    ],
    [
      "status.form.previous.winlessRun",
      absurdFacts(
        statusFixture({
          previous: { winlessRun: status.form.previous.winlessRun + delta },
        }),
        simulation,
        squad,
        POST,
      ),
    ],
    [
      "status.table.current",
      absurdFacts(
        statusFixture({}, { table: { ...status.table, current: table } }),
        simulation,
        squad,
        POST,
      ),
    ],
    [
      "simulation.snapshots.current.relegationProbability",
      absurdFacts(
        status,
        squeezeCurrentSnapshot({
          relegationProbability:
            simulation.snapshots.current.relegationProbability + delta,
        }),
        squad,
        POST,
      ),
    ],
    [
      "simulation.snapshots.current.expectedPoints",
      absurdFacts(
        status,
        squeezeCurrentSnapshot({
          expectedPoints: simulation.snapshots.current.expectedPoints + delta,
        }),
        squad,
        POST,
      ),
    ],
    [
      "simulation.variants.equalTeams",
      absurdFacts(
        status,
        {
          ...simulation,
          variants: {
            ...simulation.variants,
            equalTeams: simulation.variants.equalTeams + delta,
          },
        },
        squad,
        POST,
      ),
    ],
    [
      "squad.players[0].bigChancesMissed",
      absurdFacts(status, simulation, squadWithMoreMisses, POST),
    ],
  ];

  for (const [label, mutated] of mutations) {
    assert.notDeepEqual(
      mutated,
      baseline,
      `${label} must reach at least one sentence`,
    );
  }
});

test("an MD16 win moves every sentence to the new snapshot", () => {
  const status = statusFixture({
    previous: { winlessRun: 1 },
    current: {
      played: 16,
      points: 14,
      goalsAgainst: 32,
      winlessRun: 0,
      lastFive: [MD16_MATCH],
    },
  });
  const base = simulationFixture();
  const simulation: Simulation = {
    ...base,
    snapshots: {
      ...base.snapshots,
      current: {
        ...base.snapshots.current,
        throughGameweek: 16,
        pointsAtCutoff: 14,
        relegationProbability: 29.6,
        expectedPoints: 44.2,
      },
    },
  };

  const list = absurdFacts(status, simulation, squadFixture(), POST);

  assert.ok(
    list.some((fact) => fact.startsWith("14 points banked")),
    list.join("\n"),
  );
  assert.ok(
    list.some((fact) => fact.startsWith("29.6% to go down")),
    list.join("\n"),
  );
  const winless = factContaining("without a win", list);
  assert.ok(
    winless.startsWith("1 league game without a win, then a"),
    winless,
  );
  assert.ok(
    winless.includes(
      `${homeFirstScore(MD16_MATCH)} away at ${shortClubName(MD16_MATCH.opponent)}`,
    ),
    winless,
  );
  assert.equal(homeFirstScore(MD16_MATCH), "0–2");
});

test("a snapshot without a latest result drops the winless line instead of inventing one", () => {
  const list = absurdFacts(
    statusFixture({ current: { lastFive: [] } }),
    simulationFixture(),
    squadFixture(),
    POST,
  );

  assert.ok(list.length >= 5);
  assert.ok(!list.some((fact) => fact.includes("without a win")));
  assert.ok(list.every((fact) => fact.trim().length > 0));
});
