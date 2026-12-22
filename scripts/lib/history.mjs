/**
 * Company-you-keep history (#37, expanded in #68): what a points total after
 * one stage of a season has meant in every completed 20-club Premier League
 * season from 1995/96 onwards.
 *
 * Source: the Premier League fixtures and standings endpoints on
 * footballapi.pulselive.com (the same feed the daily refresh already uses).
 * Completed seasons are archived in scripts/lib/history-archive.json so a
 * refresh only fetches a new/rolled season; the archive is rebuilt by
 * scripts/archive-history.mjs. Cross-check source (CC0 1.0, not committed):
 * openfootball/england — all 31 seasons match 380 matches and the same 20
 * clubs; raw-result order matches 29/31, the two differences are the
 * documented points deductions (1996/97 Middlesbrough −3; 2023/24 Everton −8
 * and Nottingham Forest −4; 2009/10 Portsmouth −9 did not change order).
 *
 * Definitions:
 * - Points deductions are represented by the official final table order
 *   (`payload.finalOrder`, from the standings endpoint); finalPosition and
 *   `relegated` (positions 18–20) always follow that order, never raw points.
 * - A club's points at the stage are its points in its first N completed
 *   matches, chronological by kickoff (ties in kickoff by fixture id), so
 *   postponed/rearranged matches count when played, not by nominal gameweek.
 * - The "same round" table ranks those first-N points with tie-break goal
 *   difference, goals for, then club name.
 * - Any replay/void or non-completed fixture is ignored by the completed-
 *   fixture filter; a season is included only with 380 completed matches,
 *   20 unique clubs and a complete 20-club official table (38 played each),
 *   which gives three relegation places. Incomplete or missing seasons are
 *   omitted and reported in `coverage`.
 * - Halfway analysis is always after 19 matches, derived from official
 *   tables of consecutive completed seasons; a missing predecessor season
 *   makes promoted status unknown and excludes those clubs.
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
 * The history window starts with the first completed 20-club Premier League
 * season (1995/96). Everything from there up to the season before the
 * current one is included; incomplete or missing seasons are omitted and
 * reported in `coverage`, never turned into half rows.
 *
 * `HISTORY_WINDOW_SEASON_COUNT` remains the expected count at the time of
 * the #68 expansion (1995/96–2025/26, 31 seasons) for documentation and
 * tests. The window itself is derived from the compseasons list so it rolls
 * forward without a code edit.
 */
export const HISTORY_FIRST_SEASON = "1995/96";
export const HISTORY_WINDOW_SEASON_COUNT = 31;
/** Halfway analysis is always fixed at 19 matches, never the current round. */
export const HALFWAY_MATCHES = 19;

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

/**
 * The previous season's label ("2025/26" -> "2024/25"), or null when the
 * label is not a season. Used only for verifiable promoted-club checks.
 */
export function previousSeasonLabel(label) {
  const match = /^(\d{4})\/(\d{2})$/.exec(label ?? "");
  if (!match) return null;
  const year = Number(match[1]) - 1;
  const short = String((year + 1) % 100).padStart(2, "0");
  return `${year}/${short}`;
}

/**
 * Every expected completed 20-club season label from 1995/96 up to (but not
 * including) `currentSeason`. Used to detect a season silently missing from
 * the compseasons list as well as one whose payload failed validation.
 */
export function historyExpectedSeasons(
  currentSeason,
  firstSeason = HISTORY_FIRST_SEASON,
) {
  const current = /^(\d{4})\/(\d{2})$/.exec(currentSeason ?? "");
  const first = /^(\d{4})\/(\d{2})$/.exec(firstSeason ?? "");
  if (!current || !first) {
    throw new Error(`Not a season label: ${currentSeason ?? firstSeason}`);
  }
  const firstYear = Number(first[1]);
  const lastYear = Number(current[1]) - 1;
  if (!Number.isInteger(firstYear) || !Number.isInteger(lastYear) || lastYear < firstYear) {
    return [];
  }
  const labels = [];
  for (let year = firstYear; year <= lastYear; year += 1) {
    const short = String((year + 1) % 100).padStart(2, "0");
    labels.push(`${year}/${short}`);
  }
  return labels;
}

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
 * The history window: every completed 20-club season from 1995/96 up to
 * the season before the current compSeason, oldest first, as
 * `{ season, compSeasonId }` rows. `compSeasons` is a compseasons entry
 * list (`{ id, label }` feed shape, or the parsed output of
 * `parseCompSeasons`); compSeason ids grow with the seasons, so
 * "completed" is every entry before the current one. The current season
 * itself, and anything after it, never enters the window, and pre-1995/96
 * seasons (22 clubs) are deliberately excluded. When a new season starts,
 * the window slides forward with no code change.
 *
 * An optional `windowSize` still caps the list from the end, for callers
 * that explicitly ask for a shorter slice; omitted, the whole archive
 * window is returned.
 */
