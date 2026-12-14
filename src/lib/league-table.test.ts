import assert from "node:assert/strict";
import test from "node:test";

import {
  dropZoneCaption,
  dropZoneRows,
  formatGoalDifference,
  relegationAfterPos,
  safetyGap,
  safetyPhrase,
  unitedDestination,
} from "./league-table.ts";
import { archiveSummary } from "./season-facts.ts";
import type { FormEntry, Status, StatusTableRow } from "./status.ts";

interface TableSpec {
  played: number;
  safetyClub: string;
  safetyPoints: number;
  united: {
    position: number;
    points: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
  };
}

/** A full 20-row table fixture: United and the safety club are explicit. */
function tableFixture(spec: TableSpec): StatusTableRow[] {
  const bottomPoints: Record<number, number> = {
    15: spec.safetyPoints + 2,
    16: spec.safetyPoints + 1,
    18: spec.safetyPoints - 1,
    20: spec.safetyPoints - 4,
  };

  return Array.from({ length: 20 }, (_, index) => {
    const position = index + 1;
    const isUnited = position === spec.united.position;
    const points = isUnited
      ? spec.united.points
      : position === 17
        ? spec.safetyPoints
        : (bottomPoints[position] ??
          Math.max(spec.safetyPoints + 4, 48 - position * 2));
    const goalsFor = isUnited ? spec.united.goalsFor : spec.played;
    const goalsAgainst = isUnited
      ? spec.united.goalsAgainst
      : spec.played + (position - 10);

    return {
      position,
      club: isUnited
        ? "Manchester United"
        : position === 17
          ? spec.safetyClub
          : `Club ${position}`,
      played: spec.played,
      won: isUnited ? spec.united.won : 0,
      drawn: isUnited ? spec.united.drawn : 0,
      lost: isUnited ? spec.united.lost : spec.played,
      goalsFor,
      goalsAgainst,
      goalDifference: goalsFor - goalsAgainst,
      points,
    };
  });
}

function formEntry(
  played: number,
  position: number,
  points: number,
): FormEntry {
  return {
    position,
    played,
    points,
    won: 0,
    drawn: 0,
    lost: played,
    goalsFor: played,
    goalsAgainst: played,
    lastFive: [],
    lastWin: null,
    winlessRun: played,
    concededLastThree: 0,
    concededSeasonFirstThree: 0,
    manager: {
      firstGameweek: 11,
      matches: Math.max(0, played - 10),
      points: 0,
      conceded: 0,
      firstThree: { points: 0, conceded: 0 },
    },
  };
}

/** Explicit MD15 fixture: previous is MD14, current is the Palace defeat. */
function md15Status(): Status {
  const previousTable = tableFixture({
    played: 14,
    safetyClub: "Ipswich Town",
    safetyPoints: 12,
    united: {
      position: 19,
      points: 11,
      won: 2,
      drawn: 5,
      lost: 7,
      goalsFor: 18,
      goalsAgainst: 30,
    },
  });
  const currentTable = tableFixture({
    played: 15,
    safetyClub: "Sunderland",
    safetyPoints: 13,
    united: {
      position: 19,
      points: 11,
      won: 2,
      drawn: 5,
      lost: 8,
      goalsFor: 19,
      goalsAgainst: 32,
    },
  });

  return {
    updatedAt: "2026-12-13T21:19:36.863Z",
    gameweek: 15,
    previousGameweek: 14,
    played: 15,
    won: 2,
    drawn: 5,
    lost: 8,
    points: 11,
    goalsFor: 19,
    goalsAgainst: 32,
    goalDifference: -13,
    position: 19,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 2 },
    table: { previous: previousTable, current: currentTable },
    form: {
      previous: formEntry(14, 19, 11),
      current: formEntry(15, 19, 11),
    },
    manager: {
      firstGameweek: 11,
      matches: 5,
      points: 3,
      conceded: 13,
      firstThree: { points: 0, conceded: 10 },
    },
    lastMatch: {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: "1-2",
      goalsFor: 1,
      goalsAgainst: 2,
      kickoff: 1797188400000,
    },
    nextMatch: {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1797784200000,
    },
  };
}

