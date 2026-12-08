import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  assertLeagueSeason,
  CLUBS_PER_SEASON,
  MATCHES_PER_ROUND,
  MATCHES_PER_SEASON,
  PREMIER_LEAGUE_COMPETITION,
  ROUNDS_PER_SEASON,
  isPremierLeague,
} from "./competition.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Synthetic fixture, in the shape the Premier League feed returns. Payloads
 * are built here rather than read from `.cache/` or `src/data/`: the refresh
 * workflow runs this gate before it commits fresh data, so the tests must not
 * depend on today's numbers.
 */
function fixture(id, gameweek, homeId, awayId) {
  return {
    id,
    gameweek: {
      gameweek,
      compSeason: {
        id: 777,
        competition: {
          id: PREMIER_LEAGUE_COMPETITION,
          description: "Premier League",
          abbreviation: "EN_PR",
        },
      },
    },
    teams: [
      { team: { id: homeId }, score: null },
      { team: { id: awayId }, score: null },
    ],
  };
}

/** A season of `clubs` clubs over `rounds` rounds with `matchesPerRound` ties. */
function season({
  clubs = CLUBS_PER_SEASON,
  rounds = ROUNDS_PER_SEASON,
  matchesPerRound = clubs / 2,
} = {}) {
  const fixtures = [];
  let id = 1;

  for (let gameweek = 1; gameweek <= rounds; gameweek += 1) {
    for (let match = 0; match < matchesPerRound; match += 1) {
      fixtures.push(fixture(id, gameweek, match, match + matchesPerRound));
      id += 1;
    }
  }

  return { content: fixtures };
}

test("the shared competition constant is the Premier League", () => {
  // Written out on purpose: the test pins the value, so it must not read the
  // constant it is guarding.
  assert.equal(PREMIER_LEAGUE_COMPETITION, 1);

  assert.equal(isPremierLeague(1), true);
  for (const id of [2, 9, 0, undefined]) {
    assert.equal(isPremierLeague(id), false);
  }
});

test("a synthetic league season passes the shape guard", () => {
  const payload = season();

  assert.equal(payload.content.length, 380);
  assert.doesNotThrow(() => assertLeagueSeason(payload, "test season"));
});

test("a season with matches moved between rounds passes the shape guard", () => {
  // The real 2025/26 feed has nine matches in gameweek 31 and eleven in
  // gameweek 36 after a rescheduling. That is normal Premier League data, so
  // it must pass: 380 matches and 38 per club still hold.
  const payload = season();
  const moved = payload.content.find(
    (entry) => entry.gameweek.gameweek === 31,
  );
  moved.gameweek.gameweek = 36;

  const perGameweek = new Map();
  for (const entry of payload.content) {
    const gameweek = entry.gameweek.gameweek;
    perGameweek.set(gameweek, (perGameweek.get(gameweek) ?? 0) + 1);
  }

  assert.equal(payload.content.length, 380);
  assert.equal(perGameweek.get(31), 9);
  assert.equal(perGameweek.get(36), 11);
  assert.doesNotThrow(() => assertLeagueSeason(payload, "rescheduled"));
});

test("a Champions League-shaped payload is rejected", () => {
  const payload = season({ clubs: 36, rounds: 8 });

  assert.throws(
    () => assertLeagueSeason(payload, "champions league"),
    /expected 20 clubs, found 36/,
  );
});

test("a payload short of 380 matches is rejected", () => {
  const payload = season();
  payload.content.pop();

  assert.throws(
    () => assertLeagueSeason(payload, "short season"),
    /expected 380 matches, found 379/,
  );
});

test("a fixture without a gameweek is rejected", () => {
  const payload = season();
  delete payload.content[0].gameweek;

  assert.throws(
    () => assertLeagueSeason(payload, "ungrouped fixture"),
    /fixture 1 has no gameweek/,
  );
});

test("a gameweek below one is rejected", () => {
  const payload = season();
  payload.content[0].gameweek.gameweek = 0;

  assert.throws(
    () => assertLeagueSeason(payload, "early fixture"),
    /fixture 1 has gameweek 0, expected an integer of at least 1/,
  );
});

test("a fixture from another competition is rejected by name", () => {
  const payload = season();
  const foreign = payload.content[0];
  foreign.gameweek.compSeason.competition = {
    id: 2,
    description: "Champions League",
    abbreviation: "CL",
  };

  assert.throws(
    () => assertLeagueSeason(payload, "other competition"),
    /fixture 1 belongs to competition 2 \(Champions League \/ CL\), expected 1 \(Premier League\)/,
  );
});

