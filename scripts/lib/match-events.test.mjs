import assert from "node:assert/strict";
import test from "node:test";

import { buildMatchBlock, latestCompletedFixture } from "./match-events.mjs";

/**
 * Explicit synthetic fixtures only: the detail payloads below are shaped
 * like the feed's own (teamLists with person ids, clock-seconds events),
 * never copied from a committed match, so the next finished round cannot
 * break this suite.
 */

const UNITED = 12;

function squadPlayer(overrides = {}) {
  return {
    id: 9001,
    name: "Test Player",
    shirt: 9,
    position: "Striker",
    nation: "England",
    ageYears: 25,
    appearances: 10,
    minutes: 900,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    errorsLeadingToGoal: 0,
    bigChancesMissed: 0,
    duelsWon: 0,
    ...overrides,
  };
}

const SQUAD = [
  squadPlayer({ id: 101, name: "Alpha Striker", shirt: 9 }),
  squadPlayer({ id: 102, name: "Bravo Winger", shirt: 7 }),
  squadPlayer({ id: 103, name: "Charlie Back", shirt: 3 }),
  squadPlayer({ id: 104, name: "Delta Midfielder", shirt: 8 }),
  squadPlayer({ id: 105, name: "Echo Keeper", shirt: 1, position: "Goalkeeper" }),
  squadPlayer({ id: 106, name: "Foxtrot Sub", shirt: 20 }),
  squadPlayer({ id: 107, name: "Golf Bench", shirt: 30 }),
];

function listedPlayer(
  id,
  name,
  shirt,
  { positionInfo = "", matchPosition = "" } = {},
) {
  return {
    id,
    name: { display: name },
    matchShirtNumber: shirt,
    matchPosition,
    info: { shirtNum: shirt, positionInfo },
  };
}

function detail(overrides = {}) {
  return {
    id: 555,
    gameweek: { gameweek: 15 },
    kickoff: { millis: 1000 },
    teams: [
      { team: { id: 6, name: "Opponent FC" }, score: 2 },
      { team: { id: UNITED, name: "Manchester United" }, score: 1 },
    ],
    teamLists: [
      {
        teamId: 6,
        lineup: [listedPlayer(801, "Opp One", 10)],
        substitutes: [],
      },
      {
        teamId: UNITED,
        lineup: [
          listedPlayer(66360, "Alpha Striker", 9, {
            positionInfo: "Centre Striker",
            matchPosition: "F",
          }),
          listedPlayer(201, "Bravo Winger", 7, {
            positionInfo: "Right Winger",
            matchPosition: "M",
          }),
          listedPlayer(202, "Charlie Back", 3, {
            positionInfo: "Left Full Back",
            matchPosition: "D",
          }),
          listedPlayer(203, "Delta Midfielder", 8, {
            positionInfo: "Central Midfielder",
            matchPosition: "M",
          }),
          listedPlayer(204, "Echo Keeper", 1, {
            positionInfo: "Goalkeeper",
            matchPosition: "G",
          }),
        ],
        substitutes: [
          listedPlayer(205, "Foxtrot Sub", 20),
          listedPlayer(206, "Golf Bench", 30),
          // In the matchday list but never in the player-stats feed.
          listedPlayer(207, "Hotel Unknown", 31),
        ],
      },
    ],
    events: [
      { type: "PS", phase: "1", clock: { secs: 0 } },
      // Alpha scores, Bravo assists (personId -> name -> squad row).
      {
        type: "G",
        description: "G",
        personId: 66360,
        assistId: 201,
        teamId: UNITED,
        clock: { secs: 600 },
      },
      // Opponent goal: not a United event, never counted.
      {
        type: "G",
        description: "G",
        personId: 801,
        teamId: 6,
        clock: { secs: 1200 },
      },
      {
        type: "B",
        description: "Y",
        personId: 202,
        teamId: UNITED,
        clock: { secs: 1500 },
      },
      // Charlie puts through his own net: personId is the scorer of the
      // own goal, teamId is the credited (opponent) team.
      {
        type: "O",
        description: "O",
        personId: 202,
        teamId: 6,
        clock: { secs: 1800 },
      },
      {
        type: "MP",
        description: "MP",
        personId: 201,
        teamId: UNITED,
        clock: { secs: 2400 },
      },
      {
        type: "SP",
        description: "SP",
        personId: 203,
        teamId: UNITED,
        clock: { secs: 3000 },
      },
      // Bravo is replaced by Foxtrot at 70'.
      {
        type: "S",
        description: "OFF",
        personId: 201,
        teamId: UNITED,
        clock: { secs: 4200 },
      },
      {
        type: "S",
        description: "ON",
        personId: 205,
        teamId: UNITED,
        clock: { secs: 4200 },
      },
      // A booking with nobody named: ours, and unresolvable.
      { type: "B", description: "Y", teamId: UNITED, clock: { secs: 4500 } },
      // An unknown type is ignored, not interpreted and not counted.
      {
        type: "ZZ",
        description: "ZZ",
        personId: 66360,
        teamId: UNITED,
        clock: { secs: 4600 },
      },
      // Delta is sent off at 85' (second yellow): minutes stop there.
      {
        type: "B",
        description: "YR",
        personId: 203,
        teamId: UNITED,
        clock: { secs: 5100 },
      },
      // Hotel Unknown comes on but has no squad row: counted, dropped.
      {
        type: "S",
        description: "ON",
        personId: 207,
        teamId: UNITED,
        clock: { secs: 5400 },
      },
      { type: "PE", phase: "2", clock: { secs: 5400 } },
    ],
    ...overrides,
  };
}

