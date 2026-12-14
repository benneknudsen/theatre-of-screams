import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { copyFacts, fillTemplate } from "./copy-facts.ts";
import { isOffensivePlayer } from "./player-role.ts";
import type { Simulation } from "./simulation.ts";
import {
  CORE_SQUAD_ENTITIES,
  MATCH_FLOP_WEIGHTS,
  SQUAD_ENTITY_KEYS,
  SQUAD_UNAVAILABLE_MESSAGE,
  flopIndexView,
  formatCards,
  formatContributions,
  formatMinutes,
  hasCoreEntities,
  loadSquad,
  matchFlopRanking,
  matchFlopScore,
  squad,
  type MatchBlock,
  type MatchPlayerRecord,
  type SquadData,
  type SquadEntities,
  type SquadPlayer,
} from "./squad.ts";
import { status } from "./status.ts";

const ALL_ENTITIES_OK = Object.fromEntries(
  SQUAD_ENTITY_KEYS.map((key) => [key, "ok"]),
) as SquadEntities;

const NUMERIC_FIELDS = [
  "appearances",
  "minutes",
  "goals",
  "assists",
  "yellowCards",
  "redCards",
  "errorsLeadingToGoal",
  "bigChancesMissed",
  "duelsWon",
] as const;

/** An otherwise healthy set of entity statuses with explicit holes. */
function entities(overrides: Partial<SquadEntities> = {}): SquadEntities {
  return { ...ALL_ENTITIES_OK, ...overrides };
}

function record(overrides: Partial<MatchPlayerRecord> = {}): MatchPlayerRecord {
  return {
    id: 1,
    personId: 101,
    name: "Test Player",
    // The default synthetic player is an attacking midfielder, so the
    // no-contribution minutes term applies unless a test overrides the
    // role explicitly — non-attacking roles are stated, never defaulted.
    position: "Centre Attacking Midfielder",
    goals: 0,
    assists: 0,
    ownGoals: 0,
    yellowCards: 0,
    redCards: 0,
    penaltyConceded: null,
    penaltyMissed: 0,
    errorsLeadingToGoal: null,
    minutesOnPitch: 90,
    ...overrides,
  };
}

function matchBlock(
  players: readonly MatchPlayerRecord[],
  overrides: Partial<MatchBlock> = {},
): MatchBlock {
  return {
    fixtureId: 555,
    opponent: "Opponent FC",
    atHome: false,
    homeTeam: "Opponent FC",
    awayTeam: "Manchester United",
    homeScore: 2,
    awayScore: 1,
    kickoff: 1000,
    gameweek: 15,
    unmatchedEvents: 0,
    source: "fixture-events",
    players: [...players],
    ...overrides,
  };
}

function squadData(
  players: readonly SquadPlayer[],
  entityStatus: SquadEntities,
  match: MatchBlock | null = null,
): SquadData {
  return {
    updatedAt: new Date().toISOString(),
    compSeason: 841,
    teamId: 12,
    players: [...players],
    entities: entityStatus,
    match,
  };
}

test("squad.json records every fetched entity and keeps the core ones healthy", () => {
  assert.ok(squad.players.length >= 15);
  assert.equal(squad.compSeason, 841);
  assert.equal(squad.teamId, 12);
  assert.equal(new Date(squad.updatedAt).toISOString(), squad.updatedAt);

  assert.deepEqual(
    Object.keys(squad.entities ?? {}).sort(),
    [...SQUAD_ENTITY_KEYS].sort(),
    "every fetched entity needs an ok/missing marker",
  );
  for (const key of SQUAD_ENTITY_KEYS) {
    assert.ok(
      squad.entities?.[key] === "ok" || squad.entities?.[key] === "missing",
      `${key} must be ok or missing`,
    );
  }
  for (const key of CORE_SQUAD_ENTITIES) {
    assert.equal(
      squad.entities?.[key],
      "ok",
      `${key} is a core entity and must be ok in the committed file`,
    );
  }

  for (const player of squad.players) {
    assert.ok(player.appearances > 0, `${player.name} has no appearances`);

    for (const field of NUMERIC_FIELDS) {
      assert.equal(
        typeof player[field],
        "number",
        `${player.name}.${field} must be a number`,
      );
    }
  }

  for (let index = 1; index < squad.players.length; index += 1) {
    const previous = squad.players[index - 1];
    const current = squad.players[index];

    assert.ok(
      previous.appearances > current.appearances ||
        (previous.appearances === current.appearances &&
          previous.name.localeCompare(current.name, "en") <= 0),
      `${previous.name} must sort before ${current.name}`,
    );
  }
});

