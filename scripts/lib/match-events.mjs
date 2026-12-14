/**
 * The latest-match block for squad.json, derived from one fixture's own
 * event feed (`footballapi.pulselive.com/football/fixtures/{id}`).
 *
 * The vocabulary below was read off the completed fixtures themselves, not
 * guessed: across every finished match in the cached season the event types
 * are goal (`G`/`G`, with an optional `assistId`), scored penalty (`P`/`P`),
 * missed penalty (`MP`/`MP`) and saved penalty (`SP`/`SP`), own goal
 * (`O`/`O`, where `personId` is the player who put the ball in his own net
 * and `teamId` is the team credited with the goal), booking (`B` with
 * description `Y`, `R`, or `YR` for a second-yellow dismissal),
 * substitution (`S` with `ON`/`OFF`) and period markers (`PS`/`PE`).
 * Anything else is ignored rather than interpreted.
 *
 * Two figures the ranking weights name cannot be read from this feed at all:
 * no event identifies the player who conceded a penalty, and no event is an
 * individual error. Those fields are written as `null` — unknown, never a
 * fabricated zero.
 *
 * Player ids differ between the two feeds (the fixture feed's `personId`
 * for a United goal scorer is not his id in the player-stats feed), and
 * `teamLists` carries `playerId: 0` with only a shirt number. The join to a
 * squad row is therefore by exact display name, falling back to an exact
 * shirt number that belongs to exactly one squad player. An event whose
 * player cannot be resolved that way is dropped and counted in
 * `unmatchedEvents`; it never becomes somebody else's record. Each record
 * also carries the joined squad row's `position` label and this match's
 * lineup labels (`positionInfo` from the entry's `info`, and the entry's
 * `matchPosition` code), so the ranking can judge the role actually
 * played in this match without reading season figures. This module only
 * carries the labels through; the one classification of them lives in
 * `src/lib/player-role.ts`.
 */

const KNOWN_TYPES = new Set(["G", "P", "MP", "SP", "O", "B", "S"]);

/**
 * The most recent completed fixture involving `unitedId`, from the
 * normalised fixture list. "Most recent" is kick-off order, with gameweek
 * as the tiebreak, so a postponed earlier round played late still wins.
 */
export function latestCompletedFixture(fixtures, unitedId) {
  const played = (fixtures ?? []).filter(
    (fixture) =>
      fixture.played &&
      (fixture.home?.id === unitedId || fixture.away?.id === unitedId),
  );
  if (played.length === 0) return null;

  return [...played].sort(
    (left, right) =>
      (right.kickoff ?? 0) - (left.kickoff ?? 0) ||
      (right.gameweek ?? 0) - (left.gameweek ?? 0),
  )[0];
}

function secondsOf(event) {
  const secs = event?.clock?.secs;
  return typeof secs === "number" && Number.isFinite(secs) ? secs : null;
}

/** Lineup followed by substitutes, the order the feed lists a matchday squad. */
function listedEntries(list) {
  return [...(list.lineup ?? []), ...(list.substitutes ?? [])];
}

/**
 * Build the match block from one fixture detail payload. `meta` is the
 * normalised fixture ({ gameweek, kickoff }) and only fills gaps the detail
 * payload leaves. Throws on a partial reading — missing teams, scores,
 * team lists, events, or a match end — so the caller writes no match block
 * instead of a fabricated one.
 */