test("buildMatchBlock joins personId -> display name -> squad row and derives the match", () => {
  const block = buildMatchBlock(detail(), SQUAD, UNITED);

  assert.equal(block.fixtureId, 555);
  assert.equal(block.source, "fixture-events");
  assert.equal(block.opponent, "Opponent FC");
  assert.equal(block.atHome, false);
  assert.equal(block.homeTeam, "Opponent FC");
  assert.equal(block.awayTeam, "Manchester United");
  assert.equal(block.homeScore, 2);
  assert.equal(block.awayScore, 1);
  assert.equal(block.gameweek, 15);

  const bySquadId = new Map(block.players.map((player) => [player.id, player]));

  // The join proof: fixture personId 66360 is Alpha Striker, squad id 101.
  const alpha = bySquadId.get(101);
  assert.equal(alpha.personId, 66360);
  assert.equal(alpha.name, "Alpha Striker");
  assert.equal(alpha.position, "Striker", "the record carries the joined row's position");
  assert.equal(
    alpha.positionInfo,
    "Centre Striker",
    "the record also carries this match's lineup positionInfo",
  );
  assert.equal(alpha.matchPosition, "F", "and this match's lineup matchPosition");
  assert.equal(alpha.goals, 1);
  assert.equal(alpha.assists, 0);
  // Starter never replaced: the full 90 minutes of the synthetic clock.
  assert.equal(alpha.minutesOnPitch, 90);

  const bravo = bySquadId.get(102);
  assert.equal(bravo.assists, 1);
  assert.equal(bravo.penaltyMissed, 1);
  assert.equal(bravo.minutesOnPitch, 70);

  const charlie = bySquadId.get(103);
  assert.equal(charlie.ownGoals, 1, "an own goal by a United player counts for him");
  assert.equal(charlie.yellowCards, 1);
  assert.equal(charlie.goals, 0, "his own goal is not a goal for him");

  const delta = bySquadId.get(104);
  assert.equal(delta.yellowCards, 1);
  assert.equal(delta.redCards, 1);
  assert.equal(delta.penaltyMissed, 1, "a saved penalty is a missed penalty");
  assert.equal(delta.minutesOnPitch, 85, "the dismissal ends his minutes");

  const echo = bySquadId.get(105);
  assert.equal(echo.position, "Goalkeeper", "the keeper is identifiable on his record");
  assert.equal(echo.positionInfo, "Goalkeeper");
  assert.equal(echo.matchPosition, "G");

  const foxtrot = bySquadId.get(106);
  assert.equal(foxtrot.minutesOnPitch, 20);

  const golf = bySquadId.get(107);
  assert.equal(golf.minutesOnPitch, 0, "an unused substitute has a real zero");

  assert.equal(
    bySquadId.has(207),
    false,
    "a listed player with no squad row gets no record",
  );

  // Unmatched: the nameless booking and the unknown-name substitute.
  // The opponent goal and the unknown ZZ type are not counted.
  assert.equal(block.unmatchedEvents, 2);

  for (const player of block.players) {
    assert.equal(typeof player.positionInfo, "string", `${player.name}: lineup positionInfo`);
    assert.equal(typeof player.matchPosition, "string", `${player.name}: lineup matchPosition`);
    assert.equal(
      player.penaltyConceded,
      null,
      `${player.name}: the feed names no penalty conceder`,
    );
    assert.equal(
      player.errorsLeadingToGoal,
      null,
      `${player.name}: the feed publishes no per-match error`,
    );
  }
});