test("the committed match block is whole and joins every record to its squad row", () => {
  const match = squad.match;

  assert.ok(match, "squad.json must carry the latest-match block");
  assert.equal(match.source, "fixture-events");
  assert.equal(typeof match.fixtureId, "number");
  assert.equal(typeof match.unmatchedEvents, "number");
  assert.ok(
    match.unmatchedEvents >= 0,
    "unmatchedEvents is a visible count in the data, never a guess",
  );
  assert.ok(match.players.length > 0, "the match block lists its players");

  const personIds = new Set<number>();
  let joined = 0;

  for (const player of match.players) {
    const row = squad.players.find((entry) => entry.id === player.id);
    assert.ok(row, `${player.name} (personId ${player.personId}) has no squad row`);
    assert.equal(
      row.name,
      player.name,
      `personId ${player.personId} must resolve to the squad row it names`,
    );
    assert.equal(
      player.position,
      row.position,
      `${player.name}'s record must carry his squad row's position`,
    );
    assert.equal(
      typeof player.positionInfo,
      "string",
      `${player.name}'s record must carry this match's lineup positionInfo`,
    );
    assert.equal(
      typeof player.matchPosition,
      "string",
      `${player.name}'s record must carry this match's lineup matchPosition`,
    );
    assert.ok(!personIds.has(player.personId), `personId ${player.personId} repeats`);
    personIds.add(player.personId);
    if (player.personId !== player.id) joined += 1;

    assert.equal(player.penaltyConceded, null, `${player.name}: no conceder in the feed`);
    assert.equal(player.errorsLeadingToGoal, null, `${player.name}: no per-match error`);
    for (const field of [
      "goals",
      "assists",
      "ownGoals",
      "yellowCards",
      "redCards",
      "penaltyMissed",
      "minutesOnPitch",
    ] as const) {
      assert.equal(
        typeof player[field],
        "number",
        `${player.name}.${field} must be a number`,
      );
      assert.ok(player[field] >= 0, `${player.name}.${field} cannot be negative`);
    }
    if (player.goals > 0 || player.assists > 0) {
      assert.ok(player.minutesOnPitch > 0, `${player.name} acted without minutes`);
    }
  }

  assert.ok(
    joined >= 3,
    "the personId -> name -> squad-row join must be provable for several players",
  );
});

function assertRanked(ranking: readonly MatchPlayerRecord[]): void {
  for (let index = 1; index < ranking.length; index += 1) {
    const previous = ranking[index - 1];
    const current = ranking[index];
    const previousScore = matchFlopScore(previous);
    const currentScore = matchFlopScore(current);

    assert.ok(previousScore >= currentScore, "scores must not increase down the list");

    if (previousScore !== currentScore) continue;

    assert.ok(
      previous.minutesOnPitch >= current.minutesOnPitch,
      "equal scores must sort minutes descending",
    );
    if (previous.minutesOnPitch !== current.minutesOnPitch) continue;

    assert.ok(
      previous.name.localeCompare(current.name, "en") <= 0,
      "full ties must sort name ascending",
    );
  }
}

test("one weight table prices a match: red 12, own goal 10, missed penalty 6, error 6, penalty conceded 5, yellow 2, goal -6, assist -4, plus 2 per 90 minutes without a goal contribution", () => {
  assert.deepEqual(MATCH_FLOP_WEIGHTS, {
    redCards: 12,
    ownGoals: 10,
    penaltyMissed: 6,
    errorsLeadingToGoal: 6,
    penaltyConceded: 5,
    yellowCards: 2,
    goals: -6,
    assists: -4,
    minutesWithoutGoalContributionPer90: 2,
  });

  // All five are attackers (the helper's default role) on the pitch for
  // 90 minutes with no goal contribution except the scorer, so each but
  // him also carries the full +2 no-contribution term: 12+2, 10+2, 6+2,
  // 2+2, and -6+2 with no term.
  const sentOff = record({ id: 1, redCards: 1 });
  const ownGoal = record({ id: 2, ownGoals: 1 });
  const missedPenalty = record({ id: 3, penaltyMissed: 1 });
  const booked = record({ id: 4, yellowCards: 1 });
  const scorer = record({ id: 5, yellowCards: 1, goals: 1 });

  assert.equal(matchFlopScore(sentOff), 14);
  assert.equal(matchFlopScore(ownGoal), 12);
  assert.equal(matchFlopScore(missedPenalty), 8);
  assert.equal(matchFlopScore(booked), 4);
  assert.equal(
    matchFlopScore(scorer),
    -4,
    "a goal outweighs the booking, and a contributor is charged no minutes",
  );

  const ranking = matchFlopRanking([
    booked,
    scorer,
    ownGoal,
    missedPenalty,
    sentOff,
  ]);

  assert.deepEqual(
    ranking.map((entry) => entry.id),
    [1, 2, 3, 4],
    "only positive blame is ranked, worst first — the scorer on -4 stays off, however few rows that leaves",
  );
  assertRanked(ranking);
});

