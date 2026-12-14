#!/usr/bin/env node
/**
 * The Screams Model — independent season simulation.
 *
 * Ratings and remaining fixtures come from the official Premier League
 * fixtures endpoint (compSeason 841, 2026/27). Goals are modelled as
 * independent Poisson draws whose means are derived from each side's
 * shrunk attack/defence ratios; 10,000 seasons are played out from a fixed
 * seed so the published probability is reproducible by anyone.
 *
 *   node scripts/simulate-season.mjs
 *   node scripts/simulate-season.mjs --runs=20000 --seed=42
 *
 * Writes src/data/simulation.json, which the page reads at build time.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  assertLeagueSeason,
  PREMIER_LEAGUE_COMPETITION,
} from "./lib/competition.mjs";
import {
  buildMatchBlock,
  latestCompletedFixture,
} from "./lib/match-events.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = resolve(ROOT, "src/data/simulation.json");
const STATUS_OUTPUT = resolve(ROOT, "src/data/status.json");
const CACHE = resolve(ROOT, ".cache/fixtures-2026-27.json");
const CACHE_PREV = resolve(ROOT, ".cache/fixtures-2025-26.json");
const SQUAD_OUTPUT = resolve(ROOT, "src/data/squad.json");

const COMP_SEASON = 841;
const SQUAD_COMP_SEASON = 841;
const SQUAD_TEAM_ID = 12;
// Previous season, used as the quality prior (independent of current form)
const PREV_SEASON = 777;
const TOTAL_TEAMS = 20;
const RELEGATION_PLACES = 3;
const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key, value ?? "true"];
  }),
);
const RUNS = Number(args.get("runs") ?? 10_000);
const SEED = Number(args.get("seed") ?? 20_261_206);
// Games of prior weight when smoothing team ratios (overridable: --shrinkage=3)
// Dixon-Coles low-score correction (overridable: --rho=-0.13)
const RHO = Number(args.get("rho") ?? -0.13);
// Matchdays after which a result carries half the weight of today's
// (--half-life=0 disables the decay, i.e. every result weighs the same)
const HALF_LIFE = Number(args.get("half-life") ?? 20);
const LAST_SEASON_GAMEWEEKS = 38;
// How much of the fitted edge over the league average to keep. 1 = take the
// ratings at face value, 0 = treat every club as average. Chosen by log-loss.
const FLATTEN = Number(args.get("flatten") ?? 0.3);
const settings = { flatten: FLATTEN };
/**
 * The first gameweek with the current manager in charge. This is the one
 * fixed fact about the appointment; every manager figure in status.json is
 * derived from the played matches at or after it, so it moves with the feed.
 */
const MANAGER_FIRST_GAMEWEEK = 11;

/**
 * The two snapshots the page toggles between are derived from the feed, not
 * written down: "current" is the last gameweek Manchester United have played,
 * "previous" is the round before it. When a round finishes the same rule moves
 * both forward, so there is nothing to edit after a match.
 */
function snapshotCutoffs(fixtures, unitedId) {
  if (args.has("gameweeks")) {
    const [previous, current] = args.get("gameweeks").split(",").map(Number);
    return { previous, current };
  }

  const unitedRounds = fixtures
    .filter(
      (fixture) =>
        fixture.played &&
        (fixture.home.id === unitedId || fixture.away.id === unitedId),
    )
    .map((fixture) => fixture.gameweek);

  const current = Math.max(...unitedRounds);
  return { previous: current - 1, current };
}

const SNAPSHOT_KEYS = ["previous", "current"];

async function loadFixtures() {
  if (args.has("fixtures")) {
    const payload = JSON.parse(
      readFileSync(resolve(ROOT, args.get("fixtures")), "utf8"),
    );
    assertLeagueSeason(payload, "Premier League fixtures");
    return payload;
  }

  if (args.has("offline") && existsSync(CACHE)) {
    const payload = JSON.parse(readFileSync(CACHE, "utf8"));
    assertLeagueSeason(payload, "Premier League fixtures");
    return payload;
  }

  const url =
    "https://footballapi.pulselive.com/football/fixtures" +
    `?comps=${PREMIER_LEAGUE_COMPETITION}&compSeasons=${COMP_SEASON}&pageSize=500&page=0`;

  const response = await fetch(url, {
    headers: {
      Origin: "https://www.premierleague.com",
      Referer: "https://www.premierleague.com/",
      "User-Agent":
        "theatre-of-screams/1.0 (+https://theatreofscreams.live)",
    },
  });

  if (!response.ok) {
    throw new Error(`Premier League fixtures request failed: ${response.status}`);
  }

  const payload = await response.json();
  assertLeagueSeason(payload, "Premier League fixtures");
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(payload, null, 1));
  return payload;
}

/**
 * Last season's fixtures, cached. These carry the only information the club
 * has not produced this season: the quality of the squad as it actually
 * performed over 38 games. Promoted clubs have no row here.
 */
async function loadPreviousSeason() {
  if (args.has("no-prior")) return null;
  if (args.has("offline") && existsSync(CACHE_PREV)) {
    const payload = JSON.parse(readFileSync(CACHE_PREV, "utf8"));
    assertLeagueSeason(payload, "Previous season fixtures");
    return payload;
  }

  const url =
    "https://footballapi.pulselive.com/football/fixtures" +
    `?comps=${PREMIER_LEAGUE_COMPETITION}&compSeasons=${PREV_SEASON}&pageSize=500&page=0`;

  const response = await fetch(url, {
    headers: {
      Origin: "https://www.premierleague.com",
      Referer: "https://www.premierleague.com/",
      "User-Agent":
        "theatre-of-screams/1.0 (+https://theatreofscreams.live)",
    },
  });

  if (!response.ok) {
    throw new Error(`Previous season request failed: ${response.status}`);
  }

  const payload = await response.json();
  assertLeagueSeason(payload, "Previous season fixtures");
  mkdirSync(dirname(CACHE_PREV), { recursive: true });
  writeFileSync(CACHE_PREV, JSON.stringify(payload, null, 1));
  return payload;
}