export function buildMatchBlock(detail, squadPlayers, unitedId, meta = {}) {
  const teams = detail?.teams;
  if (!Array.isArray(teams) || teams.length !== 2) {
    throw new Error("match: fixture detail has no two teams");
  }
  const [home, away] = teams;
  const homeScore = home?.score;
  const awayScore = away?.score;
  if (typeof homeScore !== "number" || typeof awayScore !== "number") {
    throw new Error("match: fixture detail has no settled scores");
  }
  if (!Array.isArray(detail.teamLists) || !Array.isArray(detail.events)) {
    throw new Error("match: fixture detail has no team lists or events");
  }

  const atHome = home?.team?.id === unitedId;
  if (!atHome && away?.team?.id !== unitedId) {
    throw new Error("match: fixture does not involve the team");
  }
  if (!detail.teamLists.some((list) => list?.teamId === unitedId)) {
    throw new Error("match: fixture detail has no team list for the team");
  }

  // The match end is the second-half period-end clock; without it nobody's
  // minutes on the pitch can be stated honestly.
  let endSecs = null;
  for (const event of detail.events) {
    if (event?.type === "PE" && event?.phase === "2") {
      endSecs = secondsOf(event);
    }
  }
  if (endSecs === null) endSecs = secondsOf(detail);
  if (endSecs === null) {
    throw new Error("match: fixture detail has no match-end clock");
  }

  const gameweek =
    typeof detail.gameweek?.gameweek === "number"
      ? detail.gameweek.gameweek
      : meta.gameweek;
  if (typeof gameweek !== "number") {
    throw new Error("match: fixture detail has no gameweek");
  }
  const kickoff = detail.kickoff?.millis ?? meta.kickoff ?? null;

  // Every listed player by fixture-feed person id, with the team the feed
  // lists him for. Event relevance follows this list, not the event's
  // `teamId`: on an own goal the `teamId` is the credited team, so filtering
  // by it would blame the wrong side's player.
  const listed = new Map();
  for (const list of detail.teamLists) {
    for (const entry of listedEntries(list)) {
      if (entry?.id == null) continue;
      listed.set(entry.id, {
        teamId: list.teamId,
        name: entry.name?.display ?? "",
        shirt: entry.info?.shirtNum ?? entry.matchShirtNumber ?? 0,
        positionInfo:
          typeof entry.info?.positionInfo === "string"
            ? entry.info.positionInfo
            : "",
        matchPosition:
          typeof entry.matchPosition === "string" ? entry.matchPosition : "",
      });
    }
  }

  // The squad-indexed records, keyed by the player-stats feed's id. The
  // join is exact display name first; a shirt number only resolves when it
  // belongs to exactly one squad player.
  const byName = new Map();
  const byShirt = new Map();
  for (const player of squadPlayers ?? []) {
    if (!byName.has(player.name)) byName.set(player.name, player);
    else byName.set(player.name, null);
    const sameShirt = byShirt.get(player.shirt) ?? [];
    sameShirt.push(player);
    byShirt.set(player.shirt, sameShirt);
  }

  const resolve = (personId) => {
    const entry = listed.get(personId);
    if (!entry || entry.teamId !== unitedId) return null;
    const named = byName.get(entry.name);
    if (named) return named;
    if (named === null) return null;
    const candidates = (byShirt.get(entry.shirt) ?? []).filter(
      (player) => player.shirt > 0,
    );
    return candidates.length === 1 ? candidates[0] : null;
  };

  const records = new Map();
  const intervals = new Map();
  const recordFor = (player, personId) => {
    if (!records.has(player.id)) {
      const listedEntry = listed.get(personId);
      records.set(player.id, {
        id: player.id,
        personId,
        name: player.name,
        position: player.position ?? "",
        positionInfo: listedEntry?.positionInfo ?? "",
        matchPosition: listedEntry?.matchPosition ?? "",
        goals: 0,
        assists: 0,
        ownGoals: 0,
        yellowCards: 0,
        redCards: 0,
        penaltyConceded: null,
        penaltyMissed: 0,
        errorsLeadingToGoal: null,
        minutesOnPitch: 0,
      });
      intervals.set(player.id, []);
    }
    return records.get(player.id);
  };

  // A record exists for every listed squad player, including a substitute
  // who never came on: his minutes are a real zero, not a missing figure.
  for (const list of detail.teamLists) {
    if (list.teamId !== unitedId) continue;
    for (const entry of listedEntries(list)) {
      const player = resolve(entry?.id);
      if (player) recordFor(player, entry.id);
    }
  }

  const openSince = new Map();
  const closeInterval = (playerId, atSecs) => {
    const started = openSince.get(playerId);
    if (started === undefined || atSecs === null) return;
    intervals.get(playerId)?.push([started, atSecs]);
    openSince.delete(playerId);
  };

  for (const entry of (detail.teamLists.find((list) => list.teamId === unitedId)
    ?.lineup ?? [])) {
    const player = resolve(entry?.id);
    if (player) openSince.set(player.id, 0);
  }

  let unmatchedEvents = 0;

  for (const event of detail.events) {
    const type = event?.type;
    // Period markers (PS/PE) are not in KNOWN_TYPES, so they fall out here
    // with every other unknown type: ignored, never interpreted or counted.
    if (!KNOWN_TYPES.has(type)) continue;

    // Nobody named on the event, or named but in neither team list: ours
    // counts as unmatched, the opponents' is not this card's business.
    const personId = event.personId;
    const entry = personId == null ? undefined : listed.get(personId);
    if (!entry) {
      if (event.teamId === unitedId) unmatchedEvents += 1;
      continue;
    }
    if (entry.teamId !== unitedId) continue;

    const player = resolve(personId);
    if (!player) {
      unmatchedEvents += 1;
      continue;
    }
    const record = recordFor(player, personId);
    const secs = secondsOf(event);

    switch (type) {
      case "G":
      case "P":
        record.goals += 1;
        if (type === "G" && event.assistId != null) {
          // resolve() already drops an assister who is unlisted or listed
          // for the other team, so there is nothing extra to check here.
          const assister = resolve(event.assistId);
          if (assister) {
            recordFor(assister, event.assistId).assists += 1;
          } else {
            unmatchedEvents += 1;
          }
        }
        break;
      case "MP":
      case "SP":
        record.penaltyMissed += 1;
        break;
      case "O":
        record.ownGoals += 1;
        break;
      case "B":
        if (event.description === "Y") {
          record.yellowCards += 1;
        } else if (event.description === "R") {
          record.redCards += 1;
          closeInterval(player.id, secs);
        } else if (event.description === "YR") {
          record.yellowCards += 1;
          record.redCards += 1;
          closeInterval(player.id, secs);
        }
        break;
      case "S":
        if (event.description === "ON") {
          if (secs !== null) openSince.set(player.id, secs);
        } else if (event.description === "OFF") {
          closeInterval(player.id, secs);
        }
        break;
    }
  }

  for (const [playerId, started] of openSince) {
    intervals.get(playerId)?.push([started, endSecs]);
  }
  for (const record of records.values()) {
    const totalSecs = (intervals.get(record.id) ?? []).reduce(
      (total, [from, to]) => total + Math.max(0, to - from),
      0,
    );
    record.minutesOnPitch = Math.round(totalSecs / 60);
  }

  const ordered = [];
  for (const list of detail.teamLists) {
    if (list.teamId !== unitedId) continue;
    for (const entry of listedEntries(list)) {
      const player = resolve(entry?.id);
      if (player && records.has(player.id)) {
        ordered.push(records.get(player.id));
        records.delete(player.id);
      }
    }
  }
  ordered.push(...records.values());

  return {
    fixtureId: detail.id ?? meta.id ?? null,
    opponent: atHome ? away.team.name : home.team.name,
    atHome,
    homeTeam: home.team.name,
    awayTeam: away.team.name,
    homeScore,
    awayScore,
    kickoff,
    gameweek,
    unmatchedEvents,
    source: "fixture-events",
    players: ordered,
  };
}
