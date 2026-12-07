import assert from "node:assert/strict";
import test from "node:test";

import { buildSnapshotData } from "./data-transformer.ts";
import {
  dropZoneCaption,
  dropZoneRows,
  formatGoalDifference,
  relegationAfterPos,
  safetyGap,
} from "./league-table.ts";
import { status, type Status } from "./status.ts";

/** United 16th after a win, with the 17th-placed club left on 12 points. */
function unitedAboveTheLine(unitedPoints: number): Status {
  return {
    ...status,
    table: {
      ...status.table,
      previous: status.table.previous.map((row) => {
        if (row.club === "Manchester United") {
          return { ...row, position: 16, points: unitedPoints };
        }
        if (row.position === 16) return { ...row, position: 19 };
        return row;
      }),
    },
  };
}

test("dropZoneRows reads the bottom six from the post-Coventry table", () => {
  const rows = dropZoneRows(status, "post_coventry");

  assert.equal(rows.length, 6);
  assert.equal(rows[0].pos, "15");
  assert.equal(rows.at(-1)?.pos, "20");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must be in the drop zone");
  assert.equal(united.pos, "19");
  assert.equal(united.pts, "11");
  assert.equal(united.gp, "14");
  assert.equal(united.gd, "−12");
  assert.equal(united.record, "2 W · 5 D · 7 L · 18 GF · 30 GA");
  assert.equal(united.destination, "Relegation zone · one point from safety");
  assert.equal(safetyGap(status, "post_coventry"), status.pointsFromSafety);
});

test("dropZoneRows reads the bottom six from the pre-match table", () => {
  const rows = dropZoneRows(status, "pre_match");

  assert.equal(rows.length, 6);
  assert.equal(rows[0].pos, "15");
  assert.equal(rows.at(-1)?.pos, "20");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must be in the drop zone");
  assert.equal(united.pts, "8");
  assert.equal(united.gd, "−14");
  assert.equal(united.gp, "13");
  assert.equal(united.record, "1 W · 5 D · 7 L · 15 GF · 29 GA");
  assert.equal(united.destination, "Relegation zone · 4 points from safety");
});

test("a United side above the line is told how far clear it is", () => {
  const rows = dropZoneRows(unitedAboveTheLine(14), "pre_match");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must still be in the bottom six");
  assert.equal(united.pos, "16");
  assert.equal(united.destination, "Above the line · 2 points clear");
});

test("a United side level with 17th above the line is level on points", () => {
  const rows = dropZoneRows(unitedAboveTheLine(12), "pre_match");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must still be in the bottom six");
  assert.equal(united.pos, "16");
  assert.equal(united.destination, "Above the line · level on points");
});

test("the relegation line follows the table, not a fixed position", () => {
  assert.equal(relegationAfterPos(status, "pre_match"), "17");
  assert.equal(relegationAfterPos(status, "post_coventry"), "17");

  // A smaller league moves the line: the last club above the bottom three.
  const smaller: Status = {
    ...status,
    table: {
      ...status.table,
      previous: status.table.previous
        .slice(0, 19)
        .map((row, index) => ({ ...row, position: index + 1 })),
    },
  };

  assert.equal(relegationAfterPos(smaller, "pre_match"), "16");
});

test("the caption follows each snapshot's played count", () => {
  const snapshots = buildSnapshotData();

  assert.equal(snapshots.pre_match.played, 13);
  assert.equal(snapshots.post_coventry.played, 14);
  assert.equal(
    dropZoneCaption(snapshots.pre_match.played),
    "Matchday 13 standings · the bottom six",
  );
  assert.equal(
    dropZoneCaption(snapshots.post_coventry.played),
    "Matchday 14 standings · the bottom six",
  );
});

test("goal difference uses a true minus sign and leaves positives alone", () => {
  assert.equal(formatGoalDifference(-12), "−12");
  assert.equal(formatGoalDifference(-1), "−1");
  assert.equal(formatGoalDifference(0), "0");
  assert.equal(formatGoalDifference(7), "7");
});
