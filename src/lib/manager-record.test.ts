import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { managerPpgFor, managerPpgLabel } from "./season-facts.ts";
import { status, type FormEntry, type ManagerRecord } from "./status.ts";

/**
 * Invariants on the committed manager record: the generator
 * (`scripts/simulate-season.mjs`) is the one place that derives the
 * record, so the snapshots it writes must agree with that derivation —
 * the first gameweek in charge it filters on, and the played matches in
 * each snapshot's own last five when that window covers every match in
 * charge. The CrisisRadar benchmark is exercised on explicit records,
 * including the zero-match record of a new manager's first snapshot.
 */
const ROOT = new URL("../../", import.meta.url);
const GENERATOR = ROOT.pathname + "scripts/simulate-season.mjs";

function generatorFirstGameweek(): number {
  const source = readFileSync(GENERATOR, "utf8");
  const match = source.match(/const MANAGER_FIRST_GAMEWEEK = (\d+);/);
  assert.ok(match, "the generator declares its first gameweek in charge");
  return Number(match[1]);
}

function pointsOf(matches: FormEntry["lastFive"]): number {
  return matches.reduce(
    (total, match) =>
      total + (match.outcome === "W" ? 3 : match.outcome === "D" ? 1 : 0),
    0,
  );
}

function concededOf(matches: FormEntry["lastFive"]): number {
  return matches.reduce((total, match) => total + match.goalsAgainst, 0);
}

test("the snapshots carry the generator's first gameweek in charge (AC48)", () => {
  const firstGameweek = generatorFirstGameweek();

  assert.equal(status.manager.firstGameweek, firstGameweek);
  assert.equal(status.form.previous.manager.firstGameweek, firstGameweek);
  assert.equal(status.form.current.manager.firstGameweek, firstGameweek);
});

test("each snapshot's manager record is its own last-five derivation when the window covers it", () => {
  const firstGameweek = generatorFirstGameweek();

  for (const [label, entry] of [
    ["previous", status.form.previous],
    ["current", status.form.current],
  ] as const) {
    const inWindow = entry.lastFive
      .filter((match) => match.gameweek >= firstGameweek)
      .toSorted((a, b) => a.gameweek - b.gameweek);

    if (entry.manager.matches > entry.lastFive.length) {
      assert.ok(
        entry.manager.matches > inWindow.length,
        `${label}: the last-five window no longer covers every match in charge`,
      );
      continue;
    }
    assert.equal(
      entry.manager.matches,
      inWindow.length,
      `${label}: matches in charge within its last five`,
    );
    assert.equal(entry.manager.points, pointsOf(inWindow), `${label}: points`);
    assert.equal(
      entry.manager.conceded,
      concededOf(inWindow),
      `${label}: conceded`,
    );
    assert.deepEqual(
      entry.manager.firstThree,
      {
        points: pointsOf(inWindow.slice(0, 3)),
        conceded: concededOf(inWindow.slice(0, 3)),
      },
      `${label}: first three`,
    );
  }
});

test("the current snapshot extends the previous by its latest match", () => {
  const firstGameweek = generatorFirstGameweek();
  const previous = status.form.previous.manager;
  const current = status.form.current.manager;
  const latest = status.form.current.lastFive[0];

  assert.ok(latest, "the current snapshot has a latest match");

  if (latest.gameweek >= firstGameweek) {
    assert.equal(current.matches, previous.matches + 1);
    assert.equal(
      current.points - previous.points,
      latest.outcome === "W" ? 3 : latest.outcome === "D" ? 1 : 0,
    );
    assert.equal(current.conceded - previous.conceded, latest.goalsAgainst);
  } else {
    assert.equal(current.matches, previous.matches);
  }

  if (previous.matches >= 3) {
    assert.deepEqual(current.firstThree, previous.firstThree);
  }
});

test("a manager with no matches in charge renders a neutral benchmark, never NaN (AC41)", () => {
  const record: ManagerRecord = {
    firstGameweek: 11,
    matches: 0,
    points: 0,
    conceded: 0,
    firstThree: { points: 0, conceded: 0 },
  };

  assert.equal(managerPpgFor(record), null);
  assert.equal(managerPpgLabel(record), "—");

  const fiveMatches: ManagerRecord = {
    ...record,
    matches: 5,
    points: 3,
    conceded: 13,
    firstThree: { points: 0, conceded: 10 },
  };

  assert.equal(managerPpgFor(fiveMatches), 0.6);
  assert.equal(managerPpgLabel(fiveMatches), "0.60");

  const crisisRadar = readFileSync(
    ROOT.pathname + "src/components/sections/CrisisRadar.tsx",
    "utf8",
  );
  assert.ok(
    crisisRadar.includes("managerPpgLabel(record)"),
    "CrisisRadar must render the benchmark through managerPpgLabel",
  );
  assert.ok(
    crisisRadar.includes("benchmarkGapLabel(managerPpg, ELITE_BENCHMARK)"),
    "CrisisRadar must render the benchmark gap through benchmarkGapLabel",
  );
});
