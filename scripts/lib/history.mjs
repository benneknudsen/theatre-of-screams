/**
 * Company-you-keep history (#37): what a points total after one stage of a
 * season has meant in the completed seasons before the current one.
 *
 * The points cohort uses each club’s first N completed matches. The
 * separate round comparison uses nominal fixtures through gameweek G.
 * Both use the official final table, including points deductions.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import {
  assertLeagueSeason,
  CLUBS_PER_SEASON,
  MATCHES_PER_SEASON,
  PREMIER_LEAGUE_COMPETITION,
  ROUNDS_PER_SEASON,
} from "./competition.mjs";

/**
 * How many completed seasons the history window spans. The one place the
 * number lives: the window itself is derived from the compseasons list
 * (see `historyWindowSeasons`), so it rolls forward every season without
 * an edit here.
 */
export const HISTORY_WINDOW_SEASON_COUNT = 7;

export const HISTORY_PAGE_SIZE = 100;
export const COMPSEASONS_PAGE_SIZE = 100;

/** Premier League relegation places — the structural rule of the season. */
export const RELEGATION_PLACES = 3;

const FEED_HEADERS = {
  Origin: "https://www.premierleague.com",
  Referer: "https://www.premierleague.com/",
  "User-Agent":
    "theatre-of-screams/1.0 (+https://theatreofscreams.live)",
};