export function historyWindowSeasons(
  compSeasons,
  currentCompSeasonId,
  windowSize = null,
) {
  if (!Array.isArray(compSeasons) || compSeasons.length === 0) {
    throw new Error("history window needs a compseasons list");
  }
  if (!Number.isInteger(currentCompSeasonId)) {
    throw new Error(`current compSeason id ${currentCompSeasonId} is not an integer`);
  }
  if (windowSize !== null && (!Number.isInteger(windowSize) || windowSize < 1)) {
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
    .filter(
      (entry) =>
        entry.id < currentCompSeasonId &&
        entry.season >= HISTORY_FIRST_SEASON &&
        /^\d{4}\/\d{2}$/.test(entry.season),
    )
    .sort((a, b) => a.id - b.id)
    .map((entry) => ({ season: entry.season, compSeasonId: entry.id }));

  if (completed.length === 0) {
    throw new Error(
      `no completed 20-club seasons before ${current.season} from ${HISTORY_FIRST_SEASON}`,
    );
  }
  if (windowSize !== null) {
    if (completed.length < windowSize) {
      throw new Error(
        `only ${completed.length} completed seasons before ${current.season}, expected ${windowSize}`,
      );
    }
    return completed.slice(-windowSize);
  }
  return completed;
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

  const fixtures = completedFixtures(payload);
  if (
    !Number.isInteger(matchesPlayed) ||
    matchesPlayed < 0 ||
    matchesPlayed > ROUNDS_PER_SEASON ||
    fixtures.some((fixture) => !Number.isFinite(fixture.kickoff?.millis))
  ) {
    throw new Error(`${season}: invalid match count or kickoff`);
  }
  fixtures.sort(
    (a, b) => a.kickoff.millis - b.kickoff.millis || a.id - b.id,
  );

  const rows = new Map();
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
  // Official final standings order from the standings endpoint wins over raw
  // match points: points deductions (e.g. 1996/97 Middlesbrough, 2023/24
  // Everton/Forest) and any other disciplinary adjustment are already baked
  // into `finalOrder`. Never re-derive relegation from raw points here.
  if (
    order?.length !== rows.size ||
    new Set(order).size !== rows.size ||
    order.some((id) => !rows.has(id))
  ) {
    throw new Error(`${season}: invalid official standings`);
  }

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
 * The "same round" table: each club's points and goals over its first
 * `matchesPlayed` completed matches in chronological kickoff order. The
 * ranking tie-break is goal difference, then goals for, then club name —
 * deterministically, independent of club ids or feed order.
 */
export function buildSameRoundTable(
  payload,
  { season, matchesPlayed, relegationPlaces = RELEGATION_PLACES },
) {
  assertCompletedSeason(payload, `${season} fixtures`);
  if (
    !Number.isInteger(matchesPlayed) ||
    matchesPlayed < 0 ||
    matchesPlayed > ROUNDS_PER_SEASON
  ) {
    throw new Error(`${season}: invalid match count ${matchesPlayed}`);
  }
  const fixtures = completedFixtures(payload);
  if (fixtures.some((fixture) => !Number.isFinite(fixture.kickoff?.millis))) {
    throw new Error(`${season}: invalid kickoff`);
  }
  fixtures.sort(
    (a, b) => a.kickoff.millis - b.kickoff.millis || a.id - b.id,
  );

  const rows = new Map();
  const ensure = (team) => {
    if (!rows.has(team.id)) {
      rows.set(team.id, {
        id: team.id,
        club: team.name,
        played: 0,
        points: 0,
        goalsFor: 0,
        goalsAgainst: 0,
      });
    }
    return rows.get(team.id);
  };

  for (const fixture of fixtures) {
    const [homeSide, awaySide] = fixture.teams;
    const home = ensure(homeSide.team);
    const away = ensure(awaySide.team);
    const homeScore = homeSide.score;
    const awayScore = awaySide.score;

    if (home.played < matchesPlayed) {
      home.played += 1;
      home.goalsFor += homeScore;
      home.goalsAgainst += awayScore;
      home.points +=
        homeScore > awayScore ? 3 : homeScore === awayScore ? 1 : 0;
    }
    if (away.played < matchesPlayed) {
      away.played += 1;
      away.goalsFor += awayScore;
      away.goalsAgainst += homeScore;
      away.points +=
        awayScore > homeScore ? 3 : awayScore === homeScore ? 1 : 0;
    }
  }

  if (rows.size !== CLUBS_PER_SEASON) {
    throw new Error(`${season}: expected ${CLUBS_PER_SEASON} clubs, found ${rows.size}`);
  }

  const ranked = [...rows.values()].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdA = a.goalsFor - a.goalsAgainst;
    const gdB = b.goalsFor - b.goalsAgainst;
    if (gdB !== gdA) return gdB - gdA;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    if (a.club !== b.club) return a.club < b.club ? -1 : 1;
    return a.id - b.id;
  });

  return ranked.map((row, index) => ({
    position: index + 1,
    club: row.club,
    points: row.points,
    played: row.played,
    goalDifference: row.goalsFor - row.goalsAgainst,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
    relegated: index + 1 > CLUBS_PER_SEASON - relegationPlaces,
  }));
}

