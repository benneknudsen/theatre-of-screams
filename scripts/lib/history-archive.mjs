// Offline extract of the same PL fixtures and standings endpoints as the generator.
// Rebuild with `node scripts/archive-history.mjs` (it fetches all completed
// 20-club seasons from 1995/96 through 2025/26 and writes the file atomically).
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import archive from "./history-archive.json" with { type: "json" };
import {
  assertCompletedSeason,
  buildSameRoundTable,
  loadCompSeasons,
  loadHistorySeason,
} from "./history.mjs";

const FEED_HEADERS = {
  Origin: "https://www.premierleague.com",
  Referer: "https://www.premierleague.com/",
  "User-Agent":
    "theatre-of-screams/1.0 (+https://theatreofscreams.live)",
};

/** Whether the committed archive contains a payload for this compSeason id. */
export function hasArchivedSeason(compSeasonId, source = archive) {
  return Boolean(source?.[compSeasonId]);
}

/** The archived seasons' compSeason ids, oldest first. */
export function archivedSeasonIds(source = archive) {
  return Object.keys(source)
    .map(Number)
    .sort((a, b) => a - b);
}

/**
 * Rebuild one season payload from the committed archive, in the same feed
 * shape `buildSeasonTable` expects. Never performs network I/O. Extra
 * arguments (e.g. from `array.map(archivedSeason)`) are deliberately ignored.
 */
export function archivedSeason(compSeasonId) {
  return archivedSeasonFrom(compSeasonId, archive);
}

function archivedSeasonFrom(compSeasonId, source) {
  const entry = source?.[compSeasonId];
  if (!entry) {
    throw new Error(`No archived season for compSeason ${compSeasonId}`);
  }
  const { season, clubs, matches } = entry;
  if (!Array.isArray(clubs) || !Array.isArray(matches)) {
    throw new Error(`Archived season ${compSeasonId} is malformed`);
  }
  const names = new Map(clubs);
  return {
    season,
    compSeasonId,
    payload: {
      finalOrder: clubs.map(([id]) => id),
      content: matches.map(([id, millis, round, home, away, h, a]) => ({
        id,
        status: "C",
        kickoff: { millis },
        gameweek: {
          gameweek: round,
          compSeason: { id: compSeasonId, competition: { id: 1 } },
        },
        teams: [home, away].map((team, i) => ({
          team: { id: team, name: names.get(team) },
          score: i ? a : h,
        })),
      })),
    },
  };
}

function assertIntegerId(id, label) {
  if (!Number.isInteger(id) || id < 1) {
    throw new Error(`${label}: invalid compSeason id ${id}`);
  }
}

/** Fetch and validate one season's official final standings order. */
export async function officialClubs(id, fetchImpl = fetch) {
  assertIntegerId(id, "standings");
  const url =
    "https://footballapi.pulselive.com/football/standings?compSeasons=" +
    id +
    "&comps=1";
  const response = await fetchImpl(url, { headers: FEED_HEADERS });
  if (!response.ok) throw new Error(url + ": " + response.status);
  const data = await response.json();
  if (Number(data?.compSeason?.id) !== id) {
    throw new Error("Unexpected standings season");
  }
  const entries = data?.tables?.[0]?.entries;
  if (!Array.isArray(entries) || entries.length !== 20) {
    throw new Error(
      `Standings ${id}: expected 20 clubs, found ${entries?.length ?? 0}`,
    );
  }
  const sorted = [...entries].sort((a, b) => a.position - b.position);
  const seenTeams = new Set();
  const seenNames = new Set();
  const clubs = sorted.map((entry, index) => {
    if (entry.position !== index + 1) {
      throw new Error(`Standings ${id}: positions are not 1-20`);
    }
    if (entry.overall?.played !== 38) {
      throw new Error(
        `Standings ${id}: ${entry.team?.name ?? "club"} played ${entry.overall?.played}, expected 38`,
      );
    }
    const teamId = entry.team?.id;
    const name = entry.team?.name;
    if (!Number.isInteger(teamId) || typeof name !== "string" || !name) {
      throw new Error(`Standings ${id}: incomplete team entry`);
    }
    if (seenTeams.has(teamId) || seenNames.has(name)) {
      throw new Error(`Standings ${id}: duplicate team`);
    }
    seenTeams.add(teamId);
    seenNames.add(name);
    return [teamId, name];
  });
  return clubs;
}

function fixtureClubIds(payload) {
  return new Set(
    payload.content.flatMap((fixture) =>
      fixture.teams.map((side) => side.team.id),
    ),
  );
}

/** Official final order for a season, from the archive or (new season) feed. */
export async function finalOrderFor(id, fetchImpl = fetch, source = archive) {
  if (source?.[id]) return source[id].clubs.map(([team]) => team);
  return (await officialClubs(id, fetchImpl)).map(([team]) => team);
}

/**
 * Resolve one completed season for the refresh job. Archived seasons are
 * reconstructed and validated offline with zero network calls; only a season
 * absent from the archive is allowed to hit the cache/feed and standings.
 */
export async function loadSeasonWithArchive({
  season,
  compSeasonId,
  cacheDir,
  fetchImpl = fetch,
  source = archive,
}) {
  if (hasArchivedSeason(compSeasonId, source)) {
    const { payload } = archivedSeasonFrom(compSeasonId, source);
    assertCompletedSeason(payload, `${season} fixtures`);
    return payload;
  }

  const payload = await loadHistorySeason({
    cacheDir,
    season,
    compSeasonId,
    fetchImpl,
  });
  const clubs = await officialClubs(compSeasonId, fetchImpl);
  const fixtureClubs = fixtureClubIds(payload);
  if (
    fixtureClubs.size !== 20 ||
    clubs.some(([teamId]) => !fixtureClubs.has(teamId))
  ) {
    throw new Error(`${season}: standings clubs do not match fixtures`);
  }
  payload.finalOrder = clubs.map(([teamId]) => teamId);
  return payload;
}

