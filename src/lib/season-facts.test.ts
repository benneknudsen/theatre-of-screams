import assert from "node:assert/strict";
import test from "node:test";

import { status, type FormEntry } from "./status.ts";
import {
  MODELLED_EXPOSURE,
  archiveSummary,
  lastResultLabel,
  lastResultValue,
  lastWinLabel,
  postMatchStats,
  preMatchStats,
  revalidationAnnouncement,
  seasonRecord,
} from "./season-facts.ts";
import { transformSnapshotData } from "./data-transformer.ts";

test("seasonRecord formats each snapshot's record", () => {
  const post: FormEntry = {
    ...status.form.current,
    played: 14,
    won: 2,
    drawn: 5,
    lost: 7,
  };
  const pre: FormEntry = {
    ...status.form.previous,
    played: 13,
    won: 1,
    drawn: 5,
    lost: 7,
  };

  assert.equal(seasonRecord(post), "2 W · 5 D · 7 L");
  assert.equal(seasonRecord(pre), "1 W · 5 D · 7 L");
  assert.equal(seasonRecord(status.form.current), "2 W · 5 D · 7 L");
});

test("lastResultValue renders the feed's hyphen as an en-dash", () => {
  assert.equal(lastResultValue("3-1"), "3–1");
  assert.equal(lastResultValue("5-2"), "5–2");
});

test("lastResultLabel names the venue", () => {
  assert.equal(
    lastResultLabel({ atHome: true, opponent: "Coventry City" }),
    "Last result, at Old Trafford",
  );
  assert.equal(
    lastResultLabel({ atHome: false, opponent: "Crystal Palace" }),
    "Last result, away at Crystal Palace",
  );
});

test("preMatchStats reads the previous snapshot", () => {
  const rows = preMatchStats(
    status.form.previous,
    "46%",
    MODELLED_EXPOSURE.pre_match,
  );

  assert.deepEqual(rows[0], ["11", "League games without a win"]);
  assert.deepEqual(rows[1], [
    "5–2",
    "Last three points: 30 Aug, at home to Ipswich",
  ]);
  assert.deepEqual(rows[2], [
    "10",
    "Goals conceded in Pochettino's first three matches",
  ]);
  assert.deepEqual(rows[3], ["46%", "Simulated chance of relegation"]);
  assert.deepEqual(rows[4], [
    "1 W · 5 D · 7 L",
    "Season record after 13 matches",
  ]);
  assert.deepEqual(rows[5], ["£350M", "Modelled exposure"]);
});

test("postMatchStats reads the current snapshot", () => {
  const rows = postMatchStats(
    status.form.current,
    "38%",
    MODELLED_EXPOSURE.post_coventry,
  );

  assert.deepEqual(rows[0], ["3–1", "Last result, at Old Trafford"]);
  assert.deepEqual(rows[1], [
    "11",
    "Points on the board after 14 matches",
  ]);
  assert.deepEqual(rows[2], [
    "7",
    "Goals conceded in Pochettino's last three matches",
  ]);
  assert.deepEqual(rows[3], ["38%", "Simulated chance of relegation"]);
  assert.deepEqual(rows[4], [
    "2 W · 5 D · 7 L",
    "Season record after 14 matches",
  ]);
  assert.deepEqual(rows[5], ["£210M", "Modelled exposure"]);
});

test("preMatchStats follows the entry it is given, not the committed file", () => {
  const synthetic: FormEntry = {
    ...status.form.previous,
    winlessRun: 4,
    concededLastThree: 2,
    played: 13,
    won: 1,
    drawn: 5,
    lost: 7,
  };

  const rows = preMatchStats(synthetic, "46%", "£350M");

  assert.equal(rows[0][0], "4");
  assert.equal(rows[2][0], "2");
  assert.equal(rows[4][0], "1 W · 5 D · 7 L");
});

test("transformSnapshotData reads both baselines from status.json", () => {
  const snapshots = transformSnapshotData();

  assert.equal(snapshots.pre_match.played, 13);
  assert.equal(snapshots.pre_match.points, 8);
  assert.deepEqual(
    [
      snapshots.pre_match.wins,
      snapshots.pre_match.draws,
      snapshots.pre_match.losses,
    ],
    [1, 5, 7],
  );

  assert.equal(snapshots.post_coventry.played, 14);
  assert.equal(snapshots.post_coventry.points, 11);
  assert.deepEqual(
    [
      snapshots.post_coventry.wins,
      snapshots.post_coventry.draws,
      snapshots.post_coventry.losses,
    ],
    [2, 5, 7],
  );
});

test("transformSnapshotData keeps each last result in its own perspective", () => {
  const snapshots = transformSnapshotData();

  assert.equal(
    snapshots.pre_match.lastResult,
    "Newcastle United 2–1 Manchester United",
  );
  assert.equal(
    snapshots.post_coventry.lastResult,
    "Manchester United 3–1 Coventry City",
  );
});

test("the archive and revalidation prose is derived from status", () => {
  assert.equal(
    archiveSummary(status),
    "Matchday 14 standings · the bottom six. The 3–1 win over Coventry leaves United 19th on 11 points, one point behind 17th-placed Ipswich.",
  );
  assert.equal(
    revalidationAnnouncement(status),
    "Present-day snapshot revalidated. Manchester United sit 19th with 11 points after beating Coventry City 3–1.",
  );
  assert.equal(
    lastWinLabel(status.form.previous.lastWin),
    "Last three points: 30 Aug, at home to Ipswich",
  );
});