/** Rank current table rows with the same tie-break as the same-round table. */
export function rankSameRoundRows(rows) {
  if (!Array.isArray(rows) || rows.length !== CLUBS_PER_SEASON) {
    throw new Error(`same-round table needs ${CLUBS_PER_SEASON} rows`);
  }
  const normalised = rows.map((row) => ({
    club: row.club,
    points: row.points,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
  }));
  normalised.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdA = a.goalsFor - a.goalsAgainst;
    const gdB = b.goalsFor - b.goalsAgainst;
    if (gdB !== gdA) return gdB - gdA;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    if (a.club !== b.club) return a.club < b.club ? -1 : 1;
    return 0;
  });
  return normalised.map((row, index) => ({
    position: index + 1,
    ...row,
    goalDifference: row.goalsFor - row.goalsAgainst,
    relegated: index + 1 > CLUBS_PER_SEASON - RELEGATION_PLACES,
  }));
}

/**
 * Bottom-density measures from one ranked same-round table:
 * gap = 17th's points minus 20th's points; clubs on places 1-17 within
 * 3 and within 6 points (inclusive) of the 18th-placed club's points.
 */
export function densityFromTable(table) {
  if (!Array.isArray(table) || table.length !== CLUBS_PER_SEASON) {
    throw new Error(`density needs a ${CLUBS_PER_SEASON}-club table`);
  }
  const rank17 = table[16];
  const rank18 = table[17];
  const rank20 = table[19];
  const ahead = table.slice(0, 17);
  const within = (limit) =>
    ahead.filter((row) => {
      const diff = row.points - rank18.points;
      return diff >= 0 && diff <= limit;
    }).length;
  return {
    gap: rank17.points - rank20.points,
    rank17Points: rank17.points,
    rank18Points: rank18.points,
    rank20Points: rank20.points,
    clubsWithin3: within(3),
    clubsWithin6: within(6),
  };
}

/** Median of a finite-number list; null when empty. Even counts average the middle pair. */
export function median(values) {
  const numbers = [...values].filter(Number.isFinite).sort((a, b) => a - b);
  if (numbers.length === 0) return null;
  const middle = Math.floor(numbers.length / 2);
  return numbers.length % 2 === 1
    ? numbers[middle]
    : (numbers[middle - 1] + numbers[middle]) / 2;
}

/**
 * Aggregate bottom density over valid seasons for one snapshot. Record
 * claims ("tightest", shared/new) are only made when coverage is complete
 * (`coverageComplete`), never across a gap in the season sample.
 */
export function buildDensityHistory({
  seasonDensities,
  currentTable,
  coverageComplete,
}) {
  const seasons = seasonDensities.map(({ season, ...density }) => ({
    season,
    ...density,
  }));
  const gaps = seasons.map((entry) => entry.gap);
  const medianGap = median(gaps);
  const minimumGap = gaps.length ? Math.min(...gaps) : null;
  const currentRows = currentTable ? rankSameRoundRows(currentTable) : null;
  const current = currentRows ? densityFromTable(currentRows) : null;
  const matchingSeasons = current
    ? seasons
        .filter((entry) => entry.gap === current.gap)
        .map((entry) => entry.season)
    : [];
  const matchingCount = matchingSeasons.length;
  const tightest =
    current && minimumGap !== null ? current.gap <= minimumGap : false;
  let recordKind = null;
  if (coverageComplete && current && seasons.length > 0 && tightest) {
    recordKind = matchingCount >= 1 ? "shared" : "new";
  }
  return {
    current,
    seasons,
    medianGap,
    minimumGap,
    medianClubsWithin3: median(seasons.map((entry) => entry.clubsWithin3)),
    medianClubsWithin6: median(seasons.map((entry) => entry.clubsWithin6)),
    matchingSeasons,
    matchingCount,
    shared: matchingCount >= 1,
    tightest,
    recordKind,
    coverageComplete: Boolean(coverageComplete),
  };
}