/** Turn a validated season payload + standings into one archive entry. */
export function archiveEntryFor({ season, payload, clubs }) {
  assertCompletedSeason(payload, `${season} fixtures`);
  if (!Array.isArray(clubs) || clubs.length !== 20) {
    throw new Error(`${season}: expected 20 standings clubs`);
  }
  const order = clubs.map(([teamId]) => teamId);
  const fixtureClubs = fixtureClubIds(payload);
  if (order.some((teamId) => !fixtureClubs.has(teamId))) {
    throw new Error(`${season}: standings clubs do not match fixtures`);
  }
  // Validating at matchday 38 proves the full table, 380 matches, 20 clubs,
  // 38 fixtures each and three relegation places (positions 18-20).
  const table = buildSameRoundTable(payload, {
    season,
    matchesPlayed: 38,
  });
  if (table.length !== 20 || table.some((row) => row.played !== 38)) {
    throw new Error(`${season}: incomplete 38-match table`);
  }
  const matches = payload.content.map(
    ({ id, kickoff, gameweek, teams: [home, away] }) => [
      id,
      kickoff.millis,
      gameweek.gameweek,
      home.team.id,
      away.team.id,
      home.score,
      away.score,
    ],
  );
  return { season, clubs, matches };
}

/**
 * Build the full archive document in memory from the feed/cache. Any source
 * or validation failure throws before a byte is written elsewhere.
 */
export async function buildArchiveEntries({
  seasons,
  cacheDir,
  fetchImpl = fetch,
  existing = {},
  fetchMissingOnly = false,
}) {
  const next = {};
  for (const { season, compSeasonId } of seasons) {
    if (fetchMissingOnly && existing[compSeasonId]) {
      const existingEntry = existing[compSeasonId];
      // Re-validate the archived entry without touching the network.
      const payload = archivedSeasonFrom(compSeasonId, existing).payload;
      next[compSeasonId] = archiveEntryFor({
        season,
        compSeasonId,
        payload,
        clubs: existingEntry.clubs.map(([id, name]) => [id, name]),
      });
      continue;
    }
    const payload = await loadHistorySeason({
      cacheDir,
      season,
      compSeasonId,
      fetchImpl,
    });
    const clubs = await officialClubs(compSeasonId, fetchImpl);
    next[compSeasonId] = archiveEntryFor({
      season,
      compSeasonId,
      payload,
      clubs,
    });
  }
  // Keep seasons outside the requested window (none today) so a partial
  // rebuild never drops a valid archived season silently.
  for (const [id, entry] of Object.entries(existing)) {
    if (!(id in next)) next[id] = entry;
  }
  return next;
}

/** Serialise the archive in the committed one-match-per-line format. */
export function serialiseArchive(document) {
  return JSON.stringify(document).replaceAll("],[", "],\n[") + "\n";
}

/**
 * Atomic archive write: serialise + write a sibling temp file, then rename
 * over the target only after the full document is on disk. If anything
 * throws earlier (source error, validation error, disk error) the previous
 * archive file is untouched, byte for byte.
 */
export function writeArchiveAtomically(archivePath, document) {
  const bytes = serialiseArchive(document);
  const tmpPath = `${archivePath}.tmp-${process.pid}-${Date.now()}`;
  mkdirSync(dirname(archivePath), { recursive: true });
  try {
    writeFileSync(tmpPath, bytes);
    renameSync(tmpPath, archivePath);
  } catch (error) {
    try {
      if (existsSync(tmpPath)) rmSync(tmpPath, { force: true });
    } catch {
      // Best effort cleanup; the original archive is still intact.
    }
    throw error;
  }
  return bytes;
}

/**
 * Refresh the archive file. Only new/rolled seasons are fetched when
 * `fetchMissingOnly` is set; the file is replaced atomically only after
 * every requested season validates. On any error the existing file stays
 * byte-identical and the error propagates to the caller.
 */
export async function refreshHistoryArchive({
  archivePath,
  seasons,
  cacheDir,
  fetchImpl = fetch,
  fetchMissingOnly = true,
}) {
  const existing = existsSync(archivePath)
    ? JSON.parse(readFileSync(archivePath, "utf8"))
    : {};
  const document = await buildArchiveEntries({
    seasons,
    cacheDir,
    fetchImpl,
    existing,
    fetchMissingOnly,
  });
  return writeArchiveAtomically(archivePath, document);
}

/** Every completed 20-club season from 1995/96 to the season before `currentId`. */
export async function archiveSeasons({
  cacheDir,
  currentCompSeasonId = 841,
  fetchImpl = fetch,
}) {
  const entries = await loadCompSeasons({ cacheDir, fetchImpl });
  const current = entries.find((entry) => entry.id === currentCompSeasonId);
  if (!current) throw new Error(`compSeason ${currentCompSeasonId} not in feed`);
  return entries
    .filter(
      (entry) =>
        entry.id < currentCompSeasonId &&
        entry.season >= "1995/96" &&
        /^\d{4}\/\d{2}$/.test(entry.season),
    )
    .map(({ id, season }) => ({
      season,
      compSeasonId: id,
    }))
    .sort((a, b) => a.compSeasonId - b.compSeasonId);
}