/** Completed matches of a finished season, for time-decayed ratings. */
function previousMatches(payload) {
  if (!payload) return [];

  return (payload.content ?? [])
    .map((fixture) => ({
      gameweek: gameweekOf(fixture),
      homeId: fixture.teams[0].team.id,
      awayId: fixture.teams[1].team.id,
      homeScore: fixture.teams[0].score,
      awayScore: fixture.teams[1].score,
    }))
    .filter((match) => match.homeScore != null && match.awayScore != null);
}

/**
 * The player-stats endpoint accepts the public stat labels but only returns
 * rows for the feed's own identifiers. For compSeason 841, `minutes_played`,
 * `assists`, `duels_won` and `big_chances_missed` answer 200 with an empty
 * content array; `mins_played`, `goal_assist`, `duel_won` and
 * `big_chance_missed` are the identifiers that carry the squad's numbers.
 * `error_leading_to_goal` is the feed's identifier for errors; it returns no
 * rows for United, so that field stays 0 and the entity is logged as missing.
 */
const SQUAD_ENTITIES = [
  { key: "appearances", entity: "appearances", status: "appearances" },
  { key: "minutes", entity: "mins_played", status: "minutes" },
  { key: "goals", entity: "goals", status: "goals" },
  { key: "assists", entity: "goal_assist", status: "assists" },
  { key: "yellowCards", entity: "yellow_card", status: "yellow_card" },
  { key: "redCards", entity: "red_card", status: "red_card" },
  { key: "duelsWon", entity: "duel_won", status: "duels_won" },
  {
    key: "errorsLeadingToGoal",
    entity: "error_leading_to_goal",
    status: "errors_leading_to_goal",
  },
  {
    key: "bigChancesMissed",
    entity: "big_chance_missed",
    status: "big_chances_missed",
  },
];

/** Read an existing data file without letting a half-written one kill the run. */
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Write through a temp file so readers only ever see a whole file. The temp
 * lives in the git-ignored `.cache` directory instead of beside the output: a
 * run killed between write and rename cannot leave a file that
 * `git add src/data` would commit. The rename stays atomic because both paths
 * are on the same filesystem.
 */
function writeJsonAtomic(path, value) {
  const temporary = resolve(ROOT, ".cache", `${basename(path)}.tmp`);
  mkdirSync(dirname(temporary), { recursive: true });
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temporary, path);
}