test("a name that misses falls back to a shirt number belonging to one squad player", () => {
  const squad = [
    squadPlayer({ id: 301, name: "Listed Differently", shirt: 44 }),
    squadPlayer({ id: 302, name: "Shared Shirt One", shirt: 5 }),
    squadPlayer({ id: 303, name: "Shared Shirt Two", shirt: 5 }),
  ];
  const payload = detail({
    teamLists: [
      { teamId: 6, lineup: [], substitutes: [] },
      {
        teamId: UNITED,
        lineup: [
          listedPlayer(401, "Someone Else", 44),
          listedPlayer(402, "Another Name", 5),
        ],
        substitutes: [],
      },
    ],
    events: [
      {
        type: "B",
        description: "Y",
        personId: 401,
        teamId: UNITED,
        clock: { secs: 60 },
      },
      {
        type: "B",
        description: "R",
        personId: 402,
        teamId: UNITED,
        clock: { secs: 120 },
      },
      { type: "PE", phase: "2", clock: { secs: 5400 } },
    ],
  });

  const block = buildMatchBlock(payload, squad, UNITED);
  const bySquadId = new Map(block.players.map((player) => [player.id, player]));

  assert.equal(bySquadId.get(301)?.yellowCards, 1);
  assert.equal(
    block.players.some((player) => player.id === 302 || player.id === 303),
    false,
    "a shirt shared by two squad players resolves to neither",
  );
  assert.equal(block.unmatchedEvents, 1);
});

test("an unresolved assist counts the event once and still credits the goal", () => {
  const payload = detail({
    events: [
      {
        type: "G",
        description: "G",
        personId: 66360,
        assistId: 207,
        teamId: UNITED,
        clock: { secs: 600 },
      },
      { type: "PE", phase: "2", clock: { secs: 5400 } },
    ],
  });

  const block = buildMatchBlock(payload, SQUAD, UNITED);
  const alpha = block.players.find((player) => player.id === 101);

  assert.equal(alpha.goals, 1);
  assert.equal(alpha.assists, 0);
  assert.equal(block.unmatchedEvents, 1);
});

test("a partial fixture reading throws instead of fabricating a match", () => {
  const withoutEvents = detail();
  delete withoutEvents.events;
  assert.throws(
    () => buildMatchBlock(withoutEvents, SQUAD, UNITED),
    /no team lists or events/,
  );

  const withoutEnd = detail({
    events: detail().events.filter((event) => event.type !== "PE"),
  });
  assert.throws(
    () => buildMatchBlock(withoutEnd, SQUAD, UNITED),
    /no match-end clock/,
  );

  const withoutLists = detail();
  delete withoutLists.teamLists;
  assert.throws(
    () => buildMatchBlock(withoutLists, SQUAD, UNITED),
    /no team lists or events/,
  );
});

test("latestCompletedFixture picks the latest kick-off, not the highest gameweek", () => {
  const fixture = (id, gameweek, kickoff, played = true) => ({
    id,
    gameweek,
    kickoff,
    played,
    home: { id: gameweek === 16 ? UNITED : 6 },
    away: { id: gameweek === 16 ? 7 : UNITED },
  });

  const fixtures = [
    fixture(1, 16, 1000),
    fixture(2, 15, 2000),
    fixture(3, 17, 3000, false),
    { id: 4, gameweek: 18, kickoff: 4000, played: true, home: { id: 1 }, away: { id: 2 } },
  ];

  assert.equal(latestCompletedFixture(fixtures, UNITED)?.id, 2);
  assert.equal(latestCompletedFixture([], UNITED), null);
});
