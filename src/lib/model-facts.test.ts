import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  formatProbability,
  formatPublishedProbability,
  modelProse,
} from "./model-facts.ts";
import { shortClubName, medianOf, rescuePath, rescueTargetFromFinalPoints } from "./season-facts.ts";
import type { Simulation } from "./simulation.ts";
import type { Status } from "./status.ts";

/**
 * Explicit MD15 fixture: lost the latest match away, still 19th on 11.
 * Every status below derives from this fixture object, never from the
 * committed status file, so the next matchday cannot break these tests.
 */
function md15Status(): Status {
  return {
    updatedAt: "2026-12-13T21:19:36.863Z",
    gameweek: 15,
    previousGameweek: 14,
    played: 15,
    won: 2,
    drawn: 5,
    lost: 8,
    points: 11,
    goalsFor: 19,
    goalsAgainst: 32,
    goalDifference: -13,
    position: 19,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 2 },
    table: { previous: [], current: [] },
    form: {
      previous: {
        position: 19,
        played: 14,
        points: 11,
        won: 2,
        drawn: 5,
        lost: 7,
        goalsFor: 18,
        goalsAgainst: 30,
        lastFive: [],
        lastWin: {
          gameweek: 14,
          opponent: "Coventry City",
          atHome: true,
          score: "3-1",
          kickoff: 1796488500000,
        },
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
      },
      current: {
        position: 19,
        played: 15,
        points: 11,
        won: 2,
        drawn: 5,
        lost: 8,
        goalsFor: 19,
        goalsAgainst: 32,
        lastFive: [],
        lastWin: {
          gameweek: 14,
          opponent: "Coventry City",
          atHome: true,
          score: "3-1",
          kickoff: 1796488500000,
        },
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
      },
    },
    manager: {
      firstGameweek: 11,
      matches: 5,
      points: 3,
      conceded: 13,
      firstThree: { points: 0, conceded: 10 },
    },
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
  };
}

/** Explicit MD14 fixture: the latest match is the home win in this object. */
function coventryStatus(): Status {
  return {
    ...md15Status(),
    gameweek: 14,
    previousGameweek: 13,
    played: 14,
    lost: 7,
    goalsFor: 18,
    goalsAgainst: 30,
    lastMatch: {
      gameweek: 14,
      opponent: "Coventry City",
      atHome: true,
      score: "3-1",
      goalsFor: 3,
      goalsAgainst: 1,
      kickoff: 1796488500000,
    },
  };
}

/** Explicit MD16 fixture: won 2–0 away in gameweek 16, 16 played, 14 points. */
function md16Status(): Status {
  return {
    ...md15Status(),
    gameweek: 16,
    previousGameweek: 15,
    played: 16,
    won: 3,
    points: 14,
    goalsFor: 21,
    goalDifference: -11,
    safety: { position: 17, team: "Sunderland", points: 15, gap: 1 },
    pointsFromSafety: 1,
    manager: {
      firstGameweek: 11,
      matches: 6,
      points: 6,
      conceded: 13,
      firstThree: { points: 0, conceded: 10 },
    },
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
  };
}

/** Explicit simulation fixture at the MD15 values the prose test asserts. */
function simulationFixture(overrides: Partial<Simulation> = {}): Simulation {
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
      ratingsAtFaceValue: 14.8,
      equalTeams: 47.9,
      formOnly: 59.9,
    },
    references: {
      asOf: "2026-12-04",
      note: "fixture",
      source: "fixture",
      url: "https://example.invalid",
      models: [
        { name: "Opta supercomputer", relegationProbability: 39.4 },
        { name: "Sky Sports supercomputer", relegationProbability: 48 },
      ],
    },
    snapshots: {
      previous: snapshot(14, 37.8),
      current: snapshot(15, 37.7),
    },
    delta: -0.1,
    ...overrides,
  };
}

test("formatProbability keeps whole numbers bare and rounds others to one decimal", () => {
  assert.equal(formatProbability(48), "48%");
  assert.equal(formatProbability(46), "46%");
  assert.equal(formatProbability(39.4), "39.4%");
  assert.equal(formatProbability(20.1), "20.1%");
  assert.equal(formatProbability(39.0), "39%");
  assert.equal(formatProbability(39.04), "39%");
});

