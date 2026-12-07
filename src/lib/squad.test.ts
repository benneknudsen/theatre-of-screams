import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  flopRanking,
  flopScore,
  formatContributions,
  formatMinutes,
  squad,
  type SquadPlayer,
} from "./squad.ts";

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

function player(overrides: Partial<SquadPlayer> = {}): SquadPlayer {
  return {
    id: 1,
    name: "Test Player",
    shirt: 1,
    position: "Midfielder",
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

test("squad.json is a generated, sorted squad with every appearance counted", () => {
  assert.ok(squad.players.length >= 15);
  assert.equal(squad.compSeason, 841);
  assert.equal(squad.teamId, 12);
  assert.equal(new Date(squad.updatedAt).toISOString(), squad.updatedAt);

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

function assertRanked(ranking: readonly SquadPlayer[]): void {
  for (let index = 1; index < ranking.length; index += 1) {
    const previous = ranking[index - 1];
    const current = ranking[index];
    const previousScore = flopScore(previous);
    const currentScore = flopScore(current);

    assert.ok(
      previousScore >= currentScore,
      "scores must not increase down the list",
    );

    if (previousScore !== currentScore) continue;

    assert.ok(
      previous.minutes >= current.minutes,
      "equal scores must sort minutes descending",
    );
    if (previous.minutes !== current.minutes) continue;

    assert.ok(
      previous.name.localeCompare(current.name, "en") <= 0,
      "full ties must sort name ascending",
    );
  }
}

test("flopRanking ranks a red card above an error above a missed chance", () => {
  const red = player({ id: 1, redCards: 1 });
  const error = player({ id: 2, errorsLeadingToGoal: 1 });
  const chance = player({ id: 3, bigChancesMissed: 1 });

  assert.deepEqual(
    flopRanking([chance, error, red]).map((entry) => entry.id),
    [1, 2, 3],
  );
});

test("flopRanking requires a positive net deficit", () => {
  const clean = player({ id: 1 });
  const producer = player({
    id: 2,
    goals: 3,
    assists: 1,
    redCards: 1,
    bigChancesMissed: 2,
  });
  const flagged = player({ id: 3, bigChancesMissed: 1 });

  assert.deepEqual(
    flopRanking([clean, producer, flagged]).map((entry) => entry.id),
    [3],
  );
});

test("flopRanking sorts by score, then minutes, then name", () => {
  const earlyTie = player({
    id: 1,
    name: "Alpha",
    redCards: 1,
    minutes: 900,
  });
  const lateTie = player({
    id: 2,
    name: "Beta",
    redCards: 1,
    minutes: 900,
  });
  const shortTie = player({
    id: 3,
    name: "Gamma",
    redCards: 1,
    minutes: 300,
  });

  const ranking = flopRanking([shortTie, lateTie, earlyTie]);

  assert.deepEqual(
    ranking.map((entry) => entry.id),
    [1, 2, 3],
  );
  assertRanked(ranking);
});

test("the committed squad yields a non-empty list of net producers", () => {
  const ranking = flopRanking(squad.players);

  assert.ok(ranking.length > 0, "the committed squad must produce flops");
  assert.ok(
    ranking.slice(0, 6).length <= 6,
    "the card list is capped at six rows",
  );

  for (const entry of ranking) {
    assert.ok(
      flopScore(entry) > 0,
      `${entry.id} must have a positive net deficit`,
    );
    assert.ok(
      entry.goals + entry.assists < 3,
      `${entry.id} contributes too much to be called a flop`,
    );
  }

  assertRanked(ranking);
});

test("formatMinutes adds a thousands separator and a minute mark", () => {
  assert.equal(formatMinutes(1089), "1,089'");
  assert.equal(formatMinutes(0), "0'");
  assert.equal(formatMinutes(999), "999'");
});

test("formatContributions spells out goals and assists", () => {
  assert.equal(formatContributions({ goals: 0, assists: 1 }), "0 G · 1 A");
  assert.equal(formatContributions({ goals: 3, assists: 2 }), "3 G · 2 A");
});

test("the component no longer carries hand-written flop copy", () => {
  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /Dismissed eight minutes/);
  assert.doesNotMatch(source, /disaster/i);
  assert.doesNotMatch(source, /FLOPS/);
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
});