test("goalkeepers get no no-contribution term: 90 goalless minutes score 0 for a keeper, 2 for an outfielder (AC2)", () => {
  const keeper = record({
    id: 1,
    name: "Alpha Keeper",
    position: "Goalkeeper",
    minutesOnPitch: 90,
  });
  const outfielder = record({
    id: 2,
    name: "Charlie Outfielder",
    minutesOnPitch: 90,
  });
  const halfShift = record({
    id: 3,
    name: "Delta Outfielder",
    minutesOnPitch: 45,
  });

  assert.equal(matchFlopScore(keeper), 0);
  assert.equal(matchFlopScore(outfielder), 2);
  assert.equal(matchFlopScore(halfShift), 1, "45 minutes charge half the term");

  // A keeper can still reach the list on events alone, with no term added.
  const bookedKeeper = record({
    id: 4,
    name: "Bravo Keeper",
    position: "Goalkeeper",
    yellowCards: 1,
    minutesOnPitch: 90,
  });
  assert.equal(matchFlopScore(bookedKeeper), 2, "the booking weighs, the shift does not");

  assert.deepEqual(
    matchFlopRanking([keeper, outfielder, bookedKeeper]).map(
      (entry) => entry.id,
    ),
    [4, 2],
    "the goalless keeper stays off the list; the booked keeper and the outfielder tie at 2, name ascending",
  );
});

test("AC2: an attacker with 90 minutes and no production scores +2", () => {
  for (const position of [
    "Centre Forward",
    "Centre Striker",
    "Right Winger",
    "Left/Centre/Right Attacking Midfielder",
  ]) {
    assert.equal(
      matchFlopScore(record({ position, minutesOnPitch: 90 })),
      2,
      `${position}: 90 scoreless minutes carry the full term`,
    );
  }
});

test("AC2: a central defender with 90 minutes and no production scores 0", () => {
  for (const position of [
    "Centre Central Defender",
    "Central Defender",
    "Left Full Back",
    "Defensive Midfielder",
    "Central Midfielder",
  ]) {
    assert.equal(
      matchFlopScore(record({ position, minutesOnPitch: 90 })),
      0,
      `${position}: no minutes term for a non-attacking role`,
    );
  }
});

test("AC2: a goalkeeper with 90 minutes scores 0", () => {
  assert.equal(
    matchFlopScore(
      record({ position: "Goalkeeper", minutesOnPitch: 90 }),
    ),
    0,
  );
});

test("AC2: an unknown position with 90 minutes scores 0", () => {
  for (const position of ["", "Utility Player"]) {
    assert.equal(
      matchFlopScore(record({ position, minutesOnPitch: 90 })),
      0,
      `${JSON.stringify(position)}: unknown is never attacking`,
    );
  }
});

test("the lineup role decides the minutes term, not the squad row's label", () => {
  assert.equal(
    matchFlopScore(
      record({
        position: "Centre Central Defender",
        positionInfo: "Right Winger",
        matchPosition: "M",
        minutesOnPitch: 90,
      }),
    ),
    2,
    "listed as a winger in this match, charged as one",
  );
  assert.equal(
    matchFlopScore(
      record({
        position: "Right Winger",
        positionInfo: "Left Full Back",
        matchPosition: "D",
        minutesOnPitch: 90,
      }),
    ),
    0,
    "listed as a full back in this match, not charged",
  );
  assert.equal(
    matchFlopScore(
      record({
        position: "Central Midfielder",
        matchPosition: "Centre Forward",
        minutesOnPitch: 90,
      }),
    ),
    2,
    "a descriptive matchPosition label decides when no lineup positionInfo carried",
  );
});

test("AC3: a booked central defender ties a 90-minute attacker on blame and beats him on minutes", () => {
  const defender = record({
    id: 1,
    name: "Booked Defender",
    position: "Centre Central Defender",
    yellowCards: 1,
    minutesOnPitch: 97,
  });
  const attacker = record({
    id: 2,
    name: "Quiet Attacker",
    position: "Centre Forward",
    minutesOnPitch: 90,
  });
  const zeroNet = record({
    id: 3,
    name: "Assister Booked Twice",
    position: "Right Winger",
    assists: 1,
    yellowCards: 2,
    minutesOnPitch: 90,
  });

  assert.equal(matchFlopScore(defender), 2, "the booking, and no minutes term");
  assert.equal(matchFlopScore(attacker), 2, "the minutes term, and no events");
  assert.equal(matchFlopScore(zeroNet), 0, "-4 for the assist, +4 for two bookings");

  const ranking = matchFlopRanking([zeroNet, attacker, defender]);
  assert.deepEqual(
    ranking.map((entry) => entry.id),
    [1, 2],
    "equal blame: the defender's extra minutes put him first; the player on 0 is not ranked at all",
  );
  assertRanked(ranking);
});

