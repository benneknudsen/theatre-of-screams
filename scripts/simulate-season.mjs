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

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = resolve(ROOT, "src/data/simulation.json");
const CACHE = resolve(ROOT, ".cache/fixtures-2026-27.json");

const COMPETITION = 1;
const COMP_SEASON = 841;
const TOTAL_GAMEWEEKS = 38;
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
const SHRINKAGE = Number(args.get("shrinkage") ?? 6);
// Dixon-Coles low-score correction (overridable: --rho=-0.13)
const RHO = Number(args.get("rho") ?? -0.13);

/** Snapshots the page can toggle between. */
const SNAPSHOTS = [
  { key: "pre_match", throughGameweek: 13 },
  { key: "post_coventry", throughGameweek: 14 },
];

async function loadFixtures() {
  if (args.has("fixtures")) {
    return JSON.parse(readFileSync(resolve(ROOT, args.get("fixtures")), "utf8"));
  }

  if (args.has("offline") && existsSync(CACHE)) {
    return JSON.parse(readFileSync(CACHE, "utf8"));
  }

  const url =
    "https://footballapi.pulselive.com/football/fixtures" +
    `?comps=${COMPETITION}&compSeasons=${COMP_SEASON}&pageSize=500&page=0`;

  const response = await fetch(url, {
    headers: {
      Origin: "https://www.premierleague.com",
      Referer: "https://www.premierleague.com/",
    },
  });

  if (!response.ok) {
    throw new Error(`Premier League fixtures request failed: ${response.status}`);
  }

  const payload = await response.json();
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(payload, null, 1));
  return payload;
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
function poisson(lambda, random) {
  const limit = Math.exp(-lambda);
  let product = random();
  let goals = 0;
  while (product > limit) {
    goals += 1;
    product *= random();
  }
  return goals;
}

const gameweekOf = (fixture) => fixture.gameweek?.gameweek ?? 0;
const isPlayed = (fixture) => fixture.status === "C";

function normalise(payload) {
  const fixtures = payload.content.map((fixture) => ({
    id: fixture.id,
    gameweek: gameweekOf(fixture),
    played: isPlayed(fixture),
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

/** League table and per-team ratios from the matches played up to a gameweek. */
function buildState(fixtures, teams, throughGameweek) {
  const played = fixtures.filter((f) => f.played && f.gameweek <= throughGameweek);
  // Everything from the next gameweek onwards is simulated, including rounds
  // that have since been played — a snapshot must not "know" the future.
  const remaining = fixtures
    .filter((f) => f.gameweek > throughGameweek)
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

  /** Ratio against the league average, pulled towards 1 by SHRINKAGE games. */
  const ratio = (goals, games, average) => {
    if (games === 0 || average === 0) return 1;
    const raw = goals / games / average;
    const weight = games / (games + SHRINKAGE);
    return 1 + (raw - 1) * weight;
  };

  const ratings = new Map();
  for (const row of table.values()) {
    ratings.set(row.id, {
      attackHome: ratio(row.home.goalsFor, row.home.games, homeAverage),
      attackAway: ratio(row.away.goalsFor, row.away.games, awayAverage),
      defenceHome: ratio(row.home.goalsAgainst, row.home.games, awayAverage),
      defenceAway: ratio(row.away.goalsAgainst, row.away.games, homeAverage),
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

async function main() {
  const payload = await loadFixtures();
  const { fixtures, teams } = normalise(payload);
  const united = teams.find((team) => /manchester united/i.test(team.name));
  if (!united) throw new Error("Manchester United not found in fixture list");

  const snapshots = {};
  let homeAverage = 0;

  for (const snapshot of SNAPSHOTS) {
    const state = buildState(fixtures, teams, snapshot.throughGameweek);
    const result = simulate(state, united.id, RUNS, SEED);
    const summary = summarise(result, united.id);
    homeAverage = state.homeAverage;

    snapshots[snapshot.key] = {
      throughGameweek: snapshot.throughGameweek,
      matchesPlayed: state.played.length,
      remainingFixtures: state.remaining.length,
      pointsAtCutoff: state.table.get(united.id)?.points ?? 0,
      ...summary,
    };
  }

  const delta =
    snapshots.post_coventry.relegationProbability -
    snapshots.pre_match.relegationProbability;

  const output = {
    model: {
      name: "The Screams Model",
      method:
        "Independent Poisson goal model. Attack and defence ratios per club are derived from every match played up to the snapshot gameweek, shrunk towards the league mean over six games, and applied to the remaining fixtures. 10,000 seasons are played from a fixed seed, so the number is reproducible.",
      runs: RUNS,
      seed: SEED,
      generatedAt: new Date().toISOString(),
      source: `footballapi.pulselive.com/football/fixtures?comps=${COMPETITION}&compSeasons=${COMP_SEASON}`,
      homeAverageGoals: Number(homeAverage.toFixed(2)),
    },
    snapshots,
    delta: Number(delta.toFixed(1)),
  };

  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);

  console.log(`Screams Model — ${RUNS.toLocaleString("en-GB")} seasons, seed ${SEED}`);
  for (const [key, snapshot] of Object.entries(snapshots)) {
    console.log(
      `  ${key.padEnd(14)} P(relegated)=${snapshot.relegationProbability}%  ` +
        `E[pts]=${snapshot.expectedPoints}  mean pos=${snapshot.meanPosition}  ` +
        `(${snapshot.matchesPlayed} played, ${snapshot.remainingFixtures} remaining)`,
    );
  }
  console.log(`  delta ${delta.toFixed(1)} points of probability`);

  if (args.has("table")) {
    const state = buildState(fixtures, teams, 14);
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