/** The season label after `label` ("2025/26" -> "2026/27"), or throw. */
export function seasonLabelAfter(label) {
  const match = /^(\d{4})\/(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error(`Not a season label: ${label}`);
  const year = Number(match[1]) + 1;
  const short = String((year + 1) % 100).padStart(2, "0");
  return `${year}/${short}`;
}

/**
 * Normalise a feed season label to the short form the window uses:
 * "2025/26" stays, "2026/2027" and the feed's long form for the current
 * season ("English Premier League Season 2026/2027") become "2026/27".
 * Anything else throws instead of being guessed at.
 */
export function shortSeasonLabel(label) {
  if (/^\d{4}\/\d{2}$/.test(label ?? "")) return label;
  const long = /(\d{4})\/(\d{4})/.exec(label ?? "");
  if (long) return `${long[1]}/${long[2].slice(2)}`;
  throw new Error(`Not a season label: ${label}`);
}

/**
 * Validate a `competitions/<id>/compseasons` payload and normalise each
 * entry to `{ id, label, season }` with the short season label attached.
 * A payload without entries, with a non-integer or duplicated id, or
 * with a label that is not a season fails loudly.
 */
export function parseCompSeasons(payload, label = "compseasons") {
  const content = payload?.content;
  if (!Array.isArray(content) || content.length === 0) {
    throw new Error(`${label}: payload has no content array`);
  }
  const seen = new Set();
  return content.map((entry) => {
    const id = entry?.id;
    if (!Number.isInteger(id)) {
      throw new Error(`${label}: entry has no integer id`);
    }
    if (seen.has(id)) {
      throw new Error(`${label}: duplicate compSeason id ${id}`);
    }
    seen.add(id);
    let season;
    try {
      season = shortSeasonLabel(entry?.label);
    } catch {
      throw new Error(`${label}: entry ${id} has no season label`);
    }
    return { id, label: entry.label, season };
  });
}

/**
 * The history window: the last `windowSize` completed seasons before the
 * current compSeason, oldest first, as `{ season, compSeasonId }` rows.
 * `compSeasons` is a compseasons entry list (`{ id, label }` feed shape,
 * or the parsed output of `parseCompSeasons`); compSeason ids grow with
 * the seasons, so "completed" is every entry before the current one.
 * The current season itself, and anything after it, never enters the
 * window — and when a new season starts, the whole window slides one
 * year forward with no code change.
 */
export function historyWindowSeasons(
  compSeasons,
  currentCompSeasonId,
  windowSize = HISTORY_WINDOW_SEASON_COUNT,
) {
  if (!Array.isArray(compSeasons) || compSeasons.length === 0) {
    throw new Error("history window needs a compseasons list");
  }
  if (!Number.isInteger(currentCompSeasonId)) {
    throw new Error(`current compSeason id ${currentCompSeasonId} is not an integer`);
  }
  if (!Number.isInteger(windowSize) || windowSize < 1) {
    throw new Error(`history window size ${windowSize} is not a positive integer`);
  }

  const entries = parseCompSeasons({ content: compSeasons });
  const current = entries.find((entry) => entry.id === currentCompSeasonId);
  if (!current) {
    throw new Error(
      `current compSeason ${currentCompSeasonId} is not in the compseasons list`,
    );
  }

  const completed = entries
    .filter((entry) => entry.id < currentCompSeasonId)
    .sort((a, b) => a.id - b.id)
    .map((entry) => ({ season: entry.season, compSeasonId: entry.id }));

  if (completed.length < windowSize) {
    throw new Error(
      `only ${completed.length} completed seasons before ${current.season}, expected ${windowSize}`,
    );
  }
  return completed.slice(-windowSize);
}

function completedFixtures(payload) {
  return (payload?.content ?? []).filter(
    (fixture) =>
      fixture?.status === "C" &&
      fixture?.teams?.[0]?.score != null &&
      fixture?.teams?.[1]?.score != null,
  );
}

/**
 * A history season must be a whole, finished league season. The shared
 * shape guard proves 20 clubs over the full fixture list; this adds the
 * finished-match count, so a season short of completed fixtures fails
 * loudly here instead of producing a zero row downstream (#37, AC4).
 */
export function assertCompletedSeason(payload, label = "season") {
  assertLeagueSeason(payload, label);
  const completed = completedFixtures(payload).length;
  if (completed !== MATCHES_PER_SEASON) {
    throw new Error(
      `${label}: expected ${MATCHES_PER_SEASON} completed fixtures, found ${completed}`,
    );
  }
  return payload;
}

function blankRow(id, club) {
  return {
    id,
    club,
    stagePoints: 0,
    stageGoalsFor: 0,
    stageGoalsAgainst: 0,
    played: 0,
    chronological: 0,
  };
}

/** Points, then goal difference, then goals for; club id settles any tie. */
function rankBy(rows, pointsKey, goalsForKey, goalsAgainstKey) {
  return [...rows].sort((a, b) => {
    if (b[pointsKey] !== a[pointsKey]) return b[pointsKey] - a[pointsKey];
    const gdA = a[goalsForKey] - a[goalsAgainstKey];
    const gdB = b[goalsForKey] - b[goalsAgainstKey];
    if (gdB !== gdA) return gdB - gdA;
    if (b[goalsForKey] !== a[goalsForKey]) {
      return b[goalsForKey] - a[goalsForKey];
    }
    return a.id - b.id;
  });
}

/**
 * One completed season as the page needs it: each club's points after N games,
 * its points and rank by scheduled round, its official final
 * position over the whole season, and whether that position went down.
 */
export function buildSeasonTable(
  payload,
  { season, stageGameweek, matchesPlayed = stageGameweek, relegationPlaces = RELEGATION_PLACES },
) {
  if (!Number.isInteger(stageGameweek) || stageGameweek < 1 || stageGameweek > ROUNDS_PER_SEASON) {
    throw new Error(`${season}: stage gameweek ${stageGameweek} is outside the season`);
  }
  assertCompletedSeason(payload, `${season} fixtures`);

  const rows = new Map();
  const fixtures = completedFixtures(payload);
  if (!Number.isInteger(matchesPlayed) || matchesPlayed < 0 || matchesPlayed > ROUNDS_PER_SEASON ||
      fixtures.some(f => !Number.isFinite(f.kickoff?.millis))) {
    throw new Error(season + ": invalid match count or kickoff");
  }
  fixtures.sort((a,b) => a.kickoff.millis - b.kickoff.millis || a.id - b.id);
  for (const fixture of fixtures) {
    const [homeSide, awaySide] = fixture.teams;
    for (const side of [homeSide, awaySide]) {
      if (!rows.has(side.team.id)) {
        rows.set(side.team.id, blankRow(side.team.id, side.team.name));
      }
    }
    const home = rows.get(homeSide.team.id);
    const away = rows.get(awaySide.team.id);
    const homeScore = homeSide.score;
    const awayScore = awaySide.score;
    const homePoints = homeScore > awayScore ? 3 : homeScore === awayScore ? 1 : 0;
    const awayPoints = awayScore > homeScore ? 3 : awayScore === homeScore ? 1 : 0;

    if (++home.played <= matchesPlayed) home.chronological += homePoints;
    if (++away.played <= matchesPlayed) away.chronological += awayPoints;

    if (fixture.gameweek.gameweek <= stageGameweek) {
      home.stagePoints += homePoints;
      away.stagePoints += awayPoints;
      home.stageGoalsFor += homeScore;
      home.stageGoalsAgainst += awayScore;
      away.stageGoalsFor += awayScore;
      away.stageGoalsAgainst += homeScore;
    }
  }

  if (rows.size !== CLUBS_PER_SEASON) {
    throw new Error(`${season}: expected ${CLUBS_PER_SEASON} clubs, found ${rows.size}`);
  }

  const stageOrder = rankBy([...rows.values()], "stagePoints", "stageGoalsFor", "stageGoalsAgainst");
  const stagePosition = new Map(stageOrder.map((row, index) => [row.id, index + 1]));
  const order = payload.finalOrder;
  if (order?.length !== rows.size || new Set(order).size !== rows.size ||
      order.some(id => !rows.has(id))) throw new Error(season + ": invalid official standings");

  return order.map((id, index) => {
    const row = rows.get(id);
    const finalPosition = index + 1;
    return {
      club: row.club,
      pointsAtStage: row.chronological,
      roundPoints: row.stagePoints,
      finalPosition,
      relegated: finalPosition > CLUBS_PER_SEASON - relegationPlaces,
      stagePosition: stagePosition.get(row.id),
    };
  });
}

/**
 * The full history document. `seasons` carries one raw feed payload per
 * window season; the aggregate line is United's own points total at the
 * stage, counted over every club in the window at or below it.
 */
export function buildHistory({
  stageGameweek,
  matchesPlayed = stageGameweek,
  currentSeason,
  current,
  seasons,
  relegationPlaces = RELEGATION_PLACES,
}) {
  if (!current?.club || !Number.isInteger(current?.pointsAtStage) || !Number.isInteger(current?.position)) {
    throw new Error("buildHistory needs the current club, its points at the stage, and its position");
  }

  const ordered = [...seasons].sort((a, b) => a.compSeasonId - b.compSeasonId);
  const seasonTables = ordered.map(({ season, compSeasonId, payload }) => ({
    season,
    compSeasonId,
    table: buildSeasonTable(payload, {
      season,
      stageGameweek,
      matchesPlayed,
      relegationPlaces,
    }),
  }));

  const atOrBelow = [];
  let relegatedCount = 0;
  for (const { season, table } of seasonTables) {
    for (const row of table) {
      if (row.pointsAtStage > current.pointsAtStage) continue;
      atOrBelow.push({
        season,
        club: row.club,
        pointsAtStage: row.pointsAtStage,
        finalPosition: row.finalPosition,
      });
      if (row.relegated) relegatedCount += 1;
    }
  }

  return {
    stageGameweek,
    matchesPlayed,
    currentSeason,
    window: seasonTables.map(({ season }) => season),
    seasons: seasonTables,
    lines: [
      {
        pointsLine: current.pointsAtStage,
        clubsAtOrBelow: atOrBelow.length,
        relegated: relegatedCount,
        survived: atOrBelow.length - relegatedCount,
        clubs: atOrBelow,
      },
    ],
    current: {
      club: current.club,
      pointsAtStage: current.pointsAtStage,
      position: current.position,
    },
  };
}

export function historyCachePath(cacheDir, compSeasonId) {
  return resolve(cacheDir, `history-${compSeasonId}.json`);
}

export function compSeasonsCachePath(cacheDir, competitionId) {
  return resolve(cacheDir, `compseasons-${competitionId}.json`);
}

/**
 * Walk every page of a feed endpoint and merge them into one payload.
 * `fetchPage(page)` fetches a single page; a first page without a page
 * count or content, or any later page without content, fails loudly
 * under `label`.
 */
async function fetchPagedPayload(label, fetchPage, pageSize) {
  const first = await fetchPage(0);
  const numPages = first?.pageInfo?.numPages;
  if (!Number.isInteger(numPages) || numPages < 1 || !Array.isArray(first?.content)) {
    throw new Error(`${label}: first page has no page count or content`);
  }

  const content = [...first.content];
  for (let page = 1; page < numPages; page += 1) {
    const next = await fetchPage(page);
    if (!Array.isArray(next?.content)) {
      throw new Error(`${label}: page ${page} has no content`);
    }
    content.push(...next.content);
  }

  return {
    pageInfo: {
      page: 0,
      numPages,
      pageSize,
      numEntries: content.length,
    },
    content,
  };
}

/**
 * The competition's compseasons list, cached under
 * `.cache/compseasons-<competitionId>.json` like the season fixtures. A
 * cache hit is validated like a fresh fetch. A miss walks the feed's
 * pages and caches the merged list, so the offline generator never has
 * to refetch the window's own outline.
 */
export async function loadCompSeasons({
  cacheDir,
  competitionId = PREMIER_LEAGUE_COMPETITION,
  fetchImpl = fetch,
}) {
  const cachePath = compSeasonsCachePath(cacheDir, competitionId);
  const label = `competition ${competitionId} compseasons`;

  if (existsSync(cachePath)) {
    return parseCompSeasons(JSON.parse(readFileSync(cachePath, "utf8")), label);
  }

  const fetchPage = async (page) => {
    const url =
      "https://footballapi.pulselive.com/football/competitions/" +
      `${competitionId}/compseasons?page=${page}&pageSize=${COMPSEASONS_PAGE_SIZE}`;
    const response = await fetchImpl(url, { headers: FEED_HEADERS });
    if (!response.ok) {
      throw new Error(`${label} request failed: ${response.status} (page ${page})`);
    }
    return response.json();
  };

  const payload = await fetchPagedPayload(label, fetchPage, COMPSEASONS_PAGE_SIZE);
  const entries = parseCompSeasons(payload, label);

  mkdirSync(dirname(cachePath), { recursive: true });
  writeFileSync(cachePath, `${JSON.stringify(payload, null, 2)}\n`);
  return entries;
}

/**
 * One season's fixtures, cached under `.cache/history-<id>.json`. A cache
 * hit is validated like a fresh fetch — a short or unfinished payload
 * fails loudly instead of being trusted. A miss walks the feed's pages
 * (`pageSize=100`, ascending) and caches the merged season.
 */
export async function loadHistorySeason({
  cacheDir,
  season,
  compSeasonId,
  fetchImpl = fetch,
}) {
  const cachePath = historyCachePath(cacheDir, compSeasonId);
  const label = `${season} fixtures`;

  if (existsSync(cachePath)) {
    return assertCompletedSeason(JSON.parse(readFileSync(cachePath, "utf8")), label);
  }

  const fetchPage = async (page) => {
    const url =
      "https://footballapi.pulselive.com/football/fixtures" +
      `?comps=${PREMIER_LEAGUE_COMPETITION}&compSeasons=${compSeasonId}` +
      `&page=${page}&pageSize=${HISTORY_PAGE_SIZE}&sort=asc`;
    const response = await fetchImpl(url, { headers: FEED_HEADERS });
    if (!response.ok) {
      throw new Error(`${label} request failed: ${response.status} (page ${page})`);
    }
    return response.json();
  };

  const payload = await fetchPagedPayload(label, fetchPage, HISTORY_PAGE_SIZE);
  assertCompletedSeason(payload, label);

  mkdirSync(dirname(cachePath), { recursive: true });
  writeFileSync(cachePath, `${JSON.stringify(payload, null, 2)}\n`);
  return payload;
}