test("a fixture without a competition is rejected", () => {
  const payload = season();
  delete payload.content[0].gameweek.compSeason.competition;

  assert.throws(
    () => assertLeagueSeason(payload, "unknown competition"),
    /fixture 1 has no gameweek\.compSeason\.competition/,
  );
});

test("a club that plays 37 matches is rejected", () => {
  const payload = season();
  // Team 10 already plays in gameweek 1, so it is checked early. Hand one of
  // its later matches to team 19 instead: the payload still has 20 clubs and
  // 380 matches, but no club plays the 38 a double round-robin gives them.
  const short = payload.content.find(
    (entry) => entry.gameweek.gameweek === 2 && entry.teams[1].team.id === 10,
  );
  short.teams[1].team.id = 19;

  assert.throws(
    () => assertLeagueSeason(payload, "short club"),
    /club 10 appears in 37 matches, expected 38/,
  );
});

test("the season arithmetic is pinned and the guard enforces the club count", () => {
  assert.equal(MATCHES_PER_SEASON, 380);
  assert.equal(MATCHES_PER_ROUND, 10);
  assert.equal(CLUBS_PER_SEASON, 20);

  // One extra club per match gives 22 clubs (0..21) and 418 matches. The guard
  // must name the club count, so a drift in CLUBS_PER_SEASON shows up here and
  // not only on the pins above.
  const payload = season({ matchesPerRound: MATCHES_PER_ROUND + 1 });

  assert.throws(
    () => assertLeagueSeason(payload, "extra clubs"),
    /expected 20 clubs, found 22/,
  );
});

test("the scripts and the app import the constant and build URLs from it", () => {
  const sources = [
    {
      path: "scripts/simulate-season.mjs",
      urls: [/comps=\$\{PREMIER_LEAGUE_COMPETITION\}/],
    },
    {
      path: "scripts/schedule-next-refresh.mjs",
      urls: [/comps=\$\{PREMIER_LEAGUE_COMPETITION\}/],
    },
    {
      path: "src/lib/api/premier-league.ts",
      urls: [
        /comp:\s*String\(PREMIER_LEAGUE_COMPETITION\)/,
        /comps:\s*String\(PREMIER_LEAGUE_COMPETITION\)/,
      ],
    },
  ];

  // Any inline `1` on a competition query parameter is drift, however the
  // constant is otherwise mentioned. `comps=1`, `comps: "1"`, `comp=1`,
  // `comp: String(1)` and `comps=${1}` all land here; `comps=${CONST}` and
  // `comp: String(CONST)` do not.
  const hardcodedCompetition =
    /\bcomps?\s*(?:=|:)\s*(?:String\(\s*)?["'`]?\$?\{?1\b/;

  for (const { path, urls } of sources) {
    const text = readFileSync(resolve(ROOT, path), "utf8");

    // The name must arrive through a real import from the shared module, not
    // through a comment or a local re-declaration.
    assert.match(
      text,
      /import\s*\{[^}]*\bPREMIER_LEAGUE_COMPETITION\b[^}]*\}\s*from\s*["'][^"']*competition\.mjs["']/,
      `${path} must import PREMIER_LEAGUE_COMPETITION from competition.mjs`,
    );

    for (const url of urls) {
      assert.match(text, url, `${path} must build its request URL from the constant`);
    }

    assert.doesNotMatch(
      text,
      hardcodedCompetition,
      `${path} must not hardcode the Premier League competition id`,
    );
    assert.doesNotMatch(
      text,
      /const COMPETITION\s*=/,
      `${path} must not declare its own competition`,
    );
    assert.doesNotMatch(
      text,
      /DEFAULT_COMPETITION\s*=/,
      `${path} must not declare its own default competition`,
    );
  }
});

test("the gate runs the schedule and competition tests in order", () => {
  const { scripts } = JSON.parse(
    readFileSync(resolve(ROOT, "package.json"), "utf8"),
  );
  const check = scripts.check;

  const schedule = check.indexOf("npm run test:schedule");
  const competition = check.indexOf("npm run test:competition");

  assert.ok(schedule !== -1, "check must run test:schedule");
  assert.ok(competition !== -1, "check must run test:competition");
  assert.ok(schedule < competition, "test:schedule must run first");
  assert.ok(
    competition < check.indexOf("next build"),
    "the tests must run before next build",
  );
});