/** United 16th after a win, with the 17th-placed club left on 12 points. */
function unitedAboveTheLine(unitedPoints: number): Status {
  const base = md15Status();

  return {
    ...base,
    table: {
      ...base.table,
      previous: base.table.previous.map((row) => {
        if (row.club === "Manchester United") {
          return { ...row, position: 16, points: unitedPoints };
        }
        if (row.position === 16) return { ...row, position: 19 };
        return row;
      }),
    },
  };
}

test("dropZoneRows reads the bottom six from the current table", () => {
  const status = md15Status();
  const rows = dropZoneRows(status, "current");

  assert.equal(rows.length, 6);
  assert.equal(rows[0].pos, "15");
  assert.equal(rows.at(-1)?.pos, "20");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must be in the drop zone");
  assert.equal(united.pos, "19");
  assert.equal(united.pts, "11");
  assert.equal(united.gp, "15");
  assert.equal(united.gd, "−13");
  assert.equal(united.record, "2 W · 5 D · 8 L · 19 GF · 32 GA");
  assert.equal(united.destination, "Relegation zone · 2 points from safety");
  assert.equal(safetyGap(status, "current"), status.pointsFromSafety);
});

test("dropZoneRows reads the bottom six from the previous table", () => {
  const rows = dropZoneRows(md15Status(), "previous");

  assert.equal(rows.length, 6);
  assert.equal(rows[0].pos, "15");
  assert.equal(rows.at(-1)?.pos, "20");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must be in the drop zone");
  assert.equal(united.pts, "11");
  assert.equal(united.gd, "−12");
  assert.equal(united.gp, "14");
  assert.equal(united.record, "2 W · 5 D · 7 L · 18 GF · 30 GA");
  assert.equal(united.destination, "Relegation zone · one point from safety");
});

test("a United side above the line is told how far clear it is", () => {
  const rows = dropZoneRows(unitedAboveTheLine(14), "previous");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must still be in the bottom six");
  assert.equal(united.pos, "16");
  assert.equal(united.destination, "Above the line · 2 points clear");
});

test("a United side level with 17th above the line is level on points", () => {
  const rows = dropZoneRows(unitedAboveTheLine(12), "previous");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must still be in the bottom six");
  assert.equal(united.pos, "16");
  assert.equal(united.destination, "Above the line · level on points");
});

test("above the line reads clear of safety, never level from safety (AC26)", () => {
  const rows = dropZoneRows(unitedAboveTheLine(13), "previous");

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must still be in the bottom six");
  assert.equal(united.pos, "16");
  assert.equal(united.destination, "Above the line · one point clear");
  assert.ok(!(united.destination ?? "").includes("level from safety"));
});

test("level on points in the relegation zone never reads level from safety", () => {
  const status = md15Status();
  const levelPrevious = status.table.previous.map((row) =>
    row.club === "Manchester United" ? { ...row, points: 12 } : row,
  );
  const rows = dropZoneRows(
    {
      ...status,
      table: { ...status.table, previous: levelPrevious },
    },
    "previous",
  );

  const united = rows.find((row) => row.club === "Manchester United");
  assert.ok(united, "United must still be in the bottom six");
  assert.equal(united.destination, "Relegation zone · level on points");
});

test("the relegation line follows the table, not a fixed position", () => {
  const status = md15Status();

  assert.equal(relegationAfterPos(status, "previous"), "17");
  assert.equal(relegationAfterPos(status, "current"), "17");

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

  assert.equal(relegationAfterPos(smaller, "previous"), "16");
});

test("the caption follows each snapshot's gameweek, the header's matchday", () => {
  const status = md15Status();

  assert.equal(status.previousGameweek, 14);
  assert.equal(status.gameweek, 15);
  assert.equal(
    dropZoneCaption(status.previousGameweek),
    "Matchday 14 standings · the bottom six",
  );
  assert.equal(
    dropZoneCaption(status.gameweek),
    "Matchday 15 standings · the bottom six",
  );
});

