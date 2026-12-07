import assert from "node:assert/strict";
import test from "node:test";

import { computeNextRefreshTarget } from "./refresh-schedule.mjs";

// Written out here on purpose: the tests pin the published rules, so they must
// not read the constants they are guarding.
const MATCH_BUFFER_MS = 130 * 60 * 1000;
const MAX_LEAD_MS = 6 * 24 * 60 * 60 * 1000;

const UNITED = 900;
const OTHER = 901;

/** Minimal normalised fixture, in the shape normaliseFixtures returns. */
function fixture({ id, gameweek, kickoff, united = false, played = false }) {
  return {
    id,
    gameweek,
    played,
    kickoff: Date.parse(kickoff),
    home: {
      id: united ? UNITED : OTHER + id,
      name: united ? "Manchester United" : "Other",
    },
    away: {
      id: united ? OTHER + id : OTHER,
      name: united ? "Other" : "Manchester United",
    },
  };
}

test("partial round ahead: United's match is the next moment", () => {
  const fixtures = [
    fixture({
      id: 1,
      gameweek: 14,
      kickoff: "2026-12-06T14:00:00Z",
      united: true,
      played: true,
    }),
    fixture({
      id: 100,
      gameweek: 15,
      kickoff: "2026-12-12T15:00:00Z",
      united: true,
    }),
    fixture({ id: 101, gameweek: 15, kickoff: "2026-12-13T16:30:00Z" }),
    fixture({ id: 102, gameweek: 15, kickoff: "2026-12-13T16:30:00Z" }),
  ];

  const target = computeNextRefreshTarget(
    fixtures,
    UNITED,
    Date.parse("2026-12-11T12:00:00Z"),
  );

  assert.equal(target.type, "united_end");
  assert.equal(target.gameweek, 15);
  assert.deepEqual(target.fixtureIds, [100]);
  assert.equal(
    target.targetAtMs,
    Date.parse("2026-12-12T15:00:00Z") + MATCH_BUFFER_MS,
  );
  assert.equal(target.withinQStashWindow, true);
  assert.equal(target.dueNow, false);
});

test("United done, round still open: the round end is next", () => {
  const fixtures = [
    fixture({
      id: 100,
      gameweek: 15,
      kickoff: "2026-12-12T15:00:00Z",
      united: true,
      played: true,
    }),
    fixture({ id: 101, gameweek: 15, kickoff: "2026-12-13T16:30:00Z" }),
    fixture({ id: 102, gameweek: 15, kickoff: "2026-12-13T16:30:00Z" }),
  ];

  const target = computeNextRefreshTarget(
    fixtures,
    UNITED,
    Date.parse("2026-12-12T18:00:00Z"),
  );

  assert.equal(target.type, "round_end");
  assert.equal(target.gameweek, 15);
  assert.deepEqual(target.fixtureIds, [101, 102]);
  assert.equal(
    target.targetAtMs,
    Date.parse("2026-12-13T16:30:00Z") + MATCH_BUFFER_MS,
  );
  assert.equal(target.withinQStashWindow, true);
  assert.equal(target.dueNow, false);
});

test("United are the last match of the round: the two moments merge", () => {
  const fixtures = [
    fixture({
      id: 101,
      gameweek: 15,
      kickoff: "2026-12-12T15:00:00Z",
      played: true,
    }),
    fixture({
      id: 102,
      gameweek: 15,
      kickoff: "2026-12-13T14:00:00Z",
      played: true,
    }),
    fixture({
      id: 100,
      gameweek: 15,
      kickoff: "2026-12-14T20:00:00Z",
      united: true,
    }),
  ];

  const target = computeNextRefreshTarget(
    fixtures,
    UNITED,
    Date.parse("2026-12-13T18:00:00Z"),
  );

  assert.equal(target.type, "united_and_round_end");
  assert.equal(target.gameweek, 15);
  assert.deepEqual(target.fixtureIds, [100]);
  assert.equal(
    target.targetAtMs,
    Date.parse("2026-12-14T20:00:00Z") + MATCH_BUFFER_MS,
  );
  assert.equal(target.withinQStashWindow, true);
  assert.equal(target.dueNow, false);
});

test("a postponed fixture does not extend the round", () => {
  const fixtures = [
    fixture({
      id: 100,
      gameweek: 15,
      kickoff: "2026-12-12T15:00:00Z",
      united: true,
      played: true,
    }),
    fixture({ id: 101, gameweek: 15, kickoff: "2026-12-13T16:30:00Z" }),
    fixture({ id: 102, gameweek: 15, kickoff: "2026-12-13T16:30:00Z" }),
    // Moved three weeks out, still unplayed: a different kickoff block.
    fixture({ id: 103, gameweek: 15, kickoff: "2027-01-03T14:00:00Z" }),
  ];

  const target = computeNextRefreshTarget(
    fixtures,
    UNITED,
    Date.parse("2026-12-13T20:00:00Z"),
  );

  assert.equal(target.type, "round_end");
  assert.equal(target.gameweek, 15);
  assert.deepEqual(target.fixtureIds, [101, 102]);
  assert.equal(
    target.targetAtMs,
    Date.parse("2026-12-13T16:30:00Z") + MATCH_BUFFER_MS,
  );
  assert.equal(target.withinQStashWindow, true);
  assert.equal(target.dueNow, true);
});

test("an international break is outside the QStash window", () => {
  const fixtures = [
    fixture({
      id: 100,
      gameweek: 15,
      kickoff: "2026-12-12T15:00:00Z",
      united: true,
      played: true,
    }),
    fixture({
      id: 200,
      gameweek: 16,
      kickoff: "2026-12-24T15:00:00Z",
      united: true,
    }),
    fixture({ id: 201, gameweek: 16, kickoff: "2026-12-26T15:00:00Z" }),
  ];
  const nowMs = Date.parse("2026-12-13T00:00:00Z");

  const target = computeNextRefreshTarget(fixtures, UNITED, nowMs);

  assert.equal(target.type, "united_end");
  assert.equal(target.gameweek, 16);
  assert.deepEqual(target.fixtureIds, [200]);
  assert.equal(
    target.targetAtMs,
    Date.parse("2026-12-24T15:00:00Z") + MATCH_BUFFER_MS,
  );
  assert.equal(target.withinQStashWindow, false);
  assert.equal(target.dueNow, false);
  assert.ok(target.targetAtMs - nowMs > MAX_LEAD_MS);
});

test("a completed season has nothing left to schedule", () => {
  const fixtures = [
    fixture({
      id: 1,
      gameweek: 38,
      kickoff: "2027-05-24T15:00:00Z",
      united: true,
      played: true,
    }),
    fixture({
      id: 2,
      gameweek: 38,
      kickoff: "2027-05-24T15:00:00Z",
      played: true,
    }),
  ];

  const target = computeNextRefreshTarget(
    fixtures,
    UNITED,
    Date.parse("2027-05-25T00:00:00Z"),
  );

  assert.equal(target, null);
});
