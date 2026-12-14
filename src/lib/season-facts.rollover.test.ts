import assert from "node:assert/strict";
import test from "node:test";

import {
  archiveSummary,
  revalidationAnnouncement,
} from "./season-facts.ts";
import type { FormEntry, Status } from "./status.ts";

/**
 * Explicit fixtures for a defeat, a win and a draw — no committed data is
 * imported, so the prose is checked against the match each fixture names.
 * Scores are stored from United's perspective, as in the feed.
 */

function formEntry(overrides: Partial<FormEntry>): FormEntry {
  return {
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
    ...overrides,
  };
}

const MANAGER_MD13 = {
  firstGameweek: 11,
  matches: 3,
  points: 0,
  conceded: 10,
  firstThree: { points: 0, conceded: 10 },
};
const MANAGER_MD15 = {
  firstGameweek: 11,
  matches: 5,
  points: 3,
  conceded: 13,
  firstThree: { points: 0, conceded: 10 },
};
const MANAGER_MD16 = {
  firstGameweek: 11,
  matches: 6,
  points: 4,
  conceded: 14,
  firstThree: { points: 0, conceded: 10 },
};

function baseStatus(): Status {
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
      previous: formEntry({ played: 14, points: 11, lost: 7 }),
      current: formEntry({
        played: 15,
        points: 11,
        lost: 8,
        manager: MANAGER_MD15,
      }),
    },
    manager: MANAGER_MD15,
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

/** MD15: United lost 1–2 away at Crystal Palace and stayed 19th on 11. */
const defeat: Status = baseStatus();

/** MD14: United beat Coventry City 3–1 at home and stayed 19th on 11. */
const win: Status = {
  ...baseStatus(),
  gameweek: 14,
  previousGameweek: 13,
  played: 14,
  points: 11,
  safety: { position: 17, team: "Ipswich Town", points: 12, gap: 1 },
  lastMatch: {
    gameweek: 14,
    opponent: "Coventry City",
    atHome: true,
    score: "3-1",
    goalsFor: 3,
    goalsAgainst: 1,
    kickoff: 1796488500000,
  },
  form: {
    previous: formEntry({
      played: 13,
      points: 8,
      won: 1,
      drawn: 5,
      lost: 7,
      manager: MANAGER_MD13,
    }),
    current: formEntry({
      played: 14,
      points: 11,
      won: 2,
      drawn: 5,
      lost: 7,
    }),
  },
  manager: {
    firstGameweek: 11,
    matches: 4,
    points: 3,
    conceded: 11,
    firstThree: { points: 0, conceded: 10 },
  },
};

/** MD16: United drew 1–1 with Brentford at home, 19th on 12 points. */
const draw: Status = {
  ...baseStatus(),
  gameweek: 16,
  previousGameweek: 15,
  played: 16,
  won: 2,
  drawn: 6,
  lost: 8,
  points: 12,
  position: 19,
  safety: { position: 17, team: "Sunderland", points: 14, gap: 2 },
  lastMatch: {
    gameweek: 16,
    opponent: "Brentford",
    atHome: true,
    score: "1-1",
    goalsFor: 1,
    goalsAgainst: 1,
    kickoff: 1798000000000,
  },
  form: {
    previous: formEntry({
      played: 15,
      points: 11,
      won: 2,
      drawn: 5,
      lost: 8,
      manager: MANAGER_MD15,
    }),
    current: formEntry({
      played: 16,
      points: 12,
      won: 2,
      drawn: 6,
      lost: 8,
      position: 19,
      manager: MANAGER_MD16,
    }),
  },
  manager: MANAGER_MD16,
};

test("archiveSummary names the defeat that was actually played", () => {
  assert.equal(
    archiveSummary(defeat),
    "Matchday 15 standings · the bottom six. The 2–1 defeat at Crystal Palace leaves United 19th on 11 points, 2 points behind 17th-placed Sunderland.",
  );
  assert.equal(
    revalidationAnnouncement(defeat),
    "Present-day snapshot revalidated. Manchester United sit 19th with 11 points after losing 2–1 at Crystal Palace.",
  );
});

test("archiveSummary names the win that was actually played", () => {
  assert.equal(
    archiveSummary(win),
    "Matchday 14 standings · the bottom six. The 3–1 win over Coventry leaves United 19th on 11 points, one point behind 17th-placed Ipswich.",
  );
  assert.equal(
    revalidationAnnouncement(win),
    "Present-day snapshot revalidated. Manchester United sit 19th with 11 points after beating Coventry City 3–1.",
  );
});

test("archiveSummary names the draw that was actually played", () => {
  assert.equal(
    archiveSummary(draw),
    "Matchday 16 standings · the bottom six. The 1–1 draw with Brentford leaves United 19th on 12 points, 2 points behind 17th-placed Sunderland.",
  );
  assert.equal(
    revalidationAnnouncement(draw),
    "Present-day snapshot revalidated. Manchester United sit 19th with 12 points after drawing 1–1 with Brentford.",
  );
});