test("table and archive name the same matchday in a blank round (AC55)", () => {
  // Blank round: the gameweek has advanced to 16 but only 15 matches are
  // played. The caption must follow the gameweek, like the archive
  // heading, not the played count.
  const base = md15Status();
  const blank: Status = { ...base, gameweek: 16, played: 15 };

  assert.equal(blank.played, 15);
  assert.equal(blank.gameweek, 16);
  assert.equal(dropZoneCaption(blank.played), "Matchday 15 standings · the bottom six");
  assert.equal(
    dropZoneCaption(blank.gameweek),
    "Matchday 16 standings · the bottom six",
  );
  assert.ok(
    archiveSummary(blank).startsWith(`${dropZoneCaption(blank.gameweek)}.`),
    archiveSummary(blank),
  );
  assert.ok(
    !archiveSummary(blank).startsWith(dropZoneCaption(blank.played)),
    archiveSummary(blank),
  );
});

/** United 17th on the given points, with the 18th-placed club explicit. */
function unitedSeventeenth(
  unitedPoints: number,
  eighteenthPoints: number,
  goalDifference: number,
  eighteenthGoalDifference: number,
): StatusTableRow[] {
  const table = tableFixture({
    played: 15,
    safetyClub: "Sunderland",
    safetyPoints: 13,
    united: {
      position: 17,
      points: unitedPoints,
      won: 3,
      drawn: 5,
      lost: 7,
      goalsFor: 20,
      goalsAgainst: 32,
    },
  });

  return table.map((row) => {
    if (row.position === 17) return { ...row, goalDifference };
    if (row.position === 18) {
      return {
        ...row,
        club: "Club 18",
        points: eighteenthPoints,
        goalDifference: eighteenthGoalDifference,
      };
    }
    return row;
  });
}

function unitedRow(table: StatusTableRow[]): StatusTableRow {
  const row = table.find((candidate) => candidate.club === "Manchester United");
  assert.ok(row, "United must be in the table");
  return row;
}

test("17th on more points reads clear of 18th-placed X (AC32)", () => {
  const table = unitedSeventeenth(14, 13, -10, -12);

  // The AC32 shape: United 17th on 14, 18th on 13.
  assert.equal(unitedRow(table).points, 14);
  assert.equal(table.find((row) => row.position === 18)?.points, 13);
  assert.equal(
    unitedDestination(unitedRow(table), table),
    "Above the line · one point clear of 18th-placed Club 18",
  );
});

test("17th level on points reads level on points with 18th (AC32)", () => {
  const table = unitedSeventeenth(13, 13, -10, -12);

  assert.equal(
    unitedDestination(unitedRow(table), table),
    "Above the line · level on points with 18th-placed Club 18",
  );
});

test("17th level on points and goal difference names the goal difference", () => {
  const table = unitedSeventeenth(13, 13, -10, -10);

  assert.equal(
    unitedDestination(unitedRow(table), table),
    "Above the line · level on goal difference with 18th-placed Club 18",
  );
});

test("when safety is United itself the phrase names the line, not United (AC32)", () => {
  const phrase = safetyPhrase({
    position: 17,
    points: 14,
    safetyPosition: 17,
    safetyTeam: "Manchester United",
    safetyPoints: 14,
    belowPosition: 18,
    belowTeam: "Club 18",
    belowPoints: 13,
  });

  assert.ok(phrase.includes("above the line"), phrase);
  assert.ok(phrase.includes("18th-placed Club 18"), phrase);
  assert.ok(!phrase.includes("Manchester United"), phrase);

  const bare = safetyPhrase({
    position: 17,
    points: 14,
    safetyPosition: 17,
    safetyTeam: "Manchester United",
    safetyPoints: 14,
  });
  assert.equal(bare, "above the line");
});

test("goal difference uses a true minus sign and leaves positives alone", () => {
  assert.equal(formatGoalDifference(-12), "−12");
  assert.equal(formatGoalDifference(-1), "−1");
  assert.equal(formatGoalDifference(0), "0");
  assert.equal(formatGoalDifference(7), "7");
});