test("hero reference list and footnote share one published formatter (issue #26, round 2)", () => {
  // One decimal, trailing ".0" dropped, for every published reference.
  assert.equal(formatPublishedProbability(39.4), "39.4%");
  assert.equal(formatPublishedProbability(48), "48%");
  assert.equal(formatPublishedProbability(48.0), "48%");
  assert.equal(formatPublishedProbability(39.0), "39%");
  assert.equal(formatProbability, formatPublishedProbability);

  // The footnote renders the references through that same formatter.
  const fixture = simulationFixture();
  const [first, second] = fixture.references.models;
  const prose = modelProse(fixture, md15Status());
  assert.ok(
    prose.includes(
      `Opta publishes ${formatPublishedProbability(first.relegationProbability)} and Sky Sports ${formatPublishedProbability(second.relegationProbability)}, both on 2026-12-04 before Coventry.`,
    ),
    prose,
  );
  assert.ok(prose.includes("Opta publishes 39.4% and Sky Sports 48%"), prose);

  // The hero list renders each reference through the same formatter,
  // never through its own whole-percent rounding.
  const root = new URL("../../", import.meta.url);
  const hero = readFileSync(
    root.pathname + "src/components/sections/HeroBarometer.tsx",
    "utf8",
  );
  assert.ok(
    hero.includes("formatPublishedProbability(reference.relegationProbability)"),
    "hero reference list uses the published formatter",
  );
  assert.ok(
    !hero.includes("Math.round(reference.relegationProbability)"),
    "hero reference list must not round references separately",
  );
});

test("modelProse renders the fixture simulation word for word", () => {
  const fixtureStatus = md15Status();
  const opponent = fixtureStatus.lastMatch?.opponent;

  assert.equal(
    modelProse(simulationFixture(), fixtureStatus),
    `Match statistics and standings are verified via the official Premier League API for the 2026/27 campaign. Relegation odds come from The Screams Model: a Poisson goal model fitted on this season and last, weighted half as heavily per 20 matchdays of age, and calibrated against the league average — 15 games carry little signal, so it keeps 30% of the raw edge. It gives 37.8% before ${opponent} and 37.7% after. The headline move is split in a fixed order — own result, then the bottom six, then the rest of the league — as an attribution, not three independent measurements, and each component carries roughly ±0.5 pp of simulation noise. Take this season's goals at face value and the same method says 14.8%; treat every club as equal and it says 47.9%. Opta publishes 39.4% and Sky Sports 48%, both on 2026-12-04 before Coventry. Balance-sheet figures are from the club's audited FY2025 accounts; the revenue contraction is a modelled downside case, not club guidance.`,
  );
});

test("modelProse states the round split is a fixed-order attribution with noise (AC6)", () => {
  const prose = modelProse(simulationFixture(), md15Status());

  assert.ok(
    prose.includes(
      "The headline move is split in a fixed order — own result, then the bottom six, then the rest of the league — as an attribution, not three independent measurements, and each component carries roughly ±0.5 pp of simulation noise.",
    ),
    prose,
  );
});

test("modelProse reads the before and after figures from their own snapshots", () => {
  const base = simulationFixture();
  const fixture: Simulation = {
    ...base,
    snapshots: {
      previous: { ...base.snapshots.previous, relegationProbability: 46.4 },
      current: { ...base.snapshots.current, relegationProbability: 51.2 },
    },
    variants: { ...base.variants, equalTeams: 44 },
  };

  const prose = modelProse(fixture, coventryStatus());

  assert.ok(prose.includes("It gives 46.4% before Coventry and 51.2% after."));
  assert.ok(prose.includes("treat every club as equal and it says 44%."));
  assert.ok(!prose.includes("38%"));
});

test("modelProse reads the previous snapshot's relegation probability", () => {
  const base = simulationFixture();
  const fixture: Simulation = {
    ...base,
    snapshots: {
      previous: { ...base.snapshots.previous, relegationProbability: 51.2 },
      current: { ...base.snapshots.current, relegationProbability: 37.6 },
    },
  };

  assert.ok(
    modelProse(fixture, coventryStatus()).includes(
      "It gives 51.2% before Coventry and 37.6% after.",
    ),
  );
});

test("modelProse reads the ratings-at-face-value variant", () => {
  const base = simulationFixture();
  const fixture: Simulation = {
    ...base,
    variants: { ...base.variants, ratingsAtFaceValue: 27.5 },
  };

  assert.ok(
    modelProse(fixture, md15Status()).includes(
      "Take this season's goals at face value and the same method says 27.5%;",
    ),
  );
});

test("modelProse reads the first reference's relegation probability", () => {
  const base = simulationFixture();
  const [first, second] = base.references.models;
  const fixture: Simulation = {
    ...base,
    references: {
      ...base.references,
      models: [{ ...first, relegationProbability: 35.2 }, second],
    },
  };

  assert.ok(
    modelProse(fixture, md15Status()).includes("Opta publishes 35.2%"),
  );
});

