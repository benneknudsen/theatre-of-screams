/**
 * The one competition this project writes about.
 *
 * Every feed request carries a competition id, and every number on the page
 * assumes that id selects the Premier League and nothing else. The constant and
 * the payload guard live here so the scripts and the app share one definition
 * instead of each declaring `COMPETITION = 1` and drifting apart.
 */

export const PREMIER_LEAGUE_COMPETITION = 1;

// A Premier League season is 20 clubs playing each other home and away:
// every club plays 38 matches, and 20 clubs × 38 / 2 = 380 matches make the
// season. Rescheduling moves a match between rounds, so the number of matches
// per gameweek is not fixed.
export const CLUBS_PER_SEASON = 20;
export const ROUNDS_PER_SEASON = 38;
export const MATCHES_PER_ROUND = CLUBS_PER_SEASON / 2;
export const MATCHES_PER_SEASON = MATCHES_PER_ROUND * ROUNDS_PER_SEASON;

export function isPremierLeague(competitionId) {
  return competitionId === PREMIER_LEAGUE_COMPETITION;
}

const gameweekOf = (fixture) => {
  const value = fixture?.gameweek;
  const gameweek = typeof value === "number" ? value : value?.gameweek;
  return Number.isInteger(gameweek) ? gameweek : null;
};

/** The competition block the feed hangs off each fixture's gameweek. */
const competitionOf = (fixture) =>
  fixture?.gameweek?.compSeason?.competition;

/** Name the tournament a fixture carries, for the error message. */
const competitionName = (competition) => {
  const label = [competition?.description, competition?.abbreviation]
    .filter(Boolean)
    .join(" / ");
  const id = competition?.id ?? "(no id)";
  return label ? `${id} (${label})` : String(id);
};

/**
 * Fail loudly on a fixtures payload that is not a Premier League season.
 *
 * Competition feeds share one shape, so a wrong `comps=` value mostly looks
 * valid. The payload names its own tournament on every fixture
 * (`gameweek.compSeason.competition`), so that id is the primary tell: it must
 * be the Premier League on every match. The season's arithmetic backs it up —
 * 20 clubs, 380 matches, and every club in exactly 38 of them.
 *
 * Matches per gameweek is deliberately not fixed: the feed reschedules matches
 * across rounds (a gameweek can end up with nine or eleven), and a finished
 * season is still a 380-match double round-robin. A Champions League payload
 * (36 clubs, 8 rounds) or a truncated feed breaks the arithmetic immediately.
 */
export function assertLeagueSeason(payload, label = "fixtures") {
  const fixtures = payload?.content;

  if (!Array.isArray(fixtures)) {
    throw new Error(`${label}: payload has no content array`);
  }

  const appearances = new Map();
  for (const fixture of fixtures) {
    for (const side of fixture?.teams ?? []) {
      const id = side?.team?.id;
      if (id != null) {
        appearances.set(id, (appearances.get(id) ?? 0) + 1);
      }
    }
  }

  if (appearances.size !== CLUBS_PER_SEASON) {
    throw new Error(
      `${label}: expected ${CLUBS_PER_SEASON} clubs, found ${appearances.size}`,
    );
  }

  if (fixtures.length !== MATCHES_PER_SEASON) {
    throw new Error(
      `${label}: expected ${MATCHES_PER_SEASON} matches, found ${fixtures.length}`,
    );
  }

  for (const fixture of fixtures) {
    const fixtureLabel = fixture?.id ?? "(no id)";
    const gameweek = gameweekOf(fixture);
    if (gameweek === null) {
      throw new Error(`${label}: fixture ${fixtureLabel} has no gameweek`);
    }
    if (gameweek < 1) {
      throw new Error(
        `${label}: fixture ${fixtureLabel} has gameweek ${gameweek}, ` +
          "expected an integer of at least 1",
      );
    }

    const competition = competitionOf(fixture);
    if (!competition) {
      throw new Error(
        `${label}: fixture ${fixtureLabel} has no gameweek.compSeason.competition`,
      );
    }
    if (!isPremierLeague(competition.id)) {
      throw new Error(
        `${label}: fixture ${fixtureLabel} belongs to competition ` +
          `${competitionName(competition)}, expected ` +
          `${PREMIER_LEAGUE_COMPETITION} (Premier League)`,
      );
    }
  }

  for (const [club, matches] of appearances) {
    if (matches !== ROUNDS_PER_SEASON) {
      throw new Error(
        `${label}: club ${club} appears in ${matches} matches, ` +
          `expected ${ROUNDS_PER_SEASON}`,
      );
    }
  }
}