test("AC4: the ranking is deterministic — same data, same shown rows, same order, twice", () => {
  const match = squad.match;
  assert.ok(match);

  const first = matchFlopRanking(match.players).slice(0, 6);
  const second = matchFlopRanking([...match.players].reverse()).slice(0, 6);
  const third = matchFlopRanking(match.players).slice(0, 6);

  assert.deepEqual(second, first, "input order cannot move the ranking");
  assert.deepEqual(third, first, "a second run over the same data is identical");
  assert.deepEqual(
    first.map((player) => player.id),
    third.map((player) => player.id),
  );
});

test("a red card still beats a full no-contribution shift (AC3)", () => {
  assert.ok(
    MATCH_FLOP_WEIGHTS.redCards >
      MATCH_FLOP_WEIGHTS.minutesWithoutGoalContributionPer90,
    "the red-card weight alone outweighs a whole match of minutes",
  );

  const sentOffKeeper = record({
    id: 1,
    position: "Goalkeeper",
    redCards: 1,
    minutesOnPitch: 90,
  });
  const sentOff = record({ id: 2, name: "Sent Off", redCards: 1 });
  const guardOnly = record({ id: 3, name: "Guard Only" });

  assert.equal(matchFlopScore(sentOffKeeper), 12, "events alone, no term");
  assert.equal(matchFlopScore(sentOff), 14);
  assert.equal(matchFlopScore(guardOnly), 2);
  assert.deepEqual(
    matchFlopRanking([guardOnly, sentOff]).map((entry) => entry.id),
    [2, 3],
    "the dismissal outranks ninety minutes without a contribution",
  );
});

test("matchFlopRanking sorts by score, then minutes on the pitch, then name", () => {
  // All four ranked players tie on blame at 4, reached different ways: a
  // booked-twice centre back over 97 minutes (events alone), the same
  // booking over the same 90 minutes for two attackers (booking plus the
  // minutes term, so the name decides between them), and a booked-twice
  // centre back over only 45 minutes. Minutes desc therefore puts the
  // Zulu-named defender first and the early-named short shift last, even
  // though the name alone would reverse both. A booked scorer on -4 and
  // a booked player who never came on are not ranked at all.
  const zuluDefender = record({
    id: 1,
    name: "Zulu Defender",
    position: "Centre Central Defender",
    yellowCards: 2,
    minutesOnPitch: 97,
  });
  const alphaShort = record({
    id: 2,
    name: "Alpha Short",
    position: "Centre Central Defender",
    yellowCards: 2,
    minutesOnPitch: 45,
  });
  const alphaBooked = record({ id: 3, name: "Alpha Booked", yellowCards: 1, minutesOnPitch: 90 });
  const betaBooked = record({ id: 4, name: "Beta Booked", yellowCards: 1, minutesOnPitch: 90 });
  const scorer = record({ id: 6, name: "Booked Scorer", yellowCards: 1, goals: 1, minutesOnPitch: 90 });
  const unused = record({ id: 5, name: "Unused Sub", yellowCards: 1, minutesOnPitch: 0 });

  for (const tied of [zuluDefender, alphaShort, alphaBooked, betaBooked]) {
    assert.equal(matchFlopScore(tied), 4, `${tied.name} ties on blame`);
  }
  assert.equal(matchFlopScore(scorer), -4);

  const ranking = matchFlopRanking([
    scorer,
    unused,
    betaBooked,
    alphaShort,
    alphaBooked,
    zuluDefender,
  ]);

  assert.deepEqual(
    ranking.map((entry) => entry.id),
    [1, 3, 4, 2],
    "score desc, minutes desc, name asc — positive blame only, and nobody who never came on",
  );
  assertRanked(ranking);
});