test("modelProse reads the second reference's name", () => {
  const base = simulationFixture();
  const [first, second] = base.references.models;
  const fixture: Simulation = {
    ...base,
    references: {
      ...base.references,
      models: [first, { ...second, name: "Opta supercomputer" }],
    },
  };

  const prose = modelProse(fixture, md15Status());

  assert.ok(prose.includes("and Opta 48%, both on 2026-12-04 before Coventry."));
  assert.ok(!prose.includes("supercomputer"));
});

test("modelProse reads the horizon flattening as a percentage", () => {
  const base = simulationFixture();
  const fixture: Simulation = {
    ...base,
    model: {
      ...base.model,
      horizon: { ...base.model.horizon, flatten: 0.25 },
    },
  };

  const prose = modelProse(fixture, md15Status());

  assert.ok(prose.includes("it keeps 25% of the raw edge"));
  assert.ok(!prose.includes("30%"));
});

test("modelProse reads the current snapshot's gameweek", () => {
  const base = simulationFixture();
  const fixture: Simulation = {
    ...base,
    snapshots: {
      previous: { ...base.snapshots.previous, throughGameweek: 99 },
      current: { ...base.snapshots.current, throughGameweek: 12 },
    },
  };

  const prose = modelProse(fixture, md15Status());

  assert.ok(prose.includes("12 games carry little signal"), prose);
  assert.ok(!prose.includes("99 games carry little signal"), prose);
});

test("modelProse reads the last opponent and shortens it for prose", () => {
  const fixtureStatus = md16Status();
  const opponent = fixtureStatus.lastMatch?.opponent;
  const base = simulationFixture();
  const simFixture: Simulation = {
    ...base,
    snapshots: {
      previous: { ...base.snapshots.previous, relegationProbability: 46.4 },
      current: { ...base.snapshots.current, relegationProbability: 37.6 },
    },
  };

  assert.ok(
    modelProse(simFixture, fixtureStatus).includes(
      `It gives 46.4% before ${opponent} and 37.6% after.`,
    ),
  );
});

test("Manchester City is Man City in the prose short name too (AC78)", () => {
  // Both short-name helpers share the one explicit map in season-facts:
  // the model prose must never collapse either Manchester club to a
  // bare, ambiguous "Manchester".
  assert.equal(shortClubName("Manchester City"), "Man City");
  assert.equal(shortClubName("Manchester United"), "Manchester United");

  const cityStatus: Status = {
    ...md15Status(),
    lastMatch: {
      gameweek: 15,
      opponent: "Manchester City",
      atHome: true,
      score: "1-1",
      goalsFor: 1,
      goalsAgainst: 1,
      kickoff: 1797188400000,
    },
  };
  const cityProse = modelProse(simulationFixture(), cityStatus);
  assert.ok(cityProse.includes("before Man City and"), cityProse);
  assert.ok(!cityProse.includes("before Manchester and"), cityProse);

  const unitedStatus: Status = {
    ...md15Status(),
    lastMatch: {
      gameweek: 15,
      opponent: "Manchester United",
      atHome: true,
      score: "0-0",
      goalsFor: 0,
      goalsAgainst: 0,
      kickoff: 1797188400000,
    },
  };
  const unitedProse = modelProse(simulationFixture(), unitedStatus);
  assert.ok(
    unitedProse.includes("before Manchester United and"),
    unitedProse,
  );
});

test("modelProse follows an MD16 win instead of the MD15 defeat", () => {
  const fixtureStatus = md16Status();
  const opponent = fixtureStatus.lastMatch?.opponent;
  const previousOpponent = md15Status().lastMatch?.opponent;
  const base = simulationFixture();
  const simFixture: Simulation = {
    ...base,
    snapshots: {
      previous: {
        ...base.snapshots.previous,
        throughGameweek: 15,
        relegationProbability: 37.7,
      },
      current: {
        ...base.snapshots.current,
        throughGameweek: 16,
        relegationProbability: 29.6,
      },
    },
  };

  const prose = modelProse(simFixture, fixtureStatus);

  assert.ok(prose.includes(`It gives 37.7% before ${opponent} and 29.6% after.`));
  assert.ok(prose.includes("16 games carry little signal"));
  assert.ok(!prose.includes(String(previousOpponent)));
});