/** Separate history for the club in United's position after the stage's matches. */
export function buildSamePositionHistory({
  position,
  stageGameweek,
  matchesPlayed,
  seasonTables,
}) {
  const clubs = [];
  for (const { season, table, sameRound } of seasonTables) {
    const ranked = sameRound.find((row) => row.position === position);
    if (!ranked) continue;
    const official = table.find((row) => row.club === ranked.club);
    if (!official) continue;
    clubs.push({
      season,
      club: ranked.club,
      pointsAtStage: ranked.points,
      position: ranked.position,
      finalPosition: official.finalPosition,
      relegated: official.relegated,
    });
  }
  const relegated = clubs.filter((entry) => entry.relegated).length;
  return {
    position,
    stageGameweek,
    matchesPlayed,
    count: clubs.length,
    relegated,
    survived: clubs.length - relegated,
    clubs,
  };
}

/**
 * Halfway analysis at exactly 19 matches, kept separate from the current
 * round. Clubs at the same points level as the reference or in the same
 * position are split into promoted and established clubs. Promotion is only
 * asserted when the previous completed season is present in the valid
 * sample: a club in season S's official table but not in season S-1's table
 * is promoted; a missing S-1 makes every status in S unknown, and those clubs
 * are excluded from the split (and counted in `unknownExcluded`).
 */
export function buildHalfwayHistory({
  seasonSeasons,
  currentPoints,
  currentPosition,
  coverageComplete,
}) {
  const bySeason = new Map(
    seasonSeasons.map((entry) => [entry.season, entry]),
  );
  const promoted = [];
  const established = [];
  const unknownClubs = [];
  const seasonsWithoutPredecessor = [];

  for (const entry of seasonSeasons) {
    const { season, compSeasonId, payload } = entry;
    const table = buildSameRoundTable(payload, {
      season,
      matchesPlayed: HALFWAY_MATCHES,
    });
    const predecessorLabel = previousSeasonLabel(season);
    const predecessor = predecessorLabel
      ? bySeason.get(predecessorLabel)
      : undefined;
    const officialOrder = payload.finalOrder ?? [];
    const officialPositionById = new Map(
      officialOrder.map((id, index) => [id, index + 1]),
    );
    const nameById = new Map(
      payload.content.flatMap((fixture) =>
        fixture.teams.map((side) => [side.team.id, side.team.name]),
      ),
    );
    const finalPositionByClub = new Map();
    for (const [clubId, clubName] of nameById) {
      if (finalPositionByClub.has(clubName)) continue;
      finalPositionByClub.set(
        clubName,
        officialPositionById.get(clubId) ?? null,
      );
    }
    const currentClubs = new Set(
      officialOrder.map((id) => nameById.get(id)).filter(Boolean),
    );
    const predecessorNames = predecessor
      ? predecessor.payload.content.flatMap((fixture) =>
          fixture.teams.map((side) => [side.team.id, side.team.name]),
        )
      : [];
    const predecessorClubs = predecessor
      ? new Set(
          (predecessor.payload.finalOrder ?? [])
            .map((id) =>
              predecessorNames.find(([teamId]) => teamId === id)?.[1],
            )
            .filter(Boolean),
        )
      : null;
    if (!predecessor) seasonsWithoutPredecessor.push(season);

    for (const row of table) {
      const samePoints = row.points === currentPoints;
      const samePosition = row.position === currentPosition;
      if (!samePoints && !samePosition) continue;
      const finalPosition = finalPositionByClub.get(row.club) ?? null;
      const record = {
        season,
        compSeasonId,
        club: row.club,
        pointsAtStage: row.points,
        position: row.position,
        samePoints,
        samePosition,
        finalPosition,
        relegated: finalPosition != null ? finalPosition > 17 : null,
      };
      if (!predecessor || !currentClubs.has(row.club)) {
        unknownClubs.push(record);
        continue;
      }
      if (predecessorClubs.has(row.club)) established.push(record);
      else promoted.push(record);
    }
  }

  const summarise = (clubs) => ({
    count: clubs.length,
    relegated: clubs.filter((club) => club.relegated).length,
    survived: clubs.filter((club) => club.relegated === false).length,
    clubs,
  });

  return {
    matchesPlayed: HALFWAY_MATCHES,
    stage: HALFWAY_MATCHES,
    reference: { points: currentPoints, position: currentPosition },
    promoted: summarise(promoted),
    established: summarise(established),
    unknownExcluded: unknownClubs.length,
    unknownClubs,
    seasonsWithoutPredecessor,
    coverageComplete: Boolean(coverageComplete),
  };
}