test("the committed match ranks only positive blame, worst first — five shown rows, the scorer off the list (AC1)", () => {
  const match = squad.match;
  assert.ok(match);

  const ranking = matchFlopRanking(match.players);
  const rankedIds = new Set(ranking.map((entry) => entry.id));

  // Positive blame is the entry requirement for every role: scoreless
  // attackers are in on the minutes term, the clean defenders and keeper
  // on 0 are out, and the attacking scorer and assister below zero are
  // out with them.
  for (const player of match.players) {
    if (player.minutesOnPitch === 0) {
      assert.ok(!rankedIds.has(player.id), `${player.name} never came on`);
    } else {
      assert.equal(
        rankedIds.has(player.id),
        matchFlopScore(player) > 0,
        `${player.name} is ranked exactly when his blame is positive`,
      );
    }
  }

  const mbeumo = match.players.find(
    (player) => player.name === "Bryan Mbeumo",
  );
  assert.ok(mbeumo, "the committed match carries Mbeumo's record");
  assert.ok(
    isOffensivePlayer(mbeumo),
    "Mbeumo played in an attacking role, so being offensive is not what keeps him off",
  );
  assert.equal(
    matchFlopScore(mbeumo),
    -4,
    "goal -6 plus booking +2, and a contributor earns no minutes term",
  );
  assert.ok(!rankedIds.has(mbeumo.id), "the match's scorer is not a flop row");

  const shown = ranking.slice(0, 6);
  assert.deepEqual(
    shown.map((player) => player.name),
    [
      "Bruno Fernandes",
      "Mason Mount",
      "Joshua Zirkzee",
      "Shea Lacey",
      "Amad Diallo",
    ],
    "the Palace card shows these five, worst first",
  );
  assert.deepEqual(
    shown.map((player) => matchFlopScore(player)),
    [194 / 90, 194 / 90, 1, 50 / 90, 20 / 90],
    "blame per shown player: the two 97-minute attackers, then 45, 25 and 10 goalless minutes",
  );
  for (const player of shown) {
    assert.ok(
      matchFlopScore(player) > 0,
      `${player.name} reached the card on positive blame, not to fill a row`,
    );
  }

  assertRanked(ranking);
  assert.equal(shown.length, 5, "five positive-blame players — rows are not padded to six");

  const view = flopIndexView(squad);
  assert.equal(view.status, "available");
  if (view.status === "available") {
    assert.deepEqual(
      view.flops.slice(0, 6).map((entry) => entry.id),
      shown.map((player) => player.id),
      "the view carries the same five rows the card shows",
    );
  }
});

test("mutating season figures cannot move the match score (AC5)", () => {
  const base = record({ id: 7, yellowCards: 1 });
  const seasonRow = squad.players[0];
  assert.ok(seasonRow);

  const before = matchFlopScore(base);
  const mutatedSeason = {
    ...seasonRow,
    bigChancesMissed: seasonRow.bigChancesMissed + 99,
    redCards: seasonRow.redCards + 9,
  };
  assert.ok(mutatedSeason.bigChancesMissed > seasonRow.bigChancesMissed);
  assert.ok(mutatedSeason.redCards > seasonRow.redCards);

  const after = matchFlopScore({ ...base, id: mutatedSeason.id });
  assert.equal(after, before);

  const block = matchBlock([base]);
  const healthy = squadData(squad.players, entities(), block);
  const mutated = squadData(
    squad.players.map((player) =>
      player.id === mutatedSeason.id ? mutatedSeason : player,
    ),
    entities(),
    block,
  );
  assert.deepEqual(flopIndexView(healthy), flopIndexView(mutated));

  const source = readFileSync(new URL("./squad.ts", import.meta.url), "utf8");
  const scoreBody = source.slice(source.indexOf("export function matchFlopScore"));
  assert.doesNotMatch(
    scoreBody.slice(0, scoreBody.indexOf("export function matchFlopRanking")),
    /bigChancesMissed/,
    "the match score must never read a season field",
  );
});

test("a missing or partial match block hides behind the unavailable message", () => {
  const unavailable = {
    status: "unavailable",
    message: "Player figures are unavailable until the next refresh.",
  } as const;

  assert.deepEqual(flopIndexView({ match: null }), unavailable);
  assert.deepEqual(flopIndexView({ match: undefined }), unavailable);
  assert.deepEqual(
    flopIndexView({ match: { ...matchBlock([record()]), source: "season-stats" } }),
    unavailable,
    "a block from any other source is not this match's events",
  );
  assert.equal(SQUAD_UNAVAILABLE_MESSAGE, unavailable.message);

  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /view\.status === "unavailable"/);
  assert.match(source, /view\.message/);
  assert.match(source, /bento-card/);
  assert.match(source, /type-mono/);
  assert.match(source, /text-ink-secondary/);
});