async function fetchSquadEntity(entity) {
  const url =
    "https://footballapi.pulselive.com/football/stats/ranked/players/" +
    `${entity}?comps=${PREMIER_LEAGUE_COMPETITION}&compSeasons=${SQUAD_COMP_SEASON}` +
    `&teams=${SQUAD_TEAM_ID}&page=0&pageSize=100&sort=desc`;

  const response = await fetch(url, {
    headers: {
      Origin: "https://www.premierleague.com",
      Referer: "https://www.premierleague.com/",
      Accept: "application/json",
      "User-Agent":
        "theatre-of-screams/1.0 (+https://theatreofscreams.live)",
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`Premier League squad request failed: ${response.status}`);
  }

  const payload = await response.json();
  return payload.stats?.content ?? [];
}

async function fetchFixtureDetail(fixtureId) {
  const response = await fetch(
    `https://footballapi.pulselive.com/football/fixtures/${fixtureId}`,
    {
      headers: {
        Origin: "https://www.premierleague.com",
        Referer: "https://www.premierleague.com/",
        Accept: "application/json",
        "User-Agent":
          "theatre-of-screams/1.0 (+https://theatreofscreams.live)",
      },
      signal: AbortSignal.timeout(15_000),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Premier League fixture ${fixtureId} request failed: ${response.status}`,
    );
  }

  return response.json();
}

/**
 * Pull the squad's player stats and write src/data/squad.json. Every fetched
 * entity is recorded as `ok` or `missing` so a failed call is visible in the
 * file instead of silently becoming a team of zeroes. Without appearances
 * there is no roster, so the file is written with no players and the missing
 * marker — the gate refuses to commit it.
 *
 * Alongside the season rows it writes the `match` block for the latest
 * completed United fixture (`latestFixture`, normalised): that match's own
 * events joined to the squad rows. A failed or partial fixture reading
 * writes `match: null` — the page then shows its unavailable sentence
 * instead of a list built on a half-read match.
 */
async function loadSquad(latestFixture = null, unitedId = SQUAD_TEAM_ID) {
  const results = await Promise.all(
    SQUAD_ENTITIES.map(async ({ key, entity, status }) => {
      try {
        const content = await fetchSquadEntity(entity);
        return { key, entity, status, content };
      } catch {
        return { key, entity, status, content: null };
      }
    }),
  );

  const entities = {};
  const rows = new Map();
  for (const { key, entity, status, content } of results) {
    if (!content?.length) {
      entities[status] = "missing";
      console.error(`squad: missing entity ${entity}`);
      continue;
    }

    entities[status] = "ok";
    rows.set(key, content);
  }

  const appearances = rows.get("appearances");
  if (!appearances) {
    console.error("squad: no appearances, writing the unavailable marker");
  }

  const values = new Map(
    [...rows].map(([key, content]) => [
      key,
      new Map(content.map((row) => [row.owner.playerId, row.value])),
    ]),
  );
  const valueFor = (key, playerId) => values.get(key)?.get(playerId) ?? 0;

  const players = (appearances ?? [])
    .map((row) => {
      const owner = row.owner;
      const playerId = owner.playerId;
      const age = Number.parseInt(owner.age, 10);

      return {
        id: playerId,
        name: owner.name.display,
        shirt: Number(owner.info?.shirtNum ?? 0),
        position: owner.info?.positionInfo ?? "",
        nation: owner.nationalTeam?.country ?? "",
        ageYears: Number.isNaN(age) ? 0 : age,
        appearances: row.value,
        minutes: valueFor("minutes", playerId),
        goals: valueFor("goals", playerId),
        assists: valueFor("assists", playerId),
        yellowCards: valueFor("yellowCards", playerId),
        redCards: valueFor("redCards", playerId),
        errorsLeadingToGoal: valueFor("errorsLeadingToGoal", playerId),
        bigChancesMissed: valueFor("bigChancesMissed", playerId),
        duelsWon: valueFor("duelsWon", playerId),
      };
    })
    .filter((player) => player.appearances > 0)
    .sort(
      (left, right) =>
        right.appearances - left.appearances ||
        left.name.localeCompare(right.name, "en"),
    );

  let match = null;
  if (latestFixture) {
    try {
      const detail = await fetchFixtureDetail(latestFixture.id);
      // buildMatchBlock only reads id/gameweek/kickoff from `meta`, all of
      // which the normalised fixture already carries.
      match = buildMatchBlock(detail, players, unitedId, latestFixture);
    } catch (error) {
      console.error(`squad: latest match unavailable (${error.message})`);
    }
  }

  const output = {
    updatedAt: new Date().toISOString(),
    compSeason: SQUAD_COMP_SEASON,
    teamId: SQUAD_TEAM_ID,
    entities,
    match,
    players,
  };

  // Keep the timestamp stable while the numbers are unchanged, so the
  // scheduled refresh only commits when a player's stats actually move.
  const previous = readJson(SQUAD_OUTPUT);
  if (previous) {
    const unchanged =
      previous.compSeason === output.compSeason &&
      previous.teamId === output.teamId &&
      JSON.stringify(previous.entities) === JSON.stringify(output.entities) &&
      JSON.stringify(previous.match ?? null) === JSON.stringify(output.match) &&
      JSON.stringify(previous.players) === JSON.stringify(output.players);
    if (unchanged) output.updatedAt = previous.updatedAt;
  }

  mkdirSync(dirname(SQUAD_OUTPUT), { recursive: true });
  writeJsonAtomic(SQUAD_OUTPUT, output);
  console.log(`written ${SQUAD_OUTPUT} (${players.length} players)`);
  return players.length;
}

/** mulberry32 — small, fast, deterministic. */
function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Knuth's method; means here are always well below 10. */

const gameweekOf = (fixture) => fixture.gameweek?.gameweek ?? 0;
const isPlayed = (fixture) => fixture.status === "C";

function normalise(payload) {
  const fixtures = payload.content.map((fixture) => ({
    id: fixture.id,
    gameweek: gameweekOf(fixture),
    played: isPlayed(fixture),
    kickoff: fixture.kickoff?.millis ?? null,
    home: {
      id: fixture.teams[0].team.id,
      name: fixture.teams[0].team.name,
      score: fixture.teams[0].score ?? null,
    },
    away: {
      id: fixture.teams[1].team.id,
      name: fixture.teams[1].team.name,
      score: fixture.teams[1].score ?? null,
    },
  }));

  const teams = new Map();
  for (const fixture of fixtures) {
    for (const side of [fixture.home, fixture.away]) {
      if (!teams.has(side.id)) teams.set(side.id, { id: side.id, name: side.name });
    }
  }

  if (teams.size !== TOTAL_TEAMS) {
    throw new Error(`Expected ${TOTAL_TEAMS} teams, found ${teams.size}`);
  }

  return { fixtures, teams: [...teams.values()] };
}

/**
 * League table and per-team ratios from the matches played up to a gameweek.
 * `playedFilter` is an optional third filter on counted-as-played fixtures,
 * for the counterfactual round runs: a played fixture it rejects is
 * simulated as remaining instead of counting.
 */
function buildState(fixtures, teams, throughGameweek, prior, playedFilter) {
  const countsAsPlayed = (fixture) =>
    fixture.played &&
    fixture.gameweek <= throughGameweek &&
    (!playedFilter || playedFilter(fixture));
  const played = fixtures.filter(countsAsPlayed);
  // Every fixture still to be played is simulated. Two groups belong here:
  // rounds after the cut-off (unknown at the time,
  // whether or not they have since been played) and fixtures still to come
  // inside the cut-off round. On a Saturday evening United's match is done
  // while five others in the same gameweek are not; dropping either group
  // would leave the table short of results.
  const remaining = fixtures
    .filter((fixture) => !countsAsPlayed(fixture))
    .sort((a, b) => a.gameweek - b.gameweek);

  const table = new Map(
    teams.map((team) => [
      team.id,
      {
        id: team.id,
        name: team.name,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
        home: { games: 0, goalsFor: 0, goalsAgainst: 0 },
        away: { games: 0, goalsFor: 0, goalsAgainst: 0 },
      },
    ]),
  );

  let homeGoals = 0;
  let awayGoals = 0;

  for (const fixture of played) {
    const home = table.get(fixture.home.id);
    const away = table.get(fixture.away.id);
    const homeScore = fixture.home.score;
    const awayScore = fixture.away.score;

    if (homeScore === null || awayScore === null) continue;

    home.played += 1;
    away.played += 1;
    home.goalsFor += homeScore;
    home.goalsAgainst += awayScore;
    away.goalsFor += awayScore;
    away.goalsAgainst += homeScore;
    home.home.games += 1;
    home.home.goalsFor += homeScore;
    home.home.goalsAgainst += awayScore;
    away.away.games += 1;
    away.away.goalsFor += awayScore;
    away.away.goalsAgainst += homeScore;
    homeGoals += homeScore;
    awayGoals += awayScore;

    if (homeScore > awayScore) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
    } else if (homeScore < awayScore) {
      away.won += 1;
      away.points += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }
  }

  const homeAverage = homeGoals / played.length;
  const awayAverage = awayGoals / played.length;

  /**
   * Ratings are fitted on two seasons of results with exponential time decay:
   * a match is weighted 0.5 ** (matchdays ago / HALF_LIFE). Thirteen games of
   * this campaign therefore dominate, but they are not all the evidence —
   * last season's 38 games still carry weight, more the more recent they are.
   * Without this a club is defined entirely by two months of noisy goals.
   */
  const weightFor = (age) => (HALF_LIFE > 0 ? 0.5 ** (age / HALF_LIFE) : 1);

  const weighted = new Map();
  const blank = () => ({
    home: { games: 0, goalsFor: 0, goalsAgainst: 0 },
    away: { games: 0, goalsFor: 0, goalsAgainst: 0 },
  });

  let weightedHomeGoals = 0;
  let weightedAwayGoals = 0;
  let weightedMatches = 0;

  const accumulate = (homeId, awayId, homeScore, awayScore, weight) => {
    if (!weighted.has(homeId)) weighted.set(homeId, blank());
    if (!weighted.has(awayId)) weighted.set(awayId, blank());
    const home = weighted.get(homeId);
    const away = weighted.get(awayId);

    home.home.games += weight;
    home.home.goalsFor += homeScore * weight;
    home.home.goalsAgainst += awayScore * weight;
    away.away.games += weight;
    away.away.goalsFor += awayScore * weight;
    away.away.goalsAgainst += homeScore * weight;

    weightedHomeGoals += homeScore * weight;
    weightedAwayGoals += awayScore * weight;
    weightedMatches += weight;
  };

  // This season, up to the snapshot.
  for (const fixture of played) {
    const homeScore = fixture.home.score;
    const awayScore = fixture.away.score;
    if (homeScore === null || awayScore === null) continue;
    accumulate(
      fixture.home.id,
      fixture.away.id,
      homeScore,
      awayScore,
      weightFor(throughGameweek - fixture.gameweek),
    );
  }

  // Last season, aged backwards from the snapshot.
  for (const match of prior ?? []) {
    const age =
      throughGameweek + (LAST_SEASON_GAMEWEEKS - match.gameweek);
    accumulate(
      match.homeId,
      match.awayId,
      match.homeScore,
      match.awayScore,
      weightFor(age),
    );
  }

  const weightedHomeAverage = weightedHomeGoals / weightedMatches;
  const weightedAwayAverage = weightedAwayGoals / weightedMatches;

  const ratio = (teamId, key, average) => {
    const row = weighted.get(teamId);
    if (!row || average === 0) return 1;
    const side = key.endsWith("Home") ? row.home : row.away;
    if (side.games === 0) return 1;
    const raw =
      side[key === "attackHome" || key === "attackAway" ? "goalsFor" : "goalsAgainst"] /
      side.games /
      average;
    return 1 + (raw - 1) * settings.flatten;
  };

  const ratings = new Map();
  for (const team of teams) {
    if (args.has("flat")) {
      ratings.set(team.id, { attackHome: 1, attackAway: 1, defenceHome: 1, defenceAway: 1 });
      continue;
    }
    ratings.set(team.id, {
      attackHome: ratio(team.id, "attackHome", weightedHomeAverage),
      attackAway: ratio(team.id, "attackAway", weightedAwayAverage),
      defenceHome: ratio(team.id, "defenceHome", weightedAwayAverage),
      defenceAway: ratio(team.id, "defenceAway", weightedHomeAverage),
    });
  }

  return { played, remaining, table, ratings, homeAverage, awayAverage };
}


const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function expectedGoals(state, fixture) {
  const home = state.ratings.get(fixture.home.id);
  const away = state.ratings.get(fixture.away.id);

  return {
    home: clamp(state.homeAverage * home.attackHome * away.defenceAway, 0.2, 4.5),
    away: clamp(state.awayAverage * away.attackAway * home.defenceHome, 0.2, 4.5),
  };
}

function rankTable(rows) {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdA = a.goalsFor - a.goalsAgainst;
    const gdB = b.goalsFor - b.goalsAgainst;
    if (gdB !== gdA) return gdB - gdA;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.id - b.id;
  });
}

/** The league order at a state's cutoff: only the fields ranking needs. */
function rankedTable(state) {
  return rankTable(
    [...state.table.values()].map((row) => ({
      id: row.id,
      points: row.points,
      goalsFor: row.goalsFor,
      goalsAgainst: row.goalsAgainst,
    })),
  );
}

/**
 * The manager's record in charge, derived from every United match in the
 * season (the same list `winlessRun` reads) at or after the first gameweek
 * in charge. Nothing else is written down, so the next finished match
 * moves matches, points and conceded together.
 */
function managerRecord(matches) {
  const inCharge = matches.filter(
    (match) => match.gameweek >= MANAGER_FIRST_GAMEWEEK,
  );
  const pointsOf = (list) =>
    list.reduce(
      (total, match) =>
        total +
        (match.goalsFor > match.goalsAgainst
          ? 3
          : match.goalsFor === match.goalsAgainst
            ? 1
            : 0),
      0,
    );
  const concededOf = (list) =>
    list.reduce((total, match) => total + match.goalsAgainst, 0);
  const firstThree = inCharge.slice(0, 3);

  return {
    firstGameweek: MANAGER_FIRST_GAMEWEEK,
    matches: inCharge.length,
    points: pointsOf(inCharge),
    conceded: concededOf(inCharge),
    firstThree: {
      points: pointsOf(firstThree),
      conceded: concededOf(firstThree),
    },
  };
}

/**
 * Everything the page renders about United's form at one snapshot, derived
 * from the same state the simulation uses. Keeping it here means a finished
 * match updates the prose and the numbers together.
 */
function formEntry(state, unitedId) {
  const row = state.table.get(unitedId);
  const matches = state.played
    .filter(
      (fixture) =>
        fixture.home.id === unitedId || fixture.away.id === unitedId,
    )
    .filter(
      (fixture) => fixture.home.score !== null && fixture.away.score !== null,
    )
    .sort((a, b) => a.gameweek - b.gameweek)
    .map((fixture) => {
      const atHome = fixture.home.id === unitedId;
      const goalsFor = atHome ? fixture.home.score : fixture.away.score;
      const goalsAgainst = atHome ? fixture.away.score : fixture.home.score;

      return {
        gameweek: fixture.gameweek,
        opponent: atHome ? fixture.away.name : fixture.home.name,
        atHome,
        score: `${goalsFor}-${goalsAgainst}`,
        goalsFor,
        goalsAgainst,
        outcome:
          goalsFor > goalsAgainst ? "W" : goalsFor === goalsAgainst ? "D" : "L",
        kickoff: fixture.kickoff,
      };
    });

  const latestWinIndex = matches.findLastIndex(
    (match) => match.outcome === "W",
  );
  const lastWin = latestWinIndex === -1 ? null : matches[latestWinIndex];
  const conceded = (subset) =>
    subset.reduce((sum, match) => sum + match.goalsAgainst, 0);
  const leagueOrder = rankedTable(state);

  return {
    position: leagueOrder.findIndex((teamRow) => teamRow.id === unitedId) + 1,
    played: row.played,
    points: row.points,
    won: row.won,
    drawn: row.drawn,
    lost: row.lost,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
    lastFive: matches
      .slice(-5)
      .reverse()
      .map((match) => ({
        gameweek: match.gameweek,
        opponent: match.opponent,
        atHome: match.atHome,
        score: match.score,
        goalsFor: match.goalsFor,
        goalsAgainst: match.goalsAgainst,
        outcome: match.outcome,
      })),
    lastWin: lastWin
      ? {
          gameweek: lastWin.gameweek,
          opponent: lastWin.opponent,
          atHome: lastWin.atHome,
          score: lastWin.score,
          kickoff: lastWin.kickoff,
        }
      : null,
    winlessRun:
      latestWinIndex === -1
        ? matches.length
        : matches.length - 1 - latestWinIndex,
    concededLastThree: conceded(matches.slice(-3)),
    concededSeasonFirstThree: conceded(matches.slice(0, 3)),
    manager: managerRecord(matches),
  };
}

/** Poisson probability mass function. */
function poissonPmf(k, lambda) {
  let logP = -lambda + k * Math.log(lambda);
  for (let i = 2; i <= k; i += 1) logP -= Math.log(i);
  return Math.exp(logP);
}

/**
 * Dixon-Coles correction for the four low-score cells. Negative rho raises
 * the chance of 0-0 and 1-1, which independent Poisson understates.
 */
function tau(homeGoals, awayGoals, lambda, mu, rho) {
  if (homeGoals === 0 && awayGoals === 0) return 1 - lambda * mu * rho;
  if (homeGoals === 0 && awayGoals === 1) return 1 + lambda * rho;
  if (homeGoals === 1 && awayGoals === 0) return 1 + mu * rho;
  if (homeGoals === 1 && awayGoals === 1) return 1 - rho;
  return 1;
}

const MAX_GOALS = 8;

/** Cumulative distribution over (home, away) scorelines for one fixture. */
function scorelineCdf(lambda, mu, rho) {
  const cells = [];
  let total = 0;

  for (let home = 0; home <= MAX_GOALS; home += 1) {
    for (let away = 0; away <= MAX_GOALS; away += 1) {
      const weight =
        poissonPmf(home, lambda) *
        poissonPmf(away, mu) *
        tau(home, away, lambda, mu, rho);
      total += weight;
      cells.push({ home, away, cumulative: total });
    }
  }

  // Normalise so sampling is exact even after the low-score correction.
  return cells.map((cell) => ({ ...cell, cumulative: cell.cumulative / total }));
}

function sampleFromCdf(cdf, random) {
  const draw = random();
  let low = 0;
  let high = cdf.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (cdf[mid].cumulative < draw) low = mid + 1;
    else high = mid;
  }
  return cdf[low];
}

function simulate(state, unitedId, runs, seed) {
  const random = makeRandom(seed);
  const baseline = [...state.table.values()].map((row) => ({ ...row }));
  const index = new Map(baseline.map((row, position) => [row.id, position]));
  const marginals = state.remaining.map((fixture) => {
    const goals = expectedGoals(state, fixture);
    return {
      fixture,
      homeIndex: index.get(fixture.home.id),
      awayIndex: index.get(fixture.away.id),
      cdf: scorelineCdf(goals.home, goals.away, RHO),
    };
  });

  const positionSum = new Map(); // teamId -> sum of positions
  const pointsTotal = new Map(); // teamId -> sum of points
  const relegationCounts = new Map(); // teamId -> times relegated
  const unitedPoints = [];
  let unitedTopFlight = 0;

  for (let run = 0; run < runs; run += 1) {
    const rows = baseline.map((row) => ({
      id: row.id,
      points: row.points,
      goalsFor: row.goalsFor,
      goalsAgainst: row.goalsAgainst,
    }));

    for (const { homeIndex, awayIndex, cdf } of marginals) {
      const cell = sampleFromCdf(cdf, random);
      const home = rows[homeIndex];
      const away = rows[awayIndex];

      home.goalsFor += cell.home;
      home.goalsAgainst += cell.away;
      away.goalsFor += cell.away;
      away.goalsAgainst += cell.home;

      if (cell.home > cell.away) home.points += 3;
      else if (cell.home < cell.away) away.points += 3;
      else {
        home.points += 1;
        away.points += 1;
      }
    }

    const ranked = rankTable(rows);
    ranked.forEach((row, position) => {
      const place = position + 1;
      positionSum.set(row.id, (positionSum.get(row.id) ?? 0) + place);
      pointsTotal.set(row.id, (pointsTotal.get(row.id) ?? 0) + row.points);
      if (place > TOTAL_TEAMS - RELEGATION_PLACES) {
        relegationCounts.set(row.id, (relegationCounts.get(row.id) ?? 0) + 1);
      }
    });

    const united = ranked.find((row) => row.id === unitedId);
    unitedPoints.push(united.points);
    if (united.points >= 40) unitedTopFlight += 1;
  }

  const unitedPosition =
    [...positionSum.entries()].find(([id]) => id === unitedId)?.[1] ?? 0;

  return {
    runs,
    relegationCounts,
    pointsTotal,
    unitedPoints,
    unitedTopFlight,
    unitedMeanPosition: unitedPosition / runs,
  };
}

function summarise(result, unitedId) {
  const relegated = result.relegationCounts.get(unitedId) ?? 0;
  const points = result.unitedPoints;
  const mean = points.reduce((sum, value) => sum + value, 0) / points.length;
  const variance =
    points.reduce((sum, value) => sum + (value - mean) ** 2, 0) / points.length;

  return {
    relegationProbability: Number(((relegated / result.runs) * 100).toFixed(1)),
    expectedPoints: Number(mean.toFixed(1)),
    pointsStandardDeviation: Number(Math.sqrt(variance).toFixed(2)),
    probabilityFortyPoints: Number(
      ((result.unitedTopFlight / result.runs) * 100).toFixed(1),
    ),
    meanPosition: Number(result.unitedMeanPosition.toFixed(2)),
  };
}

/**
 * The round decomposition in one-decimal percentage points, in the fixed
 * attribution order own → bottom → rest. `own` and `bottom` are rounded to
 * one decimal and `rest` absorbs the residue, so the components always sum
 * exactly to the displayed delta. `bottom` is null when no other
 * bottom-club fixture was played that round. Mirrors
 * `decomposeRoundProbabilities` in src/lib/round-decomposition.ts (this
 * script cannot import TypeScript).
 */
function decomposeRound(input) {
  if (input.previousGameweek < 1 || !input.unitedFixturePlayed) return null;

  const tenths = (value) => Math.round(value * 10);
  const fromTenths = (value) => (value === 0 ? 0 : value / 10);
  const previousTenths = tenths(input.previousProbability);
  const currentTenths = tenths(input.currentProbability);
  const ownTenths = tenths(input.ownProbability) - previousTenths;
  const deltaTenths = currentTenths - previousTenths;

  const bottomTenths = input.bottomFixturesPlayed
    ? tenths(input.ownAndBottomProbability) - tenths(input.ownProbability)
    : null;
  const restTenths = deltaTenths - ownTenths - (bottomTenths ?? 0);

  return {
    previousGameweek: input.previousGameweek,
    currentGameweek: input.currentGameweek,
    previousProbability: fromTenths(previousTenths),
    currentProbability: fromTenths(currentTenths),
    own: fromTenths(ownTenths),
    bottom: bottomTenths === null ? null : fromTenths(bottomTenths),
    rest: fromTenths(restTenths),
    bottomClubs: input.bottomClubs,
  };
}

/**
 * Out-of-sample check: for each gameweek from 6 onwards, fit the ratings on
 * everything before it and score the outcome of the matches in it. Log-loss
 * punishes confident wrong forecasts, so it picks the decay on evidence
 * rather than taste.
 */
function validate(fixtures, teams, prior) {
  const gameweeks = [...new Set(fixtures.filter((f) => f.played).map((f) => f.gameweek))]
    .filter((gw) => gw >= 6 && gw <= 13)
    .sort((a, b) => a - b);

  let total = 0;
  let count = 0;

  for (const gw of gameweeks) {
    const state = buildState(fixtures, teams, gw - 1, prior);
    for (const fixture of fixtures.filter((f) => f.played && f.gameweek === gw)) {
      const { home, away } = expectedGoals(state, fixture);
      const cdf = scorelineCdf(home, away, RHO);
      let homeWin = 0;
      let draw = 0;
      let awayWin = 0;
      for (const cell of cdf) {
        const weight =
          cell === cdf[0] ? cell.cumulative : cell.cumulative - cdf[cdf.indexOf(cell) - 1].cumulative;
        if (cell.home > cell.away) homeWin += weight;
        else if (cell.home === cell.away) draw += weight;
        else awayWin += weight;
      }
      const actual = fixture.home.score > fixture.away.score ? homeWin
        : fixture.home.score === fixture.away.score ? draw : awayWin;
      total += -Math.log(clamp(actual, 1e-6, 1));
      count += 1;
    }
  }

  return { logLoss: total / count, matches: count };
}

async function main() {
  const payload = await loadFixtures();
  const { fixtures, teams } = normalise(payload);
  const prior = previousMatches(await loadPreviousSeason());
  const united = teams.find((team) => /manchester united/i.test(team.name));
  if (!united) throw new Error("Manchester United not found in fixture list");

  const cutoffs = snapshotCutoffs(fixtures, united.id);

  const snapshots = {};
  const form = {};
  const tables = {};
  let homeAverage = 0;
  let currentState = null;

  for (const key of SNAPSHOT_KEYS) {
    const throughGameweek = cutoffs[key];
    const state = buildState(fixtures, teams, throughGameweek, prior);
    const result = simulate(state, united.id, RUNS, SEED);
    const summary = summarise(result, united.id);
    homeAverage = state.homeAverage;
    if (key === "current") currentState = state;
    form[key] = formEntry(state, united.id);

    // Rank full rows: the published table needs names and records, not just
    // the order `rankedTable` returns.
    const leagueOrder = rankTable([...state.table.values()]);
    tables[key] = leagueOrder.map((row, index) => ({
      position: index + 1,
      club: row.name,
      played: row.played,
      won: row.won,
      drawn: row.drawn,
      lost: row.lost,
      goalsFor: row.goalsFor,
      goalsAgainst: row.goalsAgainst,
      goalDifference: row.goalsFor - row.goalsAgainst,
      points: row.points,
    }));

    snapshots[key] = {
      throughGameweek,
      matchesPlayed: state.played.length,
      remainingFixtures: state.remaining.length,
      positionAtCutoff: leagueOrder.findIndex((row) => row.id === united.id) + 1,
      pointsAtCutoff: state.table.get(united.id)?.points ?? 0,
      ...summary,
    };
  }

  if (args.has("validate")) {
    const report = validate(fixtures, teams, prior);
    console.error(
      `half-life ${HALF_LIFE}: log-loss ${report.logLoss.toFixed(4)} over ${report.matches} matches`,
    );
    return;
  }

  const squadSize = await loadSquad(
    latestCompletedFixture(fixtures, united.id),
    united.id,
  );

  if (args.has("debug")) {
    const state = buildState(fixtures, teams, cutoffs.current, prior);
    const result = simulate(state, united.id, RUNS, SEED);
    const rows = [...result.relegationCounts.entries()]
      .map(([id, count]) => ({
        name: teams.find((team) => team.id === id)?.name ?? String(id),
        pct: (count / RUNS) * 100,
      }))
      .sort((left, right) => right.pct - left.pct);
    for (const row of rows.slice(0, 8)) {
      console.error(`  ${row.name.padEnd(26)} ${row.pct.toFixed(1)}%`);
    }
  }

  // Two bookends, so the headline number can be read as a position on a scale
  // rather than a fact: the same simulation with no team quality at all, and
  // with this season's results taken at face value.
  const variant = (flatten, priorList) => {
    settings.flatten = flatten;
    const state = buildState(fixtures, teams, cutoffs.current, priorList);
    const result = simulate(state, united.id, RUNS, SEED);
    settings.flatten = FLATTEN;
    return summarise(result, united.id).relegationProbability;
  };
  const variants = {
    equalTeams: variant(0, prior),
    formOnly: variant(1, []),
    ratingsAtFaceValue: variant(1, prior),
  };

  const delta =
    snapshots.current.relegationProbability -
    snapshots.previous.relegationProbability;

  // What moved the number this round, in a fixed attribution order: United's
  // own result first, then the other bottom-six clubs' fixtures (positions
  // 15–20 of the current table, United excluded), then the rest of the
  // league. The full-round run is the current snapshot above; the two
  // counterfactual runs reuse the same seed and run count, so the steps are
  // paired measurements of one move, not three independent ones. No round
  // block at season opening or when United's fixture that round was not
  // played — there is nothing honest to attribute.
  let round = null;
  if (cutoffs.previous >= 1) {
    const rankedCurrent = rankedTable(currentState);
    const bottomRows = rankedCurrent
      .slice(14, 20)
      .filter((row) => row.id !== united.id);
    const bottomIds = new Set(bottomRows.map((row) => row.id));
    const bottomClubs = bottomRows.map((row) => ({
      club: currentState.table.get(row.id).name,
      position: rankedCurrent.findIndex((entry) => entry.id === row.id) + 1,
      points: currentState.table.get(row.id).points,
    }));
    const involvesUnited = (fixture) =>
      fixture.home.id === united.id || fixture.away.id === united.id;
    const involvesBottomClub = (fixture) =>
      bottomIds.has(fixture.home.id) || bottomIds.has(fixture.away.id);
    const playedThisRound = (fixture) =>
      fixture.played && fixture.gameweek === cutoffs.current;
    const unitedFixturePlayed = fixtures.some(
      (fixture) => playedThisRound(fixture) && involvesUnited(fixture),
    );
    const bottomFixturesPlayed = fixtures.some(
      (fixture) =>
        playedThisRound(fixture) &&
        !involvesUnited(fixture) &&
        involvesBottomClub(fixture),
    );

    if (unitedFixturePlayed) {
      const counterfactualProbability = (includeBottom) => {
        const state = buildState(
          fixtures,
          teams,
          cutoffs.current,
          prior,
          (fixture) =>
            fixture.gameweek <= cutoffs.previous ||
            (fixture.gameweek === cutoffs.current &&
              (involvesUnited(fixture) ||
                (includeBottom && involvesBottomClub(fixture)))),
        );
        return summarise(simulate(state, united.id, RUNS, SEED), united.id)
          .relegationProbability;
      };
      const ownProbability = counterfactualProbability(false);
      // With no other bottom fixture played the bottom step's state is the
      // own step's state, so the paired run would only repeat it.
      const ownAndBottomProbability = bottomFixturesPlayed
        ? counterfactualProbability(true)
        : ownProbability;
      round = decomposeRound({
        previousGameweek: cutoffs.previous,
        currentGameweek: cutoffs.current,
        previousProbability: snapshots.previous.relegationProbability,
        ownProbability,
        ownAndBottomProbability,
        currentProbability: snapshots.current.relegationProbability,
        bottomClubs,
        unitedFixturePlayed,
        bottomFixturesPlayed,
      });
    }
  }

  // Live facts the page renders: everything here is read from the feed, so a
  // finished match changes the header, the scoreline and the position without
  // anyone touching a component.
  const ranked = rankedTable(currentState);
  const unitedRow = currentState.table.get(united.id);
  const position = ranked.findIndex((row) => row.id === united.id) + 1;
  const safetyPosition = TOTAL_TEAMS - RELEGATION_PLACES;
  const safetyRow = currentState.table.get(ranked[safetyPosition - 1].id);
  const lastMatch = currentState.played
    .filter((fixture) => fixture.home.id === united.id || fixture.away.id === united.id)
    .sort((a, b) => a.gameweek - b.gameweek)
    .at(-1);
  const nextMatch = currentState.remaining.find(
    (fixture) => fixture.home.id === united.id || fixture.away.id === united.id,
  );

  const describe = (fixture) => {
    if (!fixture) return null;
    const atHome = fixture.home.id === united.id;
    const opponent = atHome ? fixture.away.name : fixture.home.name;
    const goalsFor = atHome ? fixture.home.score : fixture.away.score;
    const goalsAgainst = atHome ? fixture.away.score : fixture.home.score;
    const settled = goalsFor != null && goalsAgainst != null;

    return {
      gameweek: fixture.gameweek,
      opponent,
      atHome,
      score: settled ? `${goalsFor}-${goalsAgainst}` : null,
      goalsFor: settled ? goalsFor : null,
      goalsAgainst: settled ? goalsAgainst : null,
      kickoff: fixture.kickoff,
    };
  };

  const gap = Math.max(0, safetyRow.points - unitedRow.points);

  const status = {
    updatedAt: new Date().toISOString(),
    gameweek: cutoffs.current,
    previousGameweek: cutoffs.previous,
    played: unitedRow.played,
    won: unitedRow.won,
    drawn: unitedRow.drawn,
    lost: unitedRow.lost,
    points: unitedRow.points,
    goalsFor: unitedRow.goalsFor,
    goalsAgainst: unitedRow.goalsAgainst,
    goalDifference: unitedRow.goalsFor - unitedRow.goalsAgainst,
    position,
    pointsFromSafety: gap,
    safety: {
      position: safetyPosition,
      team: safetyRow.name,
      points: safetyRow.points,
      gap,
    },
    form,
    manager: form.current.manager,
    table: {
      previous: tables.previous,
      current: tables.current,
    },
    lastMatch: describe(lastMatch),
    nextMatch: nextMatch ? describe(nextMatch) : null,
  };

  const output = {
    model: {
      name: "The Screams Model",
      method: `Independent Poisson goal model with a Dixon-Coles correction. Attack and defence ratios per club are fitted on this season plus last season, weighted 0.5 per 20 matchdays of age, and calibrated against the league average (log-loss on the played fixtures, so the model keeps only 30% of the raw edge — ${cutoffs.current} games carry very little signal). ${RUNS.toLocaleString("en-GB")} seasons from a fixed seed, so the number is reproducible.`,
      runs: RUNS,
      seed: SEED,
      generatedAt: new Date().toISOString(),
      source: `footballapi.pulselive.com/football/fixtures?comps=${PREMIER_LEAGUE_COMPETITION}&compSeasons=${COMP_SEASON}`,
      homeAverageGoals: Number(homeAverage.toFixed(2)),
      horizon: {
        halfLifeMatchdays: HALF_LIFE,
        flatten: FLATTEN,
        priorSeason: PREV_SEASON,
        priorMatches: prior?.length ?? 0,
      },
    },
    variants,
    references: {
      asOf: "2026-12-04",
      note: "Published after matchday 13 and before Manchester United v Coventry. Neither source has published a post-match figure.",
      source: "Sky Sports, 4 December 2026",
      url: "https://www.skysports.com/football/news/13619517/will-man-utd-be-relegated-opta-and-sky-sports-supercomputers-rate-probability-of-going-down-before-coventry-clash",
      models: [
        { name: "Opta supercomputer", relegationProbability: 39.4 },
        { name: "Sky Sports supercomputer", relegationProbability: 48 },
      ],
    },
    snapshots,
    delta: Number(delta.toFixed(1)),
    ...(round ? { round } : {}),
  };

  mkdirSync(dirname(OUTPUT), { recursive: true });

  // Only rewrite when a number actually moved, so the scheduled refresh does
  // not create a commit (and a deploy) every twenty minutes.
  const sameAsBefore = (path, next, ignoreKeys = []) => {
    const previous = readJson(path);
    if (!previous) return false;
    const strip = (value, paths) => {
      const clone = JSON.parse(JSON.stringify(value));
      for (const path of paths) {
        const parts = path.split(".");
        let node = clone;
        for (const part of parts.slice(0, -1)) node = node?.[part];
        if (node) delete node[parts.at(-1)];
      }
      return JSON.stringify(clone);
    };
    return strip(previous, ignoreKeys) === strip(next, ignoreKeys);
  };

  if (sameAsBefore(OUTPUT, output, ["model.generatedAt"])) {
    output.model.generatedAt = JSON.parse(readFileSync(OUTPUT, "utf8")).model.generatedAt;
  }
  writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);

  if (sameAsBefore(STATUS_OUTPUT, status, ["updatedAt"])) {
    status.updatedAt = JSON.parse(readFileSync(STATUS_OUTPUT, "utf8")).updatedAt;
  }
  mkdirSync(dirname(STATUS_OUTPUT), { recursive: true });
  writeFileSync(STATUS_OUTPUT, `${JSON.stringify(status, null, 2)}\n`);

  console.log(`Screams Model — ${RUNS.toLocaleString("en-GB")} seasons, seed ${SEED}`);
  for (const [key, snapshot] of Object.entries(snapshots)) {
    console.log(
      `  ${key.padEnd(14)} P(relegated)=${snapshot.relegationProbability}%  ` +
        `E[pts]=${snapshot.expectedPoints}  mean pos=${snapshot.meanPosition}  ` +
        `(${snapshot.matchesPlayed} played, ${snapshot.remainingFixtures} remaining)`,
    );
  }
  console.log(`  delta ${delta.toFixed(1)} points of probability`);
  if (round) {
    console.log(
      `  round own=${round.own} bottom=${round.bottom} rest=${round.rest} pp`,
    );
  }
  console.log(`  squad ${squadSize} players`);

  if (args.has("table")) {
    const state = buildState(fixtures, teams, 14, prior);
    const result = simulate(state, united.id, RUNS, SEED);
    const rows = teams
      .map((team) => ({
        name: team.name,
        points: (result.pointsTotal.get(team.id) ?? 0) / RUNS,
        position: result.pointsTotal.get(team.id),
      }))
      .sort((a, b) => b.points - a.points);
    console.log("\n  projected mean final points (post-Coventry state):");
    for (const [index, row] of rows.entries()) {
      console.log(
        `   ${String(index + 1).padStart(2)}. ${row.name.padEnd(22)} ${row.points.toFixed(1)}`,
      );
    }
    console.log("\n  ratings:");
    for (const team of teams) {
      const rating = state.ratings.get(team.id);
      console.log(
        `   ${team.name.padEnd(22)} attH=${rating.attackHome.toFixed(2)} attA=${rating.attackAway.toFixed(2)} defH=${rating.defenceHome.toFixed(2)} defA=${rating.defenceAway.toFixed(2)}`,
      );
    }
  }

  console.log(`written ${OUTPUT}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