test("rescue target is ceil(median simulated 18th-place final points + 1) (#68 AC6)", () => {
  assert.equal(medianOf([]), null);
  assert.equal(medianOf([38]), 38);
  assert.equal(medianOf([38, 40]), 39);
  assert.equal(medianOf([38, 39]), 38.5);
  assert.equal(medianOf([37, 38, 40]), 38);
  assert.equal(medianOf([37, 38, 40, 41]), 39);

  assert.equal(rescueTargetFromFinalPoints([]), null);
  assert.deepEqual(rescueTargetFromFinalPoints([38]), {
    points: 39,
    median: 38,
    runs: 1,
  });
  // Even count median 38.5 -> med + 1 = 39.5 -> ceil 40.
  assert.deepEqual(rescueTargetFromFinalPoints([38, 39]), {
    points: 40,
    median: 38.5,
    runs: 2,
  });
  // Odd count median 38 -> 39.
  assert.deepEqual(rescueTargetFromFinalPoints([37, 38, 40]), {
    points: 39,
    median: 38,
    runs: 3,
  });
  // Even count median 39 -> 40.
  assert.deepEqual(rescueTargetFromFinalPoints([37, 38, 40, 41]), {
    points: 40,
    median: 39,
    runs: 4,
  });
});

test("path to survival: target 39, 11 points after 16 matches gives 28 on 22, 1.27 vs 0.69 (#68 AC7)", () => {
  const path = rescuePath({ target: 39, points: 11, played: 16 });
  assert.equal(path.hasForecast, true);
  assert.equal(path.target, 39);
  assert.equal(path.pointsNeeded, 28);
  assert.equal(path.remainingMatches, 22);
  assert.equal(path.requiredPpg, 1.27);
  assert.equal(path.currentPpg, 0.69);
  assert.equal(path.targetReached, false);
  assert.equal(path.impossible, false);
  assert.equal(path.requiredPpg?.toFixed(2), "1.27");
  assert.equal(path.currentPpg?.toFixed(2), "0.69");
});

test("previous snapshot target 40 from 11 points after 15 gives 29 on 23, 1.26 vs 0.73 (#72)", () => {
  const path = rescuePath({ target: 40, points: 11, played: 15 });
  assert.equal(path.hasForecast, true);
  assert.equal(path.target, 40);
  assert.equal(path.pointsNeeded, 29);
  assert.equal(path.remainingMatches, 23);
  assert.equal(path.requiredPpg, 1.26);
  assert.equal(path.currentPpg, 0.73);
  assert.equal(path.targetReached, false);
  assert.equal(path.impossible, false);
  assert.equal(path.requiredPpg?.toFixed(2), "1.26");
  assert.equal(path.currentPpg?.toFixed(2), "0.73");
});

test("rescue path guards zero games, zero played, reached, impossible and missing forecasts (#68 AC7)", () => {
  const seasonOver = rescuePath({ target: 39, points: 30, played: 38 });
  assert.equal(seasonOver.remainingMatches, 0);
  assert.equal(seasonOver.pointsNeeded, 9);
  assert.equal(seasonOver.requiredPpg, null, "no division by zero remaining");
  assert.equal(seasonOver.impossible, true);
  assert.equal(seasonOver.currentPpg, 0.79);

  const seasonStart = rescuePath({ target: 39, points: 0, played: 0 });
  assert.equal(seasonStart.currentPpg, null, "no division by zero played");
  assert.equal(seasonStart.remainingMatches, 38);
  assert.equal(seasonStart.pointsNeeded, 39);
  assert.equal(seasonStart.requiredPpg, 1.03);
  assert.equal(seasonStart.impossible, false);

  const exact = rescuePath({ target: 39, points: 39, played: 30 });
  assert.equal(exact.pointsNeeded, 0, "target reached never negative");
  assert.equal(exact.targetReached, true);
  assert.equal(exact.requiredPpg, 0);
  assert.equal(exact.impossible, false);

  const over = rescuePath({ target: 39, points: 44, played: 30 });
  assert.equal(over.pointsNeeded, 0);
  assert.equal(over.targetReached, true);
  assert.equal(over.impossible, false);

  const impossible = rescuePath({ target: 39, points: 10, played: 30 });
  assert.equal(impossible.pointsNeeded, 29);
  assert.equal(impossible.remainingMatches, 8);
  assert.equal(impossible.requiredPpg, 3.63);
  assert.equal(impossible.impossible, true);

  const maximumStillPossible = rescuePath({ target: 39, points: 15, played: 30 });
  assert.equal(maximumStillPossible.pointsNeeded, 24);
  assert.equal(maximumStillPossible.requiredPpg, 3);
  assert.equal(maximumStillPossible.impossible, false, "exactly 3 per match is possible");

  const missing = rescuePath({ points: 11, played: 16 });
  assert.equal(missing.hasForecast, false);
  assert.equal(missing.target, null);
  assert.equal(missing.pointsNeeded, null);
  assert.equal(missing.requiredPpg, null);
  assert.equal(missing.currentPpg, 0.69);
});