test("the empty state fires when no player carries positive blame (AC4)", () => {
  const blank = matchBlock([]);

  assert.deepEqual(flopIndexView({ match: blank }), {
    status: "empty",
    match: blank,
    flops: [],
  });

  // A played match whose every score is at or below zero is empty too:
  // the scorer and the assister are not the least-bad flops, they are
  // simply not on the list. That is a conclusion, not a missing match.
  const lowOnly = matchBlock([
    record({ id: 1, name: "Scorer", goals: 1 }),
    record({ id: 2, name: "Assister", assists: 1 }),
  ]);
  assert.deepEqual(
    matchFlopRanking(lowOnly.players),
    [],
    "no negative or zero score is ranked to fill the card",
  );
  assert.deepEqual(flopIndexView({ match: lowOnly }), {
    status: "empty",
    match: lowOnly,
    flops: [],
  });

  // The default synthetic attacker with a goalless 90 minutes carries the
  // minutes term and is positive, so his match is ranked, not empty.
  const clean = matchBlock([record({ id: 3, name: "Clean Shift" })]);
  assert.equal(
    flopIndexView({ match: clean }).status,
    "available",
    "a goalless attacking 90 minutes is positive blame, ranked not emptiness",
  );

  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /view\.status === "empty"/);
  assert.match(source, /copy\.flopIndex\.empty/);
  assert.match(source, /fillTemplate\(copy\.flopIndex\.heading/);
  assert.match(source, /fillTemplate\(copy\.flopIndex\.footnote/);
});

test("AC2: a match where every offensive player scored or assisted gives the empty state with the honest sentence, not negative scores", () => {
  // Every attacking player contributed, so none carries the minutes term
  // and each sits below zero even with a booking; the defender and the
  // keeper are clean on 0. Nobody is positive, so the card is empty.
  const match = matchBlock([
    record({ id: 1, name: "Scorer", goals: 1 }),
    record({ id: 2, name: "Assister", assists: 1 }),
    record({ id: 3, name: "Booked Scorer", goals: 1, yellowCards: 1 }),
    record({
      id: 4,
      name: "Clean Defender",
      position: "Centre Central Defender",
    }),
    record({ id: 5, name: "Clean Keeper", position: "Goalkeeper" }),
  ]);

  for (const player of match.players) {
    assert.ok(
      matchFlopScore(player) <= 0,
      `${player.name} carries no positive blame`,
    );
    if (isOffensivePlayer(player)) {
      assert.ok(
        player.goals > 0 || player.assists > 0,
        `${player.name} is an offensive player with a goal or an assist`,
      );
    }
  }

  assert.deepEqual(matchFlopRanking(match.players), []);
  const view = flopIndexView({ match });
  assert.deepEqual(view, { status: "empty", match, flops: [] });

  const simulationStub = {
    model: { runs: 10000 },
    snapshots: {
      previous: { relegationProbability: 37.8 },
      current: { relegationProbability: 37.7 },
    },
    delta: -0.1,
  } as unknown as Simulation;

  const en = JSON.parse(
    readFileSync(new URL("../../docs/design/copy.en.json", import.meta.url), "utf8"),
  ) as { flopIndex: Record<string, string> };
  const da = JSON.parse(
    readFileSync(new URL("../../docs/design/copy.da.json", import.meta.url), "utf8"),
  ) as { flopIndex: Record<string, string> };

  const enEmpty = fillTemplate(
    en.flopIndex.empty,
    copyFacts(status, simulationStub, "en-GB", match),
  );
  assert.match(enEmpty, /gave no flop score/, "the empty sentence says so");
  assert.match(enEmpty, /positive blame/);
  assert.ok(!enEmpty.includes("{{"), enEmpty);
  assert.doesNotMatch(enEmpty, /\d/, "no hand-written number in the empty sentence");

  const daEmpty = fillTemplate(
    da.flopIndex.empty,
    copyFacts(status, simulationStub, "da-DK", match),
  );
  assert.match(daEmpty, /gav ingen flop-score/, "the Danish empty sentence says so");
  assert.match(daEmpty, /positiv blame/);
  assert.ok(!daEmpty.includes("{{"), daEmpty);
  assert.doesNotMatch(daEmpty, /\d/, "no hand-written number in the Danish empty sentence");

  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /view\.status === "empty"/);
  assert.match(source, /copy\.flopIndex\.empty/);
});

