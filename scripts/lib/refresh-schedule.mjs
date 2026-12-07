/**
 * Pure scheduling rules for the matchday data refresh.
 *
 * The published numbers only change at two moments: when Manchester United's
 * match ends, and when the round they are in ends. This module turns the
 * Premier League fixture feed into the next such moment. No I/O, no clock of
 * its own — callers pass `nowMs` so the rules are reproducible in tests.
 */

// A match plus stoppage time, hand-waved into one buffer.
export const MATCH_DURATION_BUFFER_MS = 130 * 60 * 1000;
// A round is the contiguous block of kickoffs; a fixture moved further out
// than this belongs to another block (a postponement, not the same weekend).
export const ROUND_CLUSTER_GAP_MS = 72 * 60 * 60 * 1000;
// QStash free tier accepts at most seven days of delay; six leaves slack.
export const QSTASH_MAX_LEAD_MS = 6 * 24 * 60 * 60 * 1000;

// Two targets within this window are the same event (United are the last
// match of the round, or kick off in the same slot as the round's last game).
const MERGE_WINDOW_MS = 15 * 60 * 1000;

const gameweekOf = (fixture) => fixture.gameweek?.gameweek ?? 0;
const isPlayed = (fixture) => fixture.status === "C";

/** Same field rules as scripts/simulate-season.mjs, minus the simulation data. */
export function normaliseFixtures(payload) {
  return payload.content.map((fixture) => ({
    id: fixture.id,
    gameweek: gameweekOf(fixture),
    played: isPlayed(fixture),
    kickoff: fixture.kickoff?.millis ?? null,
    home: {
      id: fixture.teams[0].team.id,
      name: fixture.teams[0].team.name,
    },
    away: {
      id: fixture.teams[1].team.id,
      name: fixture.teams[1].team.name,
    },
  }));
}

/**
 * The end of the contiguous kickoff block that starts the round. Fixtures
 * postponed weeks ahead sit outside the block and are ignored, so the round
 * ends when its main weekend does.
 */
export function findRoundClusterEnd(unplayedInGw) {
  const timed = unplayedInGw
    .filter((fixture) => typeof fixture.kickoff === "number")
    .sort((a, b) => a.kickoff - b.kickoff);

  if (timed.length === 0) return null;

  let end = 0;
  for (let index = 1; index < timed.length; index += 1) {
    if (timed[index].kickoff - timed[index - 1].kickoff > ROUND_CLUSTER_GAP_MS) {
      break;
    }
    end = index;
  }

  const cluster = timed.slice(0, end + 1);
  const lastKickoff = cluster[cluster.length - 1].kickoff;
  const fixtureIds = cluster
    .filter((fixture) => fixture.kickoff === lastKickoff)
    .map((fixture) => fixture.id);

  return { lastKickoff, fixtureIds };
}

export function computeNextRefreshTarget(fixtures, unitedId, nowMs = Date.now()) {
  const unitedFixtures = fixtures.filter(
    (fixture) => fixture.home.id === unitedId || fixture.away.id === unitedId,
  );
  const unplayedIn = (gameweek) =>
    fixtures.filter(
      (fixture) =>
        !fixture.played &&
        fixture.gameweek === gameweek &&
        typeof fixture.kickoff === "number",
    );

  const nextUnited = unitedFixtures
    .filter(
      (fixture) => !fixture.played && typeof fixture.kickoff === "number",
    )
    .sort((a, b) => a.kickoff - b.kickoff)[0];

  const candidate1 = nextUnited
    ? {
        type: "united_end",
        gameweek: nextUnited.gameweek,
        fixtureIds: [nextUnited.id],
        targetAtMs: nextUnited.kickoff + MATCH_DURATION_BUFFER_MS,
      }
    : null;

  // The active round is the one United last played in when it still has
  // unplayed fixtures nearby; otherwise it is the round of the next match.
  const playedGameweeks = unitedFixtures
    .filter((fixture) => fixture.played)
    .map((fixture) => fixture.gameweek);
  const latestPlayedGw =
    playedGameweeks.length > 0 ? Math.max(...playedGameweeks) : null;

  let activeGw = candidate1?.gameweek ?? null;
  if (latestPlayedGw !== null) {
    const unitedInGw = unitedFixtures.find(
      (fixture) => fixture.gameweek === latestPlayedGw,
    );
    const unplayedInGw = unplayedIn(latestPlayedGw);

    if (unplayedInGw.length > 0) {
      const earliestKickoff = Math.min(
        ...unplayedInGw.map((fixture) => fixture.kickoff),
      );
      const sameBlock =
        unitedInGw &&
        typeof unitedInGw.kickoff === "number" &&
        Math.abs(earliestKickoff - unitedInGw.kickoff) <= ROUND_CLUSTER_GAP_MS;

      if (sameBlock || earliestKickoff <= nowMs + ROUND_CLUSTER_GAP_MS) {
        activeGw = latestPlayedGw;
      }
    }
  }

  let candidate2 = null;
  if (activeGw !== null) {
    const cluster = findRoundClusterEnd(unplayedIn(activeGw));

    if (cluster) {
      candidate2 = {
        type: "round_end",
        gameweek: activeGw,
        fixtureIds: cluster.fixtureIds,
        targetAtMs: cluster.lastKickoff + MATCH_DURATION_BUFFER_MS,
      };
    }
  }

  let selected = candidate1 ?? candidate2;
  if (candidate1 && candidate2) {
    const sameMoment =
      Math.abs(candidate1.targetAtMs - candidate2.targetAtMs) <=
      MERGE_WINDOW_MS;

    if (sameMoment) {
      selected = {
        type: "united_and_round_end",
        gameweek: candidate1.gameweek,
        fixtureIds: [
          ...new Set([...candidate1.fixtureIds, ...candidate2.fixtureIds]),
        ],
        targetAtMs: Math.max(candidate1.targetAtMs, candidate2.targetAtMs),
      };
    } else if (candidate2.targetAtMs < candidate1.targetAtMs) {
      selected = candidate2;
    }
  }

  if (!selected) return null;

  return {
    eventKey: `gw${selected.gameweek}-${selected.type}`,
    type: selected.type,
    gameweek: selected.gameweek,
    fixtureIds: selected.fixtureIds,
    targetAtMs: selected.targetAtMs,
    targetUnixSec: Math.floor(selected.targetAtMs / 1000),
    targetIso: new Date(selected.targetAtMs).toISOString(),
    dueNow: selected.targetAtMs <= nowMs,
    withinQStashWindow: selected.targetAtMs - nowMs <= QSTASH_MAX_LEAD_MS,
  };
}