/**
 * The full history document. `seasons` carries one raw feed payload per
 * window season; the aggregate line is United's own points total at the
 * stage, counted over every club in the window at or below it.
 *
 * `candidateSeasons` (optional) names every expected window season so a
 * season that is absent or fails validation is reported in `coverage.missing`
 * instead of silently narrowing the sample. Any included season is still
 * fully validated; incomplete payloads are omitted, never turned into half
 * rows.
 */
export function buildHistory({
  stageGameweek,
  matchesPlayed = stageGameweek,
  currentSeason,
  current,
  currentTable = null,
  seasons,
  candidateSeasons = null,
  relegationPlaces = RELEGATION_PLACES,
}) {
  if (!current?.club || !Number.isInteger(current?.pointsAtStage) || !Number.isInteger(current?.position)) {
    throw new Error("buildHistory needs the current club, its points at the stage, and its position");
  }

  const ordered = [...seasons].sort((a, b) => a.compSeasonId - b.compSeasonId);
  const seasonTables = [];
  const invalidSeasons = [];
  for (const { season, compSeasonId, payload } of ordered) {
    try {
      const table = buildSeasonTable(payload, {
        season,
        stageGameweek,
        matchesPlayed,
        relegationPlaces,
      });
      const sameRound = buildSameRoundTable(payload, {
        season,
        matchesPlayed,
        relegationPlaces,
      });
      const density = densityFromTable(sameRound);
      seasonTables.push({
        season,
        compSeasonId,
        table,
        sameRound,
        density,
        payload,
      });
    } catch {
      invalidSeasons.push({ season, compSeasonId });
    }
  }

  const expectedSeasons =
    Array.isArray(candidateSeasons) && candidateSeasons.length > 0
      ? candidateSeasons
      : ordered;
  const includedLabels = new Set(seasonTables.map((entry) => entry.season));
  const missingSet = new Set();
  for (const entry of expectedSeasons) {
    if (!includedLabels.has(entry.season)) missingSet.add(entry.season);
  }
  for (const entry of invalidSeasons) missingSet.add(entry.season);
  const missing = [...missingSet].sort();
  const coverage = {
    expected: includedLabels.size + missing.length,
    included: seasonTables.length,
    from: seasonTables[0]?.season ?? null,
    to: seasonTables.at(-1)?.season ?? null,
    missing,
    complete: missing.length === 0,
  };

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

  const density = buildDensityHistory({
    seasonDensities: seasonTables.map(({ season, density: entry }) => ({
      season,
      ...entry,
    })),
    currentTable,
    coverageComplete: coverage.complete,
  });

  const samePosition = buildSamePositionHistory({
    position: current.position,
    stageGameweek,
    matchesPlayed,
    seasonTables: seasonTables.map(({ season, table, sameRound }) => ({
      season,
      table,
      sameRound,
    })),
  });

  const halfway = buildHalfwayHistory({
    seasonSeasons: seasonTables.map(({ season, compSeasonId, payload }) => ({
      season,
      compSeasonId,
      payload,
    })),
    currentPoints: current.pointsAtStage,
    currentPosition: current.position,
    coverageComplete: coverage.complete,
  });

  return {
    stageGameweek,
    matchesPlayed,
    currentSeason,
    coverage,
    window: seasonTables.map(({ season }) => season),
    seasons: seasonTables.map(({ season, compSeasonId, table, sameRound, density: entry }) => ({
      season,
      compSeasonId,
      table,
      sameRound,
      density: entry,
    })),
    lines: [
      {
        pointsLine: current.pointsAtStage,
        clubsAtOrBelow: atOrBelow.length,
        relegated: relegatedCount,
        survived: atOrBelow.length - relegatedCount,
        clubs: atOrBelow,
      },
    ],
    density,
    samePosition,
    halfway,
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