test("AC3: seven players with positive blame show six rows and the seventh is not shown", () => {
  // Seven attackers on 90 minutes with strictly falling blame: dismissal,
  // own goal, missed penalty, conceded penalty, two bookings, one
  // booking, and the minutes term alone.
  const players = [
    record({ id: 1, name: "First Worst", redCards: 1 }),
    record({ id: 2, name: "Second Worst", ownGoals: 1 }),
    record({ id: 3, name: "Third Worst", penaltyMissed: 1 }),
    record({ id: 4, name: "Fourth Worst", penaltyConceded: 1 }),
    record({ id: 5, name: "Fifth Worst", yellowCards: 2 }),
    record({ id: 6, name: "Sixth Worst", yellowCards: 1 }),
    record({ id: 7, name: "Seventh Worst" }),
  ];

  assert.deepEqual(
    players.map((player) => matchFlopScore(player)),
    [14, 12, 8, 7, 6, 4, 2],
    "all seven carry positive blame, worst first",
  );

  const match = matchBlock(players);
  const ranking = matchFlopRanking(match.players);
  assert.deepEqual(
    ranking.map((entry) => entry.id),
    [1, 2, 3, 4, 5, 6, 7],
    "the ranking itself keeps every positive-blame player",
  );

  const view = flopIndexView({ match });
  assert.equal(view.status, "available");
  const shown = view.status === "available" ? view.flops.slice(0, 6) : [];
  assert.equal(shown.length, 6, "the card shows six rows");
  assert.deepEqual(
    shown.map((entry) => entry.id),
    [1, 2, 3, 4, 5, 6],
  );
  assert.ok(
    !shown.some((entry) => entry.id === 7),
    "the seventh player is not shown however positive he is",
  );
  assertRanked(shown);

  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /view\.flops\.slice\(0, 6\)/,
    "the six-row cap lives in the component that renders the rows",
  );
});

test("the heading names the match and the footnote states its basis (AC3)", () => {
  const match = squad.match;
  assert.ok(match);

  const simulationStub = {
    model: { runs: 10000 },
    snapshots: {
      previous: { relegationProbability: 37.8 },
      current: { relegationProbability: 37.7 },
    },
    delta: -0.1,
  } as unknown as Simulation;
  const facts = copyFacts(status, simulationStub, "en-GB", match);
  const en = JSON.parse(
    readFileSync(new URL("../../docs/design/copy.en.json", import.meta.url), "utf8"),
  ) as { flopIndex: Record<string, string> };

  const heading = fillTemplate(en.flopIndex.heading, facts);
  assert.equal(
    heading,
    `Matchday ${match.gameweek} · ${match.homeTeam} ${match.homeScore}–${match.awayScore} ${match.awayTeam}`,
  );
  assert.ok(!heading.includes("{{"), heading);

  const footnote = fillTemplate(en.flopIndex.footnote, facts);
  assert.match(footnote, /this match's events/);
  assert.match(
    footnote,
    /time on the pitch without a goal contribution/,
    "the footnote names the no-contribution term",
  );
  assert.match(
    footnote,
    /counts only for attacking roles/,
    "the footnote restricts the minutes term to attacking roles",
  );
  assert.match(footnote, /cards/);
  assert.match(footnote, /own goals/);
  assert.match(footnote, /penalties/);
  assert.match(
    footnote,
    /count for every player/,
    "the footnote states that cards, own goals and penalties count for everyone",
  );
  assert.match(footnote, /substitutions/);
  assert.match(footnote, /no per-match ratings/);
  assert.ok(
    footnote.includes(String(match.unmatchedEvents)),
    "the footnote states the unresolved-events count from the data",
  );
  assert.ok(!footnote.includes("{{"), footnote);

  const da = JSON.parse(
    readFileSync(new URL("../../docs/design/copy.da.json", import.meta.url), "utf8"),
  ) as { flopIndex: Record<string, string> };

  const danishFootnote = fillTemplate(da.flopIndex.footnote, facts);
  assert.match(danishFootnote, /spilletid uden målbidrag/);
  assert.match(
    danishFootnote,
    /tælles kun for offensive roller/,
    "the Danish footnote restricts the minutes term to attacking roles",
  );
  assert.match(danishFootnote, /kort, selvmål og straffespark/);
  assert.match(
    danishFootnote,
    /gælder alle spillere/,
    "the Danish footnote states that cards, own goals and penalties count for everyone",
  );
  assert.match(danishFootnote, /ingen vurderinger pr\. kamp/);
  assert.ok(!danishFootnote.includes("{{"), danishFootnote);
  assert.ok(
    !fillTemplate(da.flopIndex.heading, facts).includes("{{"),
    "the Danish heading resolves whole",
  );

  for (const [locale, copyFile] of [
    ["en", en.flopIndex],
    ["da", da.flopIndex],
  ] as const) {
    for (const [key, value] of Object.entries(copyFile)) {
      assert.doesNotMatch(
        value,
        /\d/,
        `${locale} flopIndex.${key} carries no hand-written number`,
      );
    }
  }
});

test("formatMinutes, formatContributions and formatCards read the match record", () => {
  assert.equal(formatMinutes(1089), "1,089'");
  assert.equal(formatMinutes(0), "0'");
  assert.equal(formatMinutes(97), "97'");

  assert.equal(formatContributions({ goals: 0, assists: 1 }), "0 G · 1 A");
  assert.equal(formatContributions({ goals: 3, assists: 2 }), "3 G · 2 A");

  assert.equal(formatCards({ yellowCards: 2, redCards: 1 }), "2 Y · 1 R");
  assert.equal(formatCards({ yellowCards: 0, redCards: 0 }), "0 Y · 0 R");
});

test("a corrupted squad file is tolerated and ranks nothing", () => {
  const directory = mkdtempSync(join(tmpdir(), "theatre-of-screams-squad-"));
  const file = join(directory, "squad.json");
  writeFileSync(file, '{"players": [');

  try {
    const loaded = loadSquad(readFileSync(file, "utf8"));

    assert.deepEqual(loaded.players, []);
    assert.equal(loaded.match, null);
    assert.equal(hasCoreEntities(loaded.entities), false);
    assert.deepEqual(flopIndexView(loaded), {
      status: "unavailable",
      message: SQUAD_UNAVAILABLE_MESSAGE,
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a partial match block in the file reads as no match at all", () => {
  const partial = JSON.stringify({
    updatedAt: new Date().toISOString(),
    compSeason: 841,
    teamId: 12,
    players: [],
    match: { source: "fixture-events", fixtureId: 1 },
  });

  const loaded = loadSquad(partial);

  assert.equal(loaded.match, null);
  assert.deepEqual(flopIndexView(loaded), {
    status: "unavailable",
    message: SQUAD_UNAVAILABLE_MESSAGE,
  });

  // A whole-looking block whose records carry no position cannot tell a
  // goalkeeper from an outfielder, so it is partial too.
  const player = record() as Partial<MatchPlayerRecord>;
  delete player.position;
  const noPosition = JSON.stringify({
    updatedAt: new Date().toISOString(),
    compSeason: 841,
    teamId: 12,
    players: [],
    match: matchBlock([player as MatchPlayerRecord]),
  });

  assert.equal(loadSquad(noPosition).match, null);
});

test("the component carries no season columns and no hand-written flop copy", () => {
  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /Apps/);
  assert.doesNotMatch(source, /Season/);
  assert.doesNotMatch(source, /appearances/);
  assert.doesNotMatch(source, /Dismissed eight minutes/);
  assert.doesNotMatch(source, /disaster/i);
  assert.doesNotMatch(source, /FLOPS/);
});

test("the refresh workflow gates the data before it is committed", () => {
  const workflow = readFileSync(
    new URL("../../.github/workflows/refresh-data.yml", import.meta.url),
    "utf8",
  );
  const simulate = workflow.indexOf("npm run simulate");
  const check = workflow.indexOf("npm run check");
  const commit = workflow.indexOf("git commit");

  assert.ok(simulate >= 0, "the workflow must rebuild from the feed");
  assert.ok(
    check > simulate,
    "npm run check must run after the simulation produced the files",
  );
  assert.ok(commit > check, "the gate must finish before anything is committed");
  assert.match(
    workflow,
    /git diff --quiet -- src\/data/,
    "the existing diff guard must stay in place",
  );
});

test("the squad temp file cannot be committed from src/data", () => {
  const script = readFileSync(
    new URL("../../scripts/simulate-season.mjs", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(
    script,
    /\$\{path\}\.tmp/,
    "the temp file must not sit next to the data file inside src/data",
  );
  assert.match(script, /\.cache/, "the temp file belongs in the ignored cache");
  assert.match(script, /renameSync/);

  const gitignore = readFileSync(
    new URL("../../.gitignore", import.meta.url),
    "utf8",
  );
  assert.match(gitignore, /^\.cache$/m, "the temp directory must stay ignored");
});

test("the squad test is part of npm run check", () => {
  const packageJson = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  ) as { scripts: Record<string, string> };

  assert.equal(
    packageJson.scripts["test:squad"],
    "node --test --experimental-strip-types src/lib/squad.test.ts",
  );
  assert.match(packageJson.scripts.check, /npm run test:squad/);
  assert.match(packageJson.scripts.check, /npm run test:match/);
  assert.equal(
    packageJson.scripts["test:roles"],
    "node --test --experimental-strip-types src/lib/player-role.test.ts",
  );
  assert.match(packageJson.scripts.check, /npm run test:roles/);
});
