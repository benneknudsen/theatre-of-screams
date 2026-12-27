import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import simulationRaw from "../data/simulation.json" with { type: "json" };
import { copyFacts, fillTemplate } from "./copy-facts.ts";
import { splitFactNumbers } from "./fact-tokens.ts";
import {
  history,
  historyFacts,
  historyHighlight,
  historyRelegationRate,
  historySnapshotMatches,
  type HistoryData,
  type HistorySnapshot,
} from "./history.ts";
import { groupScreamStats, rescuePath, type StatRow } from "./season-facts.ts";
import { GAUGE_LABELS } from "./gauge-labels.ts";
import { trendTone } from "./trend-tone.ts";
import {
  SECTION_NAV,
  resolveActiveSection,
  type SectionNavEntry,
} from "./section-nav.ts";
import type { Simulation } from "./simulation.ts";
import { status } from "./status.ts";

const simulation = simulationRaw as Simulation;

/**
 * Two kinds of evidence live here, and only these two (F2):
 *
 * 1. Self-consistency on the committed `history.json`: every aggregate is
 *    recomputed from the file's own season tables and compared to the
 *    status file's gameweek — never to a written-down stage or club
 *    figure. These hold at any matchday, so a finished round moves the
 *    data and the assertions together.
 * 2. Synthetic `HistoryData` fixtures with known contents, proving the
 *    selection logic in `historyFacts` (stage, line, previous season,
 *    stage-bottom count, exception shape) on cases the committed data
 *    may never produce today.
 *
 * The single exception is the REFERENCE PIN test below: it pins the
 * committed window and one season's final table, which no matchday can
 * move. It fails only when the window itself rolls — and its name says
 * so, because that failure is the maintenance reminder, not a bug.
 */
const ROOT = new URL("../../", import.meta.url);

function seasonOf(label: string) {
  const season = history.seasons.find((entry) => entry.season === label);
  assert.ok(season, `history has no season ${label}`);
  return season;
}

function copyFile(name: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(ROOT.pathname + `docs/design/${name}`, "utf8"),
  ) as Record<string, unknown>;
}

/**
 * Render the history lines exactly as `CompanyYouKeep` does, exception
 * variant included (F3): the pair template at two or more exception
 * clubs, the single-club template at one, and no exception line at all
 * at zero. The card-source test below pins the component to the same
 * selection, so the mirror cannot drift silently.
 */
function renderHistoryLines(
  name: "copy.en.json" | "copy.da.json",
  facts: Record<string, string>,
): string[] {
  const copy = copyFile(name) as { history: Record<string, string> };
  const lines = [
    copy.history.currentLine,
    copy.history.baseRate,
    copy.history.lastSeasonUnited,
    copy.history.lastSeasonBottom,
  ].map((template) => fillTemplate(template, facts));

  const exceptionCount = Number(facts.historyExceptionSeasonCount);
  if (exceptionCount >= 2) {
    lines.push(fillTemplate(copy.history.exception, facts));
  } else if (exceptionCount === 1) {
    lines.push(fillTemplate(copy.history.exceptionOne, facts));
  }
  return lines;
}

function resolvedHistoryLines(name: "copy.en.json" | "copy.da.json"): string[] {
  return renderHistoryLines(name, copyFacts(status, simulation));
}

test("the committed history covers the window at the status stage, self-consistently (AC1)", () => {
  assert.equal(history.stageGameweek, status.gameweek);
  assert.deepEqual(
    history.window,
    history.seasons.map((season) => season.season),
  );
  assert.equal(history.seasons.length, history.window.length);
  assert.ok(history.window.length >= 1, "the window names at least one season");

  for (const season of history.seasons) {
    assert.equal(season.table.length, 20, `${season.season} has twenty clubs`);
    assert.deepEqual(
      season.table.map((row) => row.finalPosition).sort((a, b) => a - b),
      Array.from({ length: 20 }, (_, index) => index + 1),
      `${season.season} final positions run one to twenty`,
    );
    assert.deepEqual(
      season.table.map((row) => row.stagePosition).sort((a, b) => a - b),
      Array.from({ length: 20 }, (_, index) => index + 1),
      `${season.season} stage positions run one to twenty`,
    );
    for (const row of season.table) {
      assert.equal(
        row.relegated,
        row.finalPosition > 17,
        `${season.season} ${row.club}: relegated flag follows final position`,
      );
    }
    assert.equal(
      season.table.filter((row) => row.relegated).length,
      3,
      `${season.season} relegates exactly three clubs`,
    );
  }

  const currentRow = status.table.current.find(
    (row) => row.position === status.position,
  );
  assert.ok(currentRow, "status table has the current club's row");
  assert.equal(history.current.club, currentRow.club);
  assert.equal(history.current.pointsAtStage, status.points);
  assert.equal(history.current.position, status.position);
});

test("the aggregate line recomputes from the season tables (AC2)", () => {
  const [line] = history.lines;
  assert.ok(line);
  assert.equal(line.pointsLine, history.current.pointsAtStage);

  const recomputed: {
    season: string;
    club: string;
    pointsAtStage: number;
    finalPosition: number;
  }[] = [];
  let relegated = 0;
  for (const season of history.seasons) {
    for (const row of season.table) {
      if (row.pointsAtStage > line.pointsLine) continue;
      recomputed.push({
        season: season.season,
        club: row.club,
        pointsAtStage: row.pointsAtStage,
        finalPosition: row.finalPosition,
      });
      if (row.relegated) relegated += 1;
    }
  }

  assert.equal(line.clubsAtOrBelow, recomputed.length);
  assert.equal(
    line.clubsAtOrBelow,
    history.seasons.reduce(
      (total, season) =>
        total +
        season.table.filter((row) => row.pointsAtStage <= line.pointsLine)
          .length,
      0,
    ),
    "clubsAtOrBelow is the sum over seasons at the same points line",
  );
  assert.equal(line.relegated, relegated);
  assert.equal(
    line.relegated,
    line.clubs.filter((club) => club.finalPosition >= 18).length,
    "relegated counts the line's clubs that finished 18th or below",
  );
  assert.equal(line.survived, recomputed.length - relegated);
  assert.deepEqual(line.clubs, recomputed);
});

test("REFERENCE PIN — update when the window rolls: committed window 1995/96–2025/26, 2019/20 final table (stage-invariant, F2)", () => {
  // The one documented pin on committed data. It asserts only facts a
  // finished matchday cannot move — the window's season labels and one
  // completed season's final order — so it stays green at every stage.
  // When the derived window rolls forward (2026/27 joins after 2027/28),
  // this test failing is the signal to extend the expectations deliberately.
  assert.deepEqual(history.window, [
    "1995/96",
    "1996/97",
    "1997/98",
    "1998/99",
    "1999/00",
    "2000/01",
    "2001/02",
    "2002/03",
    "2003/04",
    "2004/05",
    "2005/06",
    "2006/07",
    "2007/08",
    "2008/09",
    "2009/10",
    "2010/11",
    "2011/12",
    "2012/13",
    "2013/14",
    "2014/15",
    "2015/16",
    "2016/17",
    "2017/18",
    "2018/19",
    "2019/20",
    "2020/21",
    "2021/22",
    "2022/23",
    "2023/24",
    "2024/25",
    "2025/26",
  ]);
  assert.equal(history.window.length, 31);
  assert.ok(history.coverage);
  assert.equal(history.coverage.included, 31);
  assert.equal(history.coverage.expected, 31);
  assert.equal(history.coverage.from, "1995/96");
  assert.equal(history.coverage.to, "2025/26");
  assert.deepEqual(history.coverage.missing, []);
  assert.equal(history.coverage.complete, true);
  const finalOrder = [...seasonOf("2019/20").table]
    .sort((a, b) => a.finalPosition - b.finalPosition)
    .map((row) => row.club);
  assert.deepEqual(finalOrder, [
    "Liverpool",
    "Manchester City",
    "Manchester United",
    "Chelsea",
    "Leicester City",
    "Tottenham Hotspur",
    "Wolverhampton Wanderers",
    "Arsenal",
    "Sheffield United",
    "Burnley",
    "Southampton",
    "Everton",
    "Newcastle United",
    "Crystal Palace",
    "Brighton & Hove Albion",
    "West Ham United",
    "Aston Villa",
    "Bournemouth",
    "Watford",
    "Norwich City",
  ]);
});

test("every history sentence names its season and sample, in both languages (AC3)", () => {
  const stage = String(history.stageGameweek);
  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const lines = resolvedHistoryLines(name);
    assert.ok(lines.length >= 4, `${name}: at least four fact lines`);
    for (const line of lines) {
      assert.ok(!line.includes("{{"), `${name}: ${line}`);
      assert.ok(!line.includes("undefined"), `${name}: ${line}`);
      assert.match(line, /\d{4}\/\d{2}/, `${name} line names a season: ${line}`);
      assert.ok(
        line.includes(stage),
        `${name} line names the stage sample: ${line}`,
      );
    }
  }
});

test("season names are plain text in both languages and fact numbers stay highlighted", () => {
  const [line] = history.lines;
  assert.ok(line);

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const numericTexts: string[] = [];
    for (const resolved of resolvedHistoryLines(name)) {
      const tokens = splitFactNumbers(resolved);
      assert.equal(
        tokens.map((token) => token.text).join(""),
        resolved,
        `${name}: tokenising changed: ${resolved}`,
      );

      const numericSpans: [number, number][] = [];
      let offset = 0;
      for (const token of tokens) {
        if (token.numeric) {
          numericSpans.push([offset, offset + token.text.length]);
          numericTexts.push(token.text);
        }
        offset += token.text.length;
      }
      const prose = tokens
        .filter((token) => !token.numeric)
        .map((token) => token.text)
        .join("");

      for (const match of resolved.matchAll(/\d{4}\/\d{2}/g)) {
        const start = match.index;
        const end = start + match[0].length;
        assert.ok(
          numericSpans.every(([from, to]) => to <= start || from >= end),
          `${name}: season ${match[0]} highlighted in: ${resolved}`,
        );
        assert.ok(
          prose.includes(match[0]),
          `${name}: season ${match[0]} not whole prose in: ${resolved}`,
        );
      }
      assert.ok(
        numericTexts.length >= 2,
        `${name}: fact numbers no longer highlighted in: ${resolved}`,
      );
    }

    for (const expected of [
      String(history.current.pointsAtStage),
      String(history.stageGameweek),
      String(line.clubsAtOrBelow),
      String(line.relegated),
    ]) {
      assert.ok(
        numericTexts.includes(expected),
        `${name}: highlighted numbers lost ${expected}`,
      );
    }
  }
});

test("the rendered numbers match history.json, exception included (AC3)", () => {
  const [line] = history.lines;
  assert.ok(line);
  const lines = resolvedHistoryLines("copy.en.json");
  const joined = lines.join("\n");

  // Base rate: the aggregate counts from the file itself.
  assert.ok(joined.includes(String(line.clubsAtOrBelow)), joined);
  assert.ok(joined.includes(String(line.relegated)), joined);
  assert.ok(joined.includes(String(line.survived)), joined);

  // The counter-example, recomputed from the tables: the season with the
  // most survivors at or below the line (earliest on a tie), best finish
  // first. Which season that is follows the data, never a remembered club.
  const survivorsBySeason = history.seasons.map((season) => ({
    season: season.season,
    rows: season.table
      .filter(
        (row) => row.pointsAtStage <= line.pointsLine && !row.relegated,
      )
      .sort((a, b) => a.finalPosition - b.finalPosition),
  }));
  let expected = survivorsBySeason[0];
  assert.ok(expected);
  for (const candidate of survivorsBySeason) {
    if (candidate.rows.length > expected.rows.length) expected = candidate;
  }
  assert.ok(joined.includes(expected.season), joined);
  if (expected.rows.length >= 1) {
    assert.ok(joined.includes(expected.rows[0].club), joined);
  }
  if (expected.rows.length >= 2) {
    assert.ok(joined.includes(expected.rows[1].club), joined);
  }

  // Last season's same-club contrast and its bottom three at the stage,
  // with the count of how many of the bottom three actually went down.
  const previous = history.seasons.at(-1);
  assert.ok(previous);
  const united = previous.table.find(
    (row) => row.club === history.current.club,
  );
  assert.ok(joined.includes(String(united?.pointsAtStage)), joined);
  const bottomThree = [...previous.table]
    .sort((a, b) => b.stagePosition - a.stagePosition)
    .slice(0, previous.table.filter((row) => row.relegated).length);
  for (const row of bottomThree) {
    assert.ok(joined.includes(row.club), `${row.club} in: ${joined}`);
  }
  const wentDown = bottomThree.filter((row) => row.relegated).length;
  assert.ok(
    lines[3].includes(`${wentDown} of the bottom ${bottomThree.length}`),
    `bottom line states a true count: ${lines[3]}`,
  );
});

test("the archive card fills every history template and is rendered (AC3)", () => {
  const card = readFileSync(
    ROOT.pathname + "src/components/archive/CompanyYouKeep.tsx",
    "utf8",
  );
  for (const key of [
    "currentLine",
    "baseRate",
    "lastSeasonUnited",
    "lastSeasonBottom",
    "exception",
    "exceptionOne",
  ]) {
    assert.ok(
      card.includes(`fillTemplate(copy.history.${key}, COPY_FACTS)`),
      `card must fill history.${key} from the copy facts`,
    );
  }
  assert.ok(
    card.includes("historyExceptionSeasonCount"),
    "card must select the exception variant by count (F3)",
  );

  const archive = readFileSync(
    ROOT.pathname + "src/components/sections/CursedArchive.tsx",
    "utf8",
  );
  assert.ok(
    archive.includes("<CompanyYouKeep />"),
    "the cursed archive renders the company-you-keep card",
  );
});

const row = (
  club: string,
  pointsAtStage: number,
  finalPosition: number,
  relegated: boolean,
  stagePosition: number,
) => ({ club, pointsAtStage, finalPosition, relegated, stagePosition });

test("the exception season is derived, not remembered", () => {
  const synthetic: HistoryData = {
    stageGameweek: 2,
    currentSeason: "2002/03",
    window: ["2000/01", "2001/02"],
    current: { club: "Club X", pointsAtStage: 5, position: 19 },
    lines: [
      {
        pointsLine: 5,
        clubsAtOrBelow: 3,
        relegated: 0,
        clubs: [
          { season: "2000/01", club: "Lone Survivor", pointsAtStage: 5, finalPosition: 15 },
          { season: "2001/02", club: "First Survivor", pointsAtStage: 4, finalPosition: 13 },
          { season: "2001/02", club: "Second Survivor", pointsAtStage: 5, finalPosition: 16 },
        ],
      },
    ],
    seasons: [
      {
        season: "2000/01",
        compSeasonId: 1,
        table: [
          row("Lone Survivor", 5, 15, false, 20),
          row("Other Club", 9, 1, false, 1),
          row("Club X", 12, 2, false, 2),
        ],
      },
      {
        season: "2001/02",
        compSeasonId: 2,
        table: [
          row("First Survivor", 4, 13, false, 19),
          row("Second Survivor", 5, 16, false, 20),
          row("Club X", 20, 3, false, 1),
        ],
      },
    ],
  };

  const facts = historyFacts(synthetic);
  // Two survivors beat one: the later season is the exception.
  assert.equal(facts.historyExceptionSeason, "2001/02");
  assert.equal(facts.historyExceptionClubA, "First Survivor");
  assert.equal(facts.historyExceptionClubB, "Second Survivor");
  assert.equal(facts.historyExceptionSeasonCount, "2");

  // And the pair form renders both clubs with the while-clause (F3).
  const [exceptionLine] = renderHistoryLines("copy.en.json", facts).slice(-1);
  assert.ok(exceptionLine.includes("(2 clubs)"), exceptionLine);
  assert.ok(exceptionLine.includes(", while Second Survivor"), exceptionLine);
});

test("historyFacts reads stage, line and previous season from the data given (F2)", () => {
  const synthetic: HistoryData = {
    stageGameweek: 9,
    currentSeason: "2002/03",
    window: ["2000/01", "2001/02"],
    current: { club: "Club X", pointsAtStage: 7, position: 12 },
    lines: [
      {
        pointsLine: 7,
        clubsAtOrBelow: 1,
        relegated: 0,
        survived: 1,
        clubs: [
          { season: "2001/02", club: "Club X", pointsAtStage: 7, finalPosition: 9 },
        ],
      },
    ],
    seasons: [
      {
        season: "2000/01",
        compSeasonId: 1,
        table: [row("Club X", 3, 18, true, 19), row("Other Club", 20, 1, false, 1)],
      },
      {
        season: "2001/02",
        compSeasonId: 2,
        table: [row("Club X", 9, 4, false, 5), row("Other Club", 20, 1, false, 1)],
      },
    ],
  };

  const facts = historyFacts(synthetic);
  assert.equal(facts.historyStage, "9");
  assert.equal(facts.historyCurrentPoints, "7");
  assert.equal(facts.historyPointsLine, "7");
  assert.equal(facts.historyPreviousSeason, "2001/02");
  assert.equal(facts.historyPreviousPoints, "9");
  assert.equal(facts.historyPreviousFinalOrdinal, "4th");
  assert.equal(facts.historyPreviousFinalPosition, "4");
});

/** Synthetic data whose only at-or-below-line clubs are the ones listed. */
function dataWithLineClubs(
  clubs: {
    season: string;
    club: string;
    pointsAtStage: number;
    finalPosition: number;
    relegated: boolean;
  }[],
): HistoryData {
  const seasonLabels = [...new Set(clubs.map((club) => club.season))];
  return {
    stageGameweek: 16,
    currentSeason: "2002/03",
    window: seasonLabels,
    current: { club: "Club X", pointsAtStage: 5, position: 19 },
    lines: [
      {
        pointsLine: 5,
        clubsAtOrBelow: clubs.length,
        relegated: clubs.filter((club) => club.relegated).length,
        survived: clubs.filter((club) => !club.relegated).length,
        clubs: clubs.map((club) => ({
          season: club.season,
          club: club.club,
          pointsAtStage: club.pointsAtStage,
          finalPosition: club.finalPosition,
        })),
      },
    ],
    seasons: seasonLabels.map((season) => ({
      season,
      compSeasonId: 1,
      table: clubs
        .filter((club) => club.season === season)
        .map((club) =>
          row(club.club, club.pointsAtStage, club.finalPosition, club.relegated, 20),
        ),
    })),
  };
}

test("the exception sentence handles zero surviving clubs by disappearing (F3)", () => {
  const facts = historyFacts(
    dataWithLineClubs([
      { season: "2000/01", club: "Down Club", pointsAtStage: 3, finalPosition: 19, relegated: true },
    ]),
  );
  assert.equal(facts.historyExceptionSeasonCount, "0");
  assert.equal(facts.historyExceptionSeason, "");

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const lines = renderHistoryLines(name, facts);
    assert.equal(lines.length, 4, `${name}: no exception line at zero clubs`);
    assert.ok(!lines.join("\n").includes("alone"), lines.join("\n"));
    assert.ok(!lines.join("\n").includes("Alene"), lines.join("\n"));
  }
});

test("the exception sentence handles one surviving club with no while-clause (F3)", () => {
  const facts = historyFacts(
    dataWithLineClubs([
      { season: "2000/01", club: "Lone Survivor", pointsAtStage: 5, finalPosition: 15, relegated: false },
    ]),
  );
  assert.equal(facts.historyExceptionSeasonCount, "1");
  assert.equal(facts.historyExceptionClubA, "Lone Survivor");

  const en = renderHistoryLines("copy.en.json", facts);
  assert.equal(en.length, 5);
  assert.ok(en[4].includes("(1 club)"), en[4]);
  assert.ok(en[4].includes("Lone Survivor"), en[4]);
  assert.ok(!en[4].includes("while"), en[4]);
  assert.ok(!en[4].includes("{{"), en[4]);
  assert.ok(!/  /.test(en[4]), en[4]);

  const da = renderHistoryLines("copy.da.json", facts);
  assert.equal(da.length, 5);
  assert.ok(da[4].includes("(1 klub)"), da[4]);
  assert.ok(!da[4].includes(" mens "), da[4]);
  assert.ok(!da[4].includes("{{"), da[4]);
});

/** A previous season whose stage-bottom three are exactly the rows given. */
function previousSeasonData(
  bottom: {
    club: string;
    pointsAtStage: number;
    finalPosition: number;
    relegated: boolean;
  }[],
  stageGameweek: number,
): HistoryData {
  // The other seventeen rows take the remaining final positions (so the
  // table always has exactly three relegated clubs, including a club
  // that finished 18th without ever sitting in the stage bottom three)
  // and stage positions 1–17.
  const bottomFinals = new Set(bottom.map((entry) => entry.finalPosition));
  const remainingFinals = Array.from({ length: 20 }, (_, index) => index + 1).filter(
    (position) => !bottomFinals.has(position),
  );
  const fillers = remainingFinals.map((finalPosition, index) =>
    row(
      `Filler ${index + 1}`,
      40,
      finalPosition,
      finalPosition > 17,
      index + 1,
    ),
  );
  return {
    stageGameweek,
    currentSeason: "2026/27",
    window: ["2025/26"],
    current: { club: "Manchester United", pointsAtStage: 40, position: 10 },
    lines: [
      {
        pointsLine: 40,
        clubsAtOrBelow: 0,
        relegated: 0,
        survived: 0,
        clubs: [],
      },
    ],
    seasons: [
      {
        season: "2025/26",
        compSeasonId: 777,
        table: [
          ...fillers,
          ...bottom.map((entry, index) =>
            row(
              entry.club,
              entry.pointsAtStage,
              entry.finalPosition,
              entry.relegated,
              18 + index,
            ),
          ),
        ],
      },
    ],
  };
}

test("the bottom sentence cannot lie at stage 32: 2 of the bottom 3 went down (F4, AC3)", () => {
  // QA's stage-32 scenario in 2025/26: Wolves (17 pts, 20th at the stage,
  // finished 20th, down), Burnley (20 pts, 19th, finished 19th, down) and
  // Tottenham (30 pts, 18th at the stage, finished 17th, stayed up). The
  // old copy claimed all three went down; the count form cannot.
  const facts = historyFacts(
    previousSeasonData(
      [
        { club: "Tottenham Hotspur", pointsAtStage: 30, finalPosition: 17, relegated: false },
        { club: "Burnley", pointsAtStage: 20, finalPosition: 19, relegated: true },
        { club: "Wolverhampton Wanderers", pointsAtStage: 17, finalPosition: 20, relegated: true },
      ],
      32,
    ),
  );
  assert.equal(facts.historyLastBottomCount, "3");
  assert.equal(facts.historyLastBottomRelegated, "2");
  assert.equal(facts.historyLastBottomClubA, "Wolverhampton Wanderers");
  assert.equal(facts.historyLastBottomClubB, "Burnley");
  assert.equal(facts.historyLastBottomClubC, "Tottenham Hotspur");

  const en = copyFile("copy.en.json") as { history: Record<string, string> };
  const enLine = fillTemplate(en.history.lastSeasonBottom, facts);
  assert.ok(enLine.includes("2 of the bottom 3"), enLine);
  assert.ok(enLine.includes("by scheduled round 32"), enLine);
  assert.ok(
    enLine.includes("Wolverhampton Wanderers (17 points, finished 20th)"),
    enLine,
  );
  assert.ok(
    enLine.includes("Tottenham Hotspur (30 points, finished 17th)"),
    enLine,
  );
  assert.ok(!enLine.includes("all 3"), enLine);

  const da = copyFile("copy.da.json") as { history: Record<string, string> };
  const daLine = fillTemplate(da.history.lastSeasonBottom, facts);
  assert.ok(daLine.includes("2 af de 3 klubber"), daLine);
  assert.ok(
    daLine.includes("Tottenham Hotspur (30 point, sluttede på 17. pladsen)"),
    daLine,
  );
  assert.ok(!daLine.includes("alle 3"), daLine);
});

test("the bottom sentence still says 3 of 3 when all three went down (F4, AC3)", () => {
  // The stage-15 shape: West Ham, Burnley and Wolves were the bottom
  // three at the stage and all three were relegated.
  const facts = historyFacts(
    previousSeasonData(
      [
        { club: "West Ham United", pointsAtStage: 13, finalPosition: 18, relegated: true },
        { club: "Burnley", pointsAtStage: 10, finalPosition: 19, relegated: true },
        { club: "Wolverhampton Wanderers", pointsAtStage: 2, finalPosition: 20, relegated: true },
      ],
      15,
    ),
  );
  assert.equal(facts.historyLastBottomRelegated, "3");

  const en = copyFile("copy.en.json") as { history: Record<string, string> };
  const enLine = fillTemplate(en.history.lastSeasonBottom, facts);
  assert.ok(enLine.includes("3 of the bottom 3"), enLine);

  const da = copyFile("copy.da.json") as { history: Record<string, string> };
  const daLine = fillTemplate(da.history.lastSeasonBottom, facts);
  assert.ok(daLine.includes("3 af de 3 klubber"), daLine);
});

test("both languages follow the selected match count and keep Christmas outcomes fixed", () => {
  assert.ok(history.previous);
  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const { history: templates } = copyFile(name) as { history: Record<string, string> };
    for (const [sample, form] of [[history.previous, status.form.previous], [history, status.form.current]] as const) {
      assert.equal(sample.matchesPlayed, form.played);
      assert.equal(sample.current.pointsAtStage, form.points);
      const facts = copyFacts(status, simulation, name === "copy.en.json" ? "en-GB" : "da-DK", undefined, sample);
      const hero = copyFile(name).hero as Record<string, string>;
      assert.match(fillTemplate(hero.referenceDate, facts), name === "copy.en.json"
        ? /4 December 2026 · before Coventry/ : /4. december 2026 · før Coventry/);
      const lines = renderHistoryLines(name, facts);
      assert.ok(lines[0].includes(String(form.played)));
      assert.ok(lines[1].includes(String(sample.lines[0].clubsAtOrBelow)));
      const note = fillTemplate(templates.christmas, facts);
      assert.match(note, /30 (of|af) 34/);
      assert.match(note, /25[. ]/);
      assert.match(note, /West Brom.*Sunderland.*Leicester.*Wolves/);
      assert.doesNotMatch(note, /2026\/27|%|\{\{/);
      const targetPoints = simulation.snapshots.current.rescueTarget?.points;
      assert.ok(targetPoints, "committed simulation carries the current rescue target");
      const targetLine = fillTemplate(templates.target, facts);
      assert.ok(
        targetLine.startsWith(
          `${targetPoints} ${name === "copy.en.json" ? "points" : "point"}`,
        ),
        targetLine,
      );
      assert.match(targetLine, /(advisory rescue target|vejledende redningsmål)/);
      assert.match(targetLine, /West Ham.*42.*2002\/03/);
    }
  }
});

/** Fixed synthetic history: 3 seasons, 6 comparable clubs, 3 survivors. */
function highlightFixture(): HistoryData {
  const clubs = [
    { season: "2019/20", club: "Alpha", pointsAtStage: 4, finalPosition: 15, relegated: false },
    { season: "2019/20", club: "Beta", pointsAtStage: 6, finalPosition: 18, relegated: true },
    { season: "2020/21", club: "Gamma", pointsAtStage: 5, finalPosition: 9, relegated: false },
    { season: "2020/21", club: "Delta", pointsAtStage: 6, finalPosition: 19, relegated: true },
    { season: "2021/22", club: "Epsilon", pointsAtStage: 3, finalPosition: 9, relegated: false },
    { season: "2021/22", club: "Zeta", pointsAtStage: 6, finalPosition: 20, relegated: true },
  ];
  const seasons = ["2019/20", "2020/21", "2021/22"].map((season, index) => ({
    season,
    compSeasonId: index + 1,
    table: [
      ...clubs
        .filter((club) => club.season === season)
        .map((club, rowIndex) =>
          row(club.club, club.pointsAtStage, club.finalPosition, club.relegated, 18 + rowIndex),
        ),
      row(`Above Line ${season}`, 20, 1, false, 1),
    ],
  }));
  return {
    stageGameweek: 10,
    matchesPlayed: 10,
    currentSeason: "2026/27",
    window: ["2019/20", "2020/21", "2021/22"],
    current: { club: "Club X", pointsAtStage: 6, position: 18 },
    lines: [
      {
        pointsLine: 6,
        clubsAtOrBelow: clubs.length,
        relegated: 3,
        survived: 3,
        clubs: clubs.map(({ season, club, pointsAtStage, finalPosition }) => ({
          season,
          club,
          pointsAtStage,
          finalPosition,
        })),
      },
    ],
    seasons,
  };
}

test("historyHighlight shows one observed point and its best survivor (AC1, AC2)", () => {
  const data = highlightFixture();
  const snapshot: HistorySnapshot = { played: 10, points: 6 };
  assert.equal(historySnapshotMatches(data, snapshot), true);

  const highlight = historyHighlight(data, snapshot);
  assert.ok(highlight);
  assert.equal(highlight.line.pointsLine, 6);
  assert.equal(highlight.clubsAtOrBelow, 6);
  assert.equal(highlight.relegated, 3);
  assert.equal(highlight.survived, 3);
  // Lowest final position wins; Gamma beats Epsilon on the earliest season.
  assert.deepEqual(highlight.bestSurvivor, {
    season: "2020/21",
    club: "Gamma",
    finalPosition: 9,
  });

  const facts = historyFacts(data);
  assert.equal(facts.historyBestSurvivorSeason, "2020/21");
  assert.equal(facts.historyBestSurvivorClub, "Gamma");
  assert.equal(facts.historyBestSurvivorFinalOrdinal, "9th");
  assert.equal(facts.historyBestSurvivorFinalPosition, "9");

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as {
      history: { highlight: Record<string, string> };
    };
    const comparison = fillTemplate(copy.history.highlight.comparison, facts);
    const rateLabel = fillTemplate(copy.history.highlight.rateLabel, facts);
    const rateScope = fillTemplate(copy.history.highlight.rateScope, facts);
    const survivor = fillTemplate(copy.history.highlight.bestSurvivor, facts);
    assert.ok(!comparison.includes("{{") && !comparison.includes("undefined"));
    assert.ok(!survivor.includes("{{") && !survivor.includes("undefined"));
    assert.doesNotMatch(comparison, /completed seasons|after \d+ matches|efter \d+ kampe/i);
    assert.ok(!comparison.includes("after matchday") && !comparison.includes("efter spillerunde"));
    assert.ok(rateScope.includes("2019/20") && rateScope.includes("2021/22"), rateScope);
    assert.ok(survivor.includes("Gamma") && survivor.includes("2020/21"), survivor);
    if (name === "copy.en.json") {
      assert.ok(comparison.includes("3 of 6"), comparison);
      assert.ok(rateLabel.includes("6 points"), rateLabel);
      assert.ok(rateLabel.includes("after 10 matches"), rateLabel);
      assert.ok(!comparison.includes("after matchday"), comparison);
      assert.ok(survivor.includes("9th"), survivor);
    } else {
      assert.ok(comparison.includes("3 af 6"), comparison);
      assert.ok(rateLabel.includes("6 point"), rateLabel);
      assert.ok(rateLabel.includes("efter 10 kampe"), rateLabel);
      assert.ok(!comparison.includes("efter spillerunde"), comparison);
      assert.ok(survivor.includes("9. pladsen"), survivor);
    }
  }

  const component = readFileSync(
    ROOT.pathname + "src/components/archive/HistoryHighlight.tsx",
    "utf8",
  );
  assert.ok(component.includes("historyHighlight(selected, data)"));
  assert.ok(component.includes("if (!selected || !highlight) return null;"));
  assert.ok(component.includes("copy.history.highlight.comparison"));
  assert.ok(component.includes("copy.history.highlight.bestSurvivor"));
  assert.ok(!component.includes("copy.history.highlight.note"));
  assert.ok(component.includes("copy.history.highlight.eyebrow"));
  assert.ok(component.includes("highlight.bestSurvivor"));
});

test("historyRelegationRate rounds observed relegation rates and rejects a zero denominator (#89)", () => {
  assert.equal(historyRelegationRate({ relegated: 32, clubsAtOrBelow: 45 }), 71);
  assert.equal(historyRelegationRate({ relegated: 1, clubsAtOrBelow: 3 }), 33);
  assert.equal(historyRelegationRate({ relegated: 2, clubsAtOrBelow: 3 }), 67);
  assert.equal(historyRelegationRate({ relegated: 0, clubsAtOrBelow: 45 }), 0);
  assert.equal(historyRelegationRate({ relegated: 32, clubsAtOrBelow: 0 }), null);
  assert.equal(historyRelegationRate(null), null);
  assert.equal(historyRelegationRate(undefined), null);

  const present = historyHighlight(history, {
    played: history.matchesPlayed ?? history.stageGameweek,
    points: history.current.pointsAtStage,
  });
  assert.ok(present, "committed present history yields a highlight");
  assert.equal(
    historyRelegationRate(present),
    Math.round((present.relegated / present.clubsAtOrBelow) * 100),
  );

  assert.ok(history.previous, "committed history carries the previous snapshot");
  const previous = historyHighlight(history.previous, {
    played: history.previous.matchesPlayed ?? history.previous.stageGameweek,
    points: history.previous.current.pointsAtStage,
  });
  assert.ok(previous, "committed previous history yields a highlight");
  assert.equal(
    historyRelegationRate(previous),
    Math.round((previous.relegated / previous.clubsAtOrBelow) * 100),
  );
});

test("history highlight shows the observed rate with dedicated copy in both languages (#89)", () => {
  const en = copyFile("copy.en.json") as {
    history: { highlight: Record<string, string> };
  };
  const da = copyFile("copy.da.json") as {
    history: { highlight: Record<string, string> };
  };
  assert.deepEqual(
    Object.keys(en.history.highlight),
    Object.keys(da.history.highlight),
    "copy.en.json and copy.da.json share the same highlight keys in order",
  );

  const keys = ["books", "rateLabel", "rateScope", "rateNote"] as const;
  for (const key of keys) {
    for (const [name, copy] of [["copy.en.json", en], ["copy.da.json", da]] as const) {
      const value = copy.history.highlight[key];
      assert.equal(typeof value, "string", `${name}: history.highlight.${key}`);
      assert.ok(
        value.trim().length > 0,
        `${name}: history.highlight.${key} must not be empty`,
      );
      assert.ok(
        !/\d/.test(value),
        `${name}: history.highlight.${key} must use placeholders, not digits: ${value}`,
      );
    }
  }
  assert.match(en.history.highlight.rateLabel, /\{\{historyPointsLine\}\}/);
  assert.match(en.history.highlight.rateLabel, /\{\{historyStage\}\}/);
  assert.match(en.history.highlight.rateScope, /\{\{historySeasonCount\}\}/);
  assert.match(en.history.highlight.rateScope, /\{\{historyWindowStart\}\}/);
  assert.match(en.history.highlight.rateScope, /\{\{historyWindowEnd\}\}/);
  assert.match(en.history.highlight.rateNote, /not the model forecast/i);
  assert.match(da.history.highlight.rateNote, /ikke modellens prognose/i);

  const facts = historyFacts(highlightFixture());
  for (const [name, copy] of [["copy.en.json", en], ["copy.da.json", da]] as const) {
    for (const key of ["comparison", ...keys]) {
      const line = fillTemplate(copy.history.highlight[key], facts);
      assert.ok(
        !line.includes("{{") && !line.includes("undefined"),
        `${name}: history.highlight.${key}: ${line}`,
      );
    }
  }

  const committedFacts = historyFacts(history);
  assert.match(
    committedFacts.historyRelegated ?? "",
    /^\d+$/,
    "historyFacts must expose historyRelegated as a number",
  );
  assert.match(
    committedFacts.historyClubsAtOrBelow ?? "",
    /^\d+$/,
    "historyFacts must expose historyClubsAtOrBelow as a number",
  );
  const expectedRelegated = committedFacts.historyRelegated;
  const expectedClubsAtOrBelow = committedFacts.historyClubsAtOrBelow;
  const relegated = Number(expectedRelegated);
  const clubsAtOrBelow = Number(expectedClubsAtOrBelow);
  const selectedLine =
    history.lines.find((entry) => entry.pointsLine === history.current.pointsAtStage) ??
    history.lines[0];
  assert.ok(selectedLine, "committed history has a points line");
  assert.equal(relegated, selectedLine.relegated);
  assert.equal(clubsAtOrBelow, selectedLine.clubsAtOrBelow);
  assert.ok(clubsAtOrBelow > 0, "historyClubsAtOrBelow must be positive");
  assert.equal(
    historyRelegationRate({ relegated, clubsAtOrBelow }),
    Math.round((relegated / clubsAtOrBelow) * 100),
  );
  const committedEn = fillTemplate(en.history.highlight.comparison, committedFacts);
  const committedDa = fillTemplate(da.history.highlight.comparison, committedFacts);
  assert.ok(
    committedEn.includes(`${expectedRelegated} of ${expectedClubsAtOrBelow}`),
    committedEn,
  );
  assert.ok(
    committedDa.includes(`${expectedRelegated} af ${expectedClubsAtOrBelow}`),
    committedDa,
  );
  for (const line of [committedEn, committedDa]) {
    assert.doesNotMatch(line, /completed seasons|after \d+ matches|efter \d+ kampe/i, line);
    assert.ok(!line.includes("after matchday") && !line.includes("efter spillerunde"), line);
  }
  assert.doesNotMatch(committedEn, /1995\/96|2025\/26|31 completed seasons/i, committedEn);
  assert.doesNotMatch(committedDa, /1995\/96|2025\/26|31 afsluttede sæsoner/i, committedDa);

  const component = readFileSync(
    ROOT.pathname + "src/components/archive/HistoryHighlight.tsx",
    "utf8",
  );
  for (const needle of [
    "historyRelegationRate",
    "copy.history.highlight.books",
    "copy.history.highlight.rateLabel",
    "copy.history.highlight.rateScope",
    "copy.history.highlight.rateNote",
  ]) {
    assert.ok(component.includes(needle), `HistoryHighlight needs ${needle}`);
  }
  assert.ok(component.includes("type-stat"), "rate renders with type-stat");
  assert.ok(component.includes("text-gold"), "rate uses the gold tone");
  assert.ok(!component.includes("text-alarm"), "rate is not the alarm red signal");
  assert.doesNotMatch(
    component,
    /\b\d+(?:[.,]\d+)?\s*%/,
    "HistoryHighlight has no hardcoded percentage",
  );
  assert.doesNotMatch(
    component,
    /41[.,]1/,
    "HistoryHighlight does not hardcode the model forecast",
  );
});

test("historyHighlight hides zero comparable clubs and omits zero survivors cleanly (AC2)", () => {
  const noComparable: HistoryData = {
    stageGameweek: 5,
    matchesPlayed: 5,
    currentSeason: "2026/27",
    window: ["2020/21"],
    current: { club: "Club X", pointsAtStage: 3, position: 20 },
    lines: [
      { pointsLine: 3, clubsAtOrBelow: 0, relegated: 0, survived: 0, clubs: [] },
    ],
    seasons: [
      {
        season: "2020/21",
        compSeasonId: 1,
        table: [row("Only Club", 27, 1, false, 1)],
      },
    ],
  };
  assert.equal(historyHighlight(noComparable, { played: 5, points: 3 }), null);
  const emptyFacts = historyFacts(noComparable);
  assert.equal(emptyFacts.historyClubsAtOrBelow, "0");
  assert.equal(emptyFacts.historyBestSurvivorSeason, "");
  assert.equal(emptyFacts.historyBestSurvivorClub, "");
  assert.equal(emptyFacts.historyBestSurvivorFinalOrdinal, "");
  assert.equal(emptyFacts.historyBestSurvivorFinalPosition, "");
  for (const value of Object.values(emptyFacts)) {
    assert.ok(!value.includes("undefined"), value);
    assert.ok(!value.includes("{{"), value);
  }

  const zeroSurvivors: HistoryData = {
    stageGameweek: 8,
    matchesPlayed: 8,
    currentSeason: "2026/27",
    window: ["2020/21", "2021/22"],
    current: { club: "Club X", pointsAtStage: 4, position: 20 },
    lines: [
      {
        pointsLine: 4,
        clubsAtOrBelow: 2,
        relegated: 2,
        survived: 0,
        clubs: [
          { season: "2020/21", club: "Down A", pointsAtStage: 4, finalPosition: 19 },
          { season: "2021/22", club: "Down B", pointsAtStage: 4, finalPosition: 20 },
        ],
      },
    ],
    seasons: [
      {
        season: "2020/21",
        compSeasonId: 1,
        table: [row("Down A", 4, 19, true, 19), row("High A", 20, 1, false, 1)],
      },
      {
        season: "2021/22",
        compSeasonId: 2,
        table: [row("Down B", 4, 20, true, 20), row("High B", 21, 2, false, 2)],
      },
    ],
  };
  const zero = historyHighlight(zeroSurvivors, { played: 8, points: 4 });
  assert.ok(zero);
  assert.equal(zero.clubsAtOrBelow, 2);
  assert.equal(zero.relegated, 2);
  assert.equal(zero.survived, 0);
  assert.equal(zero.bestSurvivor, null);

  const zeroFacts = historyFacts(zeroSurvivors);
  assert.equal(zeroFacts.historyBestSurvivorSeason, "");
  assert.equal(zeroFacts.historyBestSurvivorClub, "");
  assert.equal(zeroFacts.historyBestSurvivorFinalOrdinal, "");
  assert.equal(zeroFacts.historyBestSurvivorFinalPosition, "");

  const en = copyFile("copy.en.json") as {
    history: { highlight: Record<string, string> };
  };
  const comparison = fillTemplate(en.history.highlight.comparison, zeroFacts);
  assert.ok(comparison.includes("2 of 2"), comparison);
  assert.ok(!comparison.includes("{{") && !comparison.includes("undefined"));

  const company = readFileSync(
    ROOT.pathname + "src/components/archive/CompanyYouKeep.tsx",
    "utf8",
  );
  assert.ok(company.includes("copy.history.noComparable"));
  const highlightComponent = readFileSync(
    ROOT.pathname + "src/components/archive/HistoryHighlight.tsx",
    "utf8",
  );
  assert.ok(highlightComponent.includes("bestSurvivorLine ?"));
});

test("historyHighlight returns null when history and selected snapshot mismatch (AC3)", () => {
  const data = highlightFixture();
  const matching: HistorySnapshot = { played: 10, points: 6 };
  assert.equal(historySnapshotMatches(data, matching), true);
  assert.ok(historyHighlight(data, matching));

  for (const snapshot of [
    { played: 11, points: 6 },
    { played: 10, points: 7 },
    { played: 9, points: 5 },
  ]) {
    assert.equal(historySnapshotMatches(data, snapshot), false, JSON.stringify(snapshot));
    assert.equal(historyHighlight(data, snapshot), null, JSON.stringify(snapshot));
  }
  assert.equal(historyHighlight(data, null), null);
  assert.equal(historyHighlight(null, matching), null);

  const company = readFileSync(
    ROOT.pathname + "src/components/archive/CompanyYouKeep.tsx",
    "utf8",
  );
  assert.ok(company.includes("historySnapshotMatches(selected, data)"));
  assert.ok(company.includes("copy.history.mismatch"));
  assert.ok(company.includes("!matches ?"));
  const highlightComponent = readFileSync(
    ROOT.pathname + "src/components/archive/HistoryHighlight.tsx",
    "utf8",
  );
  assert.ok(highlightComponent.includes("historyHighlight(selected, data)"));
  assert.ok(highlightComponent.includes("if (!selected || !highlight) return null;"));

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as {
      history: { mismatch: string; noComparable: string };
    };
    for (const text of [copy.history.mismatch, copy.history.noComparable]) {
      assert.ok(text.length > 0, `${name} mismatch copy must not be empty`);
      assert.ok(!text.includes("{{") && !text.includes("undefined"), text);
    }
  }
});

test("the previous-round view follows history.previous and hides mismatches (AC4)", () => {
  const previousData: HistoryData = {
    stageGameweek: 9,
    matchesPlayed: 9,
    currentSeason: "2026/27",
    window: ["2020/21"],
    current: { club: "Club X", pointsAtStage: 5, position: 19 },
    lines: [
      {
        pointsLine: 5,
        clubsAtOrBelow: 2,
        relegated: 1,
        survived: 1,
        clubs: [
          { season: "2020/21", club: "Previous Survivor", pointsAtStage: 4, finalPosition: 14 },
          { season: "2020/21", club: "Previous Down", pointsAtStage: 5, finalPosition: 18 },
        ],
      },
    ],
    seasons: [
      {
        season: "2020/21",
        compSeasonId: 1,
        table: [
          row("Previous Survivor", 4, 14, false, 19),
          row("Previous Down", 5, 18, true, 20),
          row("Previous High", 30, 1, false, 1),
        ],
      },
    ],
  };
  const currentData: HistoryData = { ...highlightFixture(), previous: previousData };

  const currentHighlight = historyHighlight(currentData, { played: 10, points: 6 });
  assert.ok(currentHighlight);
  assert.equal(currentHighlight.bestSurvivor?.club, "Gamma");

  const previousHighlight = historyHighlight(currentData.previous, {
    played: 9,
    points: 5,
  });
  assert.ok(previousHighlight);
  assert.equal(previousHighlight.clubsAtOrBelow, 2);
  assert.equal(previousHighlight.relegated, 1);
  assert.equal(previousHighlight.survived, 1);
  assert.deepEqual(previousHighlight.bestSurvivor, {
    season: "2020/21",
    club: "Previous Survivor",
    finalPosition: 14,
  });
  assert.equal(
    historyHighlight(currentData.previous, { played: 10, points: 6 }),
    null,
    "previous history must not show against the current snapshot",
  );
  assert.equal(
    historyHighlight(undefined, { played: 9, points: 5 }),
    null,
    "missing previous history is hidden",
  );

  const previousFacts = historyFacts(previousData);
  assert.equal(previousFacts.historyStage, "9");
  assert.equal(previousFacts.historyBestSurvivorSeason, "2020/21");
  assert.equal(previousFacts.historyBestSurvivorClub, "Previous Survivor");
  assert.equal(previousFacts.historyBestSurvivorFinalOrdinal, "14th");
  const en = copyFile("copy.en.json") as {
    history: { highlight: Record<string, string> };
  };
  assert.ok(
    fillTemplate(en.history.highlight.comparison, previousFacts).includes(
      "1 of 2",
    ),
  );
  assert.ok(
    fillTemplate(en.history.highlight.rateLabel, previousFacts).includes(
      "after 9 matches",
    ),
  );
  assert.ok(
    fillTemplate(en.history.highlight.bestSurvivor, previousFacts).includes(
      "Previous Survivor",
    ),
  );

  for (const file of [
    "src/components/archive/HistoryHighlight.tsx",
    "src/components/archive/CompanyYouKeep.tsx",
  ]) {
    const source = readFileSync(ROOT.pathname + file, "utf8");
    assert.ok(
      source.includes("isPresentDay ? history : history.previous"),
      `${file}: selects history.previous for the previous-round view`,
    );
    assert.ok(
      source.includes("useSnapshot()"),
      `${file}: reads the selected snapshot`,
    );
  }
  const company = readFileSync(
    ROOT.pathname + "src/components/archive/CompanyYouKeep.tsx",
    "utf8",
  );
  assert.ok(company.includes("copy.history.mismatch"));
  assert.ok(company.includes("!matches ?"));
});

test("the highlight anchor targets company-you-keep and the rail says Stats & records (AC5)", () => {
  const highlight = readFileSync(
    ROOT.pathname + "src/components/archive/HistoryHighlight.tsx",
    "utf8",
  );
  assert.equal((highlight.match(/<a\b/g) ?? []).length, 1, "one anchor only");
  assert.ok(highlight.includes('href="#company-you-keep"'));
  assert.ok(highlight.includes("focus-visible:outline"));
  assert.ok(highlight.includes("min-h-11"));

  const company = readFileSync(
    ROOT.pathname + "src/components/archive/CompanyYouKeep.tsx",
    "utf8",
  );
  assert.ok(company.includes('id="company-you-keep"'));
  assert.ok(company.includes("scroll-mt-[var(--chrome-offset)]"));

  const sectionNav = readFileSync(
    ROOT.pathname + "src/lib/section-nav.ts",
    "utf8",
  );
  assert.ok(
    sectionNav.includes('{ id: "section-screams", index: "05", label: "Stats & records" }'),
  );
  assert.ok(!sectionNav.includes('label: "Screams"'));

  const page = readFileSync(ROOT.pathname + "src/app/page.tsx", "utf8");
  const hero = page.indexOf("<HeroBarometer />");
  const highlightAt = page.indexOf("<HistoryHighlight />");
  const radar = page.indexOf("<CrisisRadar />");
  assert.ok(hero >= 0, "HeroBarometer renders");
  assert.ok(highlightAt > hero, "HistoryHighlight renders after HeroBarometer");
  assert.ok(radar > highlightAt, "HistoryHighlight renders before CrisisRadar");
  assert.ok(page.includes('import { HistoryHighlight } from "@/components/archive/HistoryHighlight"'));
});

test("section 05 separates the four observed facts from the two model projections (AC6)", () => {
  const rows: StatRow[] = [
    ["Last result value", "Last result label"],
    ["Points value", "Points label"],
    ["Conceded value", "Conceded label"],
    ["Simulated value", "Simulated label"],
    ["Record value", "Record label"],
    ["Exposure value", "Exposure label"],
  ];
  const grouped = groupScreamStats(rows);
  assert.deepEqual(grouped.observed, [rows[0], rows[1], rows[2], rows[4]]);
  assert.deepEqual(grouped.modelled, [rows[3], rows[5]]);
  assert.equal(grouped.observed.length, 4);
  assert.equal(grouped.modelled.length, 2);
  assert.deepEqual(
    [...grouped.observed, ...grouped.modelled].map(([value, label]) => `${value}|${label}`).sort(),
    rows.map(([value, label]) => `${value}|${label}`).sort(),
    "grouping must not alter any stat value or label",
  );

  const page = readFileSync(ROOT.pathname + "src/app/page.tsx", "utf8");
  assert.ok(page.includes("groupScreamStats(screamStats)"));
  assert.ok(page.includes("currentStats(") && page.includes("previousStats("));
  for (const key of [
    "observedEyebrow",
    "observedTitle",
    "observedTag",
    "modelledEyebrow",
    "modelledTitle",
    "modelledTag",
  ]) {
    assert.ok(page.includes(`copy.screams.${key}`), `page renders screams.${key}`);
  }
  assert.ok(!page.includes("copy.screams.observedNote"));
  assert.ok(!page.includes("copy.screams.modelledNote"));
  assert.ok(page.includes("groupedScreamStats.observed.map"));
  assert.ok(page.includes("groupedScreamStats.modelled.map"));
});

test("new highlight and section-05 copy exist in both languages without numeric literals (AC7)", () => {
  const newKeys = {
    historyHighlight: [
      "eyebrow",
      "comparison",
      "bestSurvivor",
      "link",
    ],
    history: ["mismatch", "noComparable"],
    screams: [
      "observedEyebrow",
      "observedTitle",
      "observedTag",
      "modelledEyebrow",
      "modelledTitle",
      "modelledTag",
    ],
  } as const;
  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as {
      history: Record<string, unknown> & { highlight: Record<string, string> };
      screams: Record<string, string>;
    };
    for (const key of newKeys.historyHighlight) {
      assert.equal(typeof copy.history.highlight[key], "string", `${name}: history.highlight.${key}`);
    }
    for (const key of newKeys.history) {
      assert.equal(typeof copy.history[key], "string", `${name}: history.${key}`);
    }
    for (const key of newKeys.screams) {
      assert.equal(typeof copy.screams[key], "string", `${name}: screams.${key}`);
    }
    assert.equal(copy.history.highlight.note, undefined, `${name}: history.highlight.note removed`);
    assert.equal(copy.screams.observedNote, undefined, `${name}: screams.observedNote removed`);
    assert.equal(copy.screams.modelledNote, undefined, `${name}: screams.modelledNote removed`);
    const values = [
      ...newKeys.historyHighlight.map((key) => copy.history.highlight[key]),
      ...newKeys.history.map((key) => String(copy.history[key])),
      ...newKeys.screams.map((key) => copy.screams[key]),
    ];
    for (const value of values) {
      assert.ok(!/\d/.test(value), `${name}: copy must use placeholders, not numbers: ${value}`);
    }
  }
});

test("committed history exposes density, same-position and halfway recomputable from its own rows (#68 AC3/AC4)", () => {
  assert.ok(history.density, "density aggregate is present");
  assert.ok(history.density.seasons.every((season) => season.gap >= 0));
  assert.equal(history.density.seasons.length, history.seasons.length);

  const gaps = history.density.seasons.map((season) => season.gap).sort((a, b) => a - b);
  const middle = Math.floor(gaps.length / 2);
  const medianGap =
    gaps.length % 2 === 1
      ? gaps[middle]
      : (gaps[middle - 1] + gaps[middle]) / 2;
  assert.equal(history.density.medianGap, medianGap);
  assert.ok(history.density.current);
  assert.equal(
    history.density.matchingCount,
    history.density.seasons.filter(
      (season) => season.gap === history.density?.current?.gap,
    ).length,
  );
  assert.deepEqual(
    history.density.matchingSeasons,
    history.density.seasons
      .filter((season) => season.gap === history.density?.current?.gap)
      .map((season) => season.season),
  );

  for (const season of history.seasons) {
    assert.equal(season.sameRound?.length, 20, `${season.season}: same-round table`);
    const rows = season.sameRound ?? [];
    const p18 = rows[17].points;
    const within3 = rows
      .slice(0, 17)
      .filter((row) => row.points - p18 >= 0 && row.points - p18 <= 3).length;
    const within6 = rows
      .slice(0, 17)
      .filter((row) => row.points - p18 >= 0 && row.points - p18 <= 6).length;
    assert.equal(season.density?.gap, rows[16].points - rows[19].points);
    assert.equal(season.density?.clubsWithin3, within3);
    assert.equal(season.density?.clubsWithin6, within6);
  }

  assert.ok(history.samePosition);
  assert.equal(history.samePosition.position, history.current.position);
  assert.equal(history.samePosition.matchesPlayed, history.matchesPlayed);
  for (const club of history.samePosition.clubs) {
    const season = history.seasons.find((entry) => entry.season === club.season);
    assert.ok(season);
    const row = season.sameRound?.find(
      (candidate) => candidate.position === history.current.position,
    );
    assert.ok(row, `${club.season}: position ${history.current.position}`);
    assert.equal(club.club, row.club);
    assert.equal(club.pointsAtStage, row.points);
  }

  assert.ok(history.halfway);
  assert.equal(history.halfway.matchesPlayed, 19);
  assert.equal(history.halfway.stage, 19);
  assert.equal(history.samePosition.stageGameweek, history.stageGameweek);
  assert.equal(history.samePosition.matchesPlayed, history.matchesPlayed);
  const bySeason = new Map(
    history.seasons.map((season) => [
      season.season,
      new Set(season.table.map((row) => row.club)),
    ]),
  );
  const previousOf = (label: string) => {
    const year = Number(label.slice(0, 4)) - 1;
    return `${year}/${String((year + 1) % 100).padStart(2, "0")}`;
  };
  for (const [group, expectedPromoted] of [
    [history.halfway.promoted, true],
    [history.halfway.established, false],
  ] as const) {
    for (const club of group.clubs) {
      const predecessor = bySeason.get(previousOf(club.season));
      assert.ok(predecessor, `${club.season}: predecessor must exist for classified clubs`);
      assert.equal(
        !predecessor.has(club.club),
        expectedPromoted,
        `${club.season} ${club.club} promoted=${expectedPromoted}`,
      );
    }
  }
  for (const club of history.halfway.unknownClubs ?? []) {
    assert.equal(
      bySeason.has(previousOf(club.season)),
      false,
      `${club.season}: unknown only when the predecessor is missing`,
    );
  }
});

test("rescue copy follows the selected snapshot and labels missing forecasts (#68 AC8)", () => {
  assert.ok(history.previous);
  const currentTarget = simulation.snapshots.current.rescueTarget;
  const previousTarget = simulation.snapshots.previous.rescueTarget;
  assert.ok(currentTarget && previousTarget, "committed simulation carries rescue targets");

  const currentPath = rescuePath({
    target: currentTarget.points,
    points: status.form.current.points,
    played: status.form.current.played,
  });
  const currentFacts = copyFacts(
    status,
    simulation,
    "en-GB",
    undefined,
    history,
    "current",
  );
  assert.equal(currentFacts.rescueTarget, String(currentTarget.points));
  assert.equal(currentFacts.rescuePointsNeeded, String(currentPath.pointsNeeded));
  assert.equal(currentFacts.rescueRemaining, String(currentPath.remainingMatches));
  assert.equal(
    currentFacts.rescueRequiredPpg,
    currentPath.requiredPpg?.toFixed(2),
  );
  assert.equal(
    currentFacts.rescueCurrentPpg,
    currentPath.currentPpg?.toFixed(2),
  );
  assert.equal(currentFacts.rescueMedian, String(currentTarget.median));
  assert.equal(currentFacts.rescueRuns, String(currentTarget.runs));

  const previousPath = rescuePath({
    target: previousTarget.points,
    points: status.form.previous.points,
    played: status.form.previous.played,
  });
  const previousFacts = copyFacts(
    status,
    simulation,
    "en-GB",
    undefined,
    history.previous,
    "previous",
  );
  assert.equal(previousFacts.rescueTarget, String(previousTarget.points));
  assert.equal(previousFacts.rescuePointsNeeded, String(previousPath.pointsNeeded));
  assert.equal(previousFacts.rescueRemaining, String(previousPath.remainingMatches));
  assert.equal(previousFacts.rescueRequiredPpg, previousPath.requiredPpg?.toFixed(2));
  assert.equal(previousFacts.rescueCurrentPpg, previousPath.currentPpg?.toFixed(2));
  assert.equal(previousFacts.targetPoints, String(previousTarget.points));

  for (const [label, selectedFacts, path, target] of [
    ["current", currentFacts, currentPath, currentTarget],
    ["previous", previousFacts, previousPath, previousTarget],
  ] as const) {
    assert.equal(selectedFacts.targetPoints, String(target.points));
    assert.ok(
      selectedFacts.requiredPaceLine.includes(`${target.points} points`),
      `${label}: ${selectedFacts.requiredPaceLine}`,
    );
    assert.ok(
      selectedFacts.requiredPaceLine.includes(
        `${path.pointsNeeded} needed`,
      ),
      `${label}: ${selectedFacts.requiredPaceLine}`,
    );
    assert.ok(
      selectedFacts.requiredPaceLine.includes(
        `${path.requiredPpg?.toFixed(2)} PPG from ${path.remainingMatches} fixtures`,
      ),
      `${label}: ${selectedFacts.requiredPaceLine}`,
    );
  }

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as {
      screams: Record<string, string>;
      history: {
        density: Record<string, string>;
        samePosition: Record<string, string>;
        halfway: Record<string, string>;
      };
    };
    for (const template of [
      copy.screams.rescueReady,
      copy.screams.rescueReached,
      copy.screams.rescueImpossible,
      copy.screams.rescueMethod,
      copy.history.density.gapLine,
      copy.history.density.clubsLine,
      copy.history.density.recordIncomplete,
      copy.history.samePosition.line,
      copy.history.halfway.line,
    ]) {
      const resolved = fillTemplate(template, currentFacts);
      assert.ok(!resolved.includes("{{"), `${name}: ${resolved}`);
      assert.ok(!resolved.includes("undefined"), `${name}: ${resolved}`);
    }
    assert.equal(copy.screams.rescueMissing.includes("{{"), false);
    assert.ok(copy.screams.rescueMissing.length > 0);
  }

  const missing = JSON.parse(JSON.stringify(simulation)) as Simulation;
  delete missing.snapshots.current.rescueTarget;
  delete missing.snapshots.previous.rescueTarget;
  const missingFacts = copyFacts(status, missing, "en-GB", undefined, history);
  assert.equal(missingFacts.rescueTarget, "");
  assert.equal(missingFacts.rescuePointsNeeded, "");
  assert.equal(missingFacts.rescueRequiredPpg, "");
  const en = copyFile("copy.en.json") as { screams: Record<string, string> };
  const missingMessage = fillTemplate(en.screams.rescueMissing, missingFacts);
  assert.ok(missingMessage.toLowerCase().includes("no forecast"), missingMessage);

  const page = readFileSync(ROOT.pathname + "src/app/page.tsx", "utf8");
  assert.ok(page.includes("<SurvivalPath />"));
  assert.ok(page.includes("copy.screams.intro"));
  assert.ok(page.includes("copy.screams.sourceNote"));
  const pathComponent = readFileSync(
    ROOT.pathname + "src/components/sections/SurvivalPath.tsx",
    "utf8",
  );
  for (const needle of [
    "simulation.snapshots.current",
    "simulation.snapshots.previous",
    "status.form.previous",
    "rescuePath(",
    "path.hasForecast",
    "path.currentPpg !== null",
    "copy.screams.rescueMissing",
    "copy.screams.rescueMethod",
    "copy.screams.rescueReadyNoRate",
    "copy.screams.rescueReachedNoRate",
    "history.previous",
  ]) {
    assert.ok(pathComponent.includes(needle), `SurvivalPath needs ${needle}`);
  }
  const archive = readFileSync(
    ROOT.pathname + "src/components/sections/CursedArchive.tsx",
    "utf8",
  );
  assert.ok(archive.includes("<BottomDensity />"));
  const densityComponent = readFileSync(
    ROOT.pathname + "src/components/archive/BottomDensity.tsx",
    "utf8",
  );
  for (const needle of [
    "history.previous",
    "historySnapshotMatches(selected, data)",
    "copy.history.density.recordShared",
    "copy.history.density.sharedLineOne",
    "copy.history.density.recordIncomplete",
    "copy.history.density.unitedLine",
    "fillTemplate(copy.history.density.gapLine, COPY_FACTS)",
  ]) {
    assert.ok(densityComponent.includes(needle), `BottomDensity needs ${needle}`);
  }
  const company = readFileSync(
    ROOT.pathname + "src/components/archive/CompanyYouKeep.tsx",
    "utf8",
  );
  for (const needle of [
    "copy.history.samePosition.title",
    "fillTemplate(copy.history.samePosition.line, COPY_FACTS)",
    "copy.history.halfway.title",
    "fillTemplate(copy.history.halfway.line, COPY_FACTS)",
    "copy.history.halfway.excludedOne",
  ]) {
    assert.ok(company.includes(needle), `CompanyYouKeep needs ${needle}`);
  }
});

test("density and halfway copy use singular grammar at one match/saison (#68)", () => {
  const data = JSON.parse(JSON.stringify(history)) as HistoryData;
  assert.ok(data.density && data.halfway);
  data.density.matchingCount = 1;
  data.density.matchingSeasons = ["2024/25"];
  data.density.recordKind = "shared";
  data.density.shared = true;
  data.density.coverageComplete = true;
  data.halfway.unknownExcluded = 1;
  const factsWithOne = historyFacts(data);
  assert.equal(factsWithOne.historyDensityMatchingCount, "1");
  assert.equal(factsWithOne.historyHalfwayUnknownExcluded, "1");

  const en = copyFile("copy.en.json") as {
    history: {
      density: Record<string, string>;
      halfway: Record<string, string>;
    };
  };
  const da = copyFile("copy.da.json") as {
    history: {
      density: Record<string, string>;
      halfway: Record<string, string>;
    };
  };
  assert.equal(
    fillTemplate(en.history.density.sharedLineOne, factsWithOne),
    "1 completed season shares this gap: 2024/25.",
  );
  assert.equal(
    fillTemplate(da.history.density.sharedLineOne, factsWithOne),
    "1 afsluttet sæson deler denne afstand: 2024/25.",
  );
  assert.equal(en.history.density.recordUnique, undefined);
  assert.equal(da.history.density.recordUnique, undefined);
  assert.equal(
    fillTemplate(en.history.halfway.excludedOne, factsWithOne),
    "1 club is excluded because the preceding season is missing, so promotion cannot be verified.",
  );
  assert.equal(
    fillTemplate(da.history.halfway.excludedOne, factsWithOne),
    "1 klub udelades, fordi forgængersæsonen mangler, så oprykkerstatus ikke kan verificeres.",
  );
});

test("rescue copy omits the current rate before any match is played (#68)", () => {
  const zeroPlayed = JSON.parse(JSON.stringify(status)) as typeof status;
  zeroPlayed.form.current.played = 0;
  zeroPlayed.form.current.points = 0;
  const zeroFacts = copyFacts(zeroPlayed, simulation, "en-GB");
  assert.equal(zeroFacts.rescueCurrentPpg, "");
  assert.equal(zeroFacts.rescueRemaining, "38");

  for (const name of ["copy.en.json", "copy.da.json"] as const) {
    const copy = copyFile(name) as { screams: Record<string, string> };
    for (const key of ["rescueReadyNoRate", "rescueReachedNoRate"] as const) {
      const resolved = fillTemplate(copy.screams[key], zeroFacts);
      assert.equal(typeof copy.screams[key], "string", `${name}: ${key}`);
      assert.ok(!resolved.includes("{{"), `${name} ${key}: ${resolved}`);
      assert.ok(!resolved.includes("undefined"), `${name} ${key}: ${resolved}`);
      assert.ok(!/\bagainst\s+so far\b/.test(resolved), `${name} ${key}: ${resolved}`);
      assert.ok(!/mod\s+hidtil/.test(resolved), `${name} ${key}: ${resolved}`);
      assert.ok(!resolved.includes("  "), `${name} ${key}: ${resolved}`);
    }
  }
});

function readSource(path: string): string {
  return readFileSync(ROOT.pathname + path, "utf8");
}

test("SECTION_NAV holds the five section entries in order", () => {
  const entries: readonly SectionNavEntry[] = SECTION_NAV;

  assert.deepEqual(entries, [
    { id: "section-collapse", index: "01", label: "The Collapse" },
    { id: "section-radar", index: "02", label: "Crisis Radar" },
    { id: "section-abyss", index: "03", label: "The Abyss" },
    { id: "section-table", index: "04", label: "The Drop Zone" },
    { id: "section-screams", index: "05", label: "Stats & records" },
  ]);
  assert.equal(new Set(entries.map((entry) => entry.id)).size, 5);
});

test("resolveActiveSection picks the last section at or above the reading line", () => {
  const tops = [100, 300, 600, 900, 1200];

  assert.deepEqual(resolveActiveSection(SECTION_NAV, tops, 50), SECTION_NAV[0]);
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 99).id, "section-collapse");
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 100).id, "section-collapse");
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 299).id, "section-collapse");
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 300).id, "section-radar");
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 900).id, "section-table");
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 1199).id, "section-table");
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 1200).id, "section-screams");
  assert.equal(resolveActiveSection(SECTION_NAV, tops, 5000).id, "section-screams");
});

test("resolveActiveSection skips sections the DOM could not measure", () => {
  assert.equal(
    resolveActiveSection(SECTION_NAV, [null, null, null, null, null], 500).id,
    "section-collapse",
  );
  assert.equal(
    resolveActiveSection(SECTION_NAV, [null, 120, null, null, null], 130).id,
    "section-radar",
  );
});

test("section-scroll owns the shared Lenis and reduced-motion jump", () => {
  const scroll = readSource("src/components/layout/section-scroll.ts");

  assert.ok(scroll.includes('import { getLenis } from "./SmoothScroll"'));
  assert.ok(scroll.includes("export function scrollToSection(sectionId: string)"));
  assert.ok(scroll.includes("getLenis()"));
  assert.ok(scroll.includes("lenis.scrollTo(target, { duration: 1.1 })"));
  assert.ok(scroll.includes('"(prefers-reduced-motion: reduce)"'));
  assert.ok(scroll.includes("target.scrollIntoView"));
  assert.ok(scroll.includes("window.history.replaceState(null, \"\", `#${sectionId}`)"));
});

test("MobileSectionNav is a mobile-only 44px trigger with a five-link panel", () => {
  const mobile = readSource("src/components/layout/MobileSectionNav.tsx");

  assert.ok(mobile.includes('"use client"'));
  assert.ok(mobile.includes("from \"@/lib/section-nav\""));
  assert.ok(mobile.includes("SECTION_NAV"));
  assert.ok(mobile.includes("resolveActiveSection"));
  assert.ok(mobile.includes('from "./section-scroll"'));
  assert.ok(mobile.includes("scrollToSection(section.id)"));
  assert.ok(!mobile.includes("getLenis"));
  assert.ok(!mobile.includes("lenis.scrollTo"));
  assert.ok(!mobile.includes("scrollIntoView"));

  assert.ok(mobile.includes("min-[1100px]:hidden"));
  assert.ok(mobile.includes("h-11 w-11"));
  assert.ok(mobile.includes("aria-expanded={open}"));
  assert.ok(mobile.includes('aria-controls="mobile-section-nav-panel"'));
  assert.ok(mobile.includes("aria-label={`Archive sections — active: §${active.index} ${active.label}`}"));
  assert.ok(mobile.includes("focus-visible:outline"));
  assert.ok(mobile.includes("min-h-11"));
  assert.ok(mobile.includes("text-ink"));
  assert.ok(mobile.includes("text-alarm"));
  assert.ok(mobile.includes("<List"));
  assert.ok(mobile.includes("motion-safe:"));

  assert.ok(mobile.includes("SECTION_NAV.map((section) =>"));
  assert.ok(mobile.includes("href={`#${section.id}`}"));
  assert.equal((mobile.match(/href=/g) ?? []).length, 1);

  assert.ok(mobile.includes('event.key === "Escape"'));
  assert.ok(mobile.includes("buttonRef.current?.focus()"));
  assert.ok(mobile.includes('"pointerdown"'));
  assert.ok(mobile.includes('querySelector<HTMLAnchorElement>("a")?.focus()'));
  assert.ok(mobile.includes("setOpen(false)"));
});

test("StickySectionRail uses the shared nav data and scroll helper", () => {
  const rail = readSource("src/components/layout/StickySectionRail.tsx");

  assert.ok(rail.includes("SECTION_NAV as SECTIONS"));
  assert.ok(rail.includes('from "@/lib/section-nav"'));
  assert.ok(rail.includes("resolveActiveSection"));
  assert.ok(rail.includes('import { scrollToSection } from "./section-scroll"'));
  assert.ok(rail.includes("scrollToSection(section.id)"));
  assert.ok(!rail.includes("getLenis"));
  assert.ok(!rail.includes("lenis.scrollTo"));
  assert.ok(!rail.includes("prefers-reduced-motion"));
  assert.ok(!rail.includes('id: "section-collapse"'));
  assert.ok(!rail.includes('label: "Stats & records"'));
  assert.ok(!rail.includes("handleNavigate"));

  assert.ok(rail.includes("min-[1100px]:block"));
  assert.ok(rail.includes("min-[1100px]:hidden"));
  assert.ok(rail.includes("mobile-progress"));
});

test("page renders MobileSectionNav right after StickySectionRail", () => {
  const page = readSource("src/app/page.tsx");
  const railAt = page.indexOf("<StickySectionRail />");
  const mobileAt = page.indexOf("<MobileSectionNav />");

  assert.ok(railAt >= 0, "StickySectionRail renders");
  assert.ok(mobileAt > railAt, "MobileSectionNav renders after StickySectionRail");
  assert.ok(
    page.includes('import { MobileSectionNav } from "@/components/layout/MobileSectionNav"'),
  );
});

// ---------------------------------------------------------------------------
// Readability floor and WCAG AA contrast (#75)
// ---------------------------------------------------------------------------

function loadRootTokens(): Record<string, string> {
  const css = readSource("docs/design/tokens.css");
  const rootMatch = css.match(/:root\s*\{([^}]*)\}/);
  assert.ok(rootMatch, "tokens.css has a :root block");
  const tokens: Record<string, string> = {};
  for (const match of rootMatch[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function hexToken(tokens: Record<string, string>, name: string): string {
  const value = tokens[name];
  assert.ok(value, `tokens.css :root defines ${name}`);
  assert.match(
    value,
    /^#[0-9a-fA-F]{6}$/,
    `${name} is a 6-digit hex colour: ${value}`,
  );
  return value;
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("light-theme text and accent tokens meet WCAG AA 4.5:1 (#75)", () => {
  const tokens = loadRootTokens();
  const pairs: [string, string[]][] = [
    [
      "--text-tertiary",
      ["--bg-canvas", "--bg-surface", "--bg-surface-elevated"],
    ],
    [
      "--text-secondary",
      ["--bg-canvas", "--bg-surface", "--bg-surface-elevated", "--accent-soft"],
    ],
    ["--accent-gold", ["--bg-canvas", "--bg-surface", "--bg-surface-elevated"]],
    ["--accent-alarm", ["--bg-canvas", "--bg-surface", "--accent-soft"]],
    [
      "--audit-tertiary",
      ["--audit-bg", "--audit-surface", "--audit-elevated"],
    ],
  ];

  for (const [foregroundName, backgroundNames] of pairs) {
    const foreground = hexToken(tokens, foregroundName);
    for (const backgroundName of backgroundNames) {
      const background = hexToken(tokens, backgroundName);
      const ratio = contrastRatio(foreground, background);
      assert.ok(
        ratio >= 4.5,
        `${foregroundName} ${foreground} on ${backgroundName} ${background} is ${ratio.toFixed(2)}:1, below 4.5:1`,
      );
    }
  }

  const micro = tokens["--type-micro"];
  assert.ok(micro, "tokens.css :root defines --type-micro");
  const rem = micro.match(/^([0-9.]+)rem$/);
  assert.ok(rem, `--type-micro is a rem value: ${micro}`);
  assert.ok(
    Number(rem[1]) >= 0.75,
    `--type-micro is ${micro}, below 0.75rem`,
  );
});

function collectTsxFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = dir + "/" + entry.name;
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(path));
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      files.push(path);
    }
  }
  return files;
}

test("no informative text class or CSS font-size sits below 12px / 0.75rem (#75)", () => {
  const violations: string[] = [];
  const classPattern = /text-\[([0-9]*\.?[0-9]+)(px|rem)\]/g;

  for (const file of collectTsxFiles(ROOT.pathname + "src")) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(classPattern)) {
      const sizePx =
        match[2] === "rem" ? Number(match[1]) * 16 : Number(match[1]);
      if (sizePx < 12) {
        violations.push(
          `${file.replace(ROOT.pathname, "")}: ${match[0]} (${sizePx}px)`,
        );
      }
    }
  }

  const css = readSource("src/app/globals.css");
  for (const match of css.matchAll(/font-size\s*:\s*([0-9]*\.?[0-9]+)rem/g)) {
    if (Number(match[1]) < 0.75) {
      violations.push(`src/app/globals.css: font-size: ${match[1]}rem`);
    }
  }

  assert.deepEqual(
    violations,
    [],
    `text below 12px / 0.75rem:\n${violations.join("\n")}`,
  );
});

// ---------------------------------------------------------------------------
// 44×44 px touch targets (#76)
// ---------------------------------------------------------------------------

test("interactive controls meet the 44px touch-target minimum (#76)", () => {
  const files = [
    "src/components/layout/Header.tsx",
    "src/app/page.tsx",
    "src/components/archive/CompanyYouKeep.tsx",
    "src/components/sections/HeroBarometer.tsx",
    "src/components/sections/FinancialAbyss.tsx",
    "src/components/radar/SurvivalMountain.tsx",
    "src/components/archive/HistoryHighlight.tsx",
    "src/components/layout/MobileSectionNav.tsx",
  ];

  for (const file of files) {
    const source = readSource(file);
    const tags = source.match(/<(?:a|button)\b(?:=>|[^>])*>/g) ?? [];
    assert.ok(tags.length > 0, `${file}: expected interactive tags`);
    for (const tag of tags) {
      assert.match(
        tag,
        /\b(?:min-h-11|h-11)\b/,
        `${file}: interactive tag needs min-h-11 or h-11: ${tag}`,
      );
      assert.doesNotMatch(
        tag,
        /\b(?:h-[789]|w-[89])\b/,
        `${file}: interactive tag uses a sub-44px size class: ${tag}`,
      );
    }
  }

  const header = readSource("src/components/layout/Header.tsx");
  assert.ok(header.includes("h-11 w-11"), "theme button is 44×44px");
  assert.ok(header.includes("min-h-11 min-w-11"), "logo link is at least 44×44px");
});

// ---------------------------------------------------------------------------
// Section 05 KPI line, folded method notes and removed micro-labels (#79)
// ---------------------------------------------------------------------------

test("section 05 shows a snapshot KPI line and folds method notes (#79)", () => {
  const path = readSource("src/components/sections/SurvivalPath.tsx");
  for (const needle of [
    "facts.rescueTarget",
    "facts.rescuePointsNeeded",
    "facts.probability",
    "<dl",
    'aria-label="Survival numbers',
  ]) {
    assert.ok(path.includes(needle), `SurvivalPath needs ${needle}`);
  }

  const page = readSource("src/app/page.tsx");
  for (const needle of [
    "<details",
    "Method, calibration and caveats",
    "How the model works",
    "Sources and caveats",
  ]) {
    assert.ok(page.includes(needle), `page needs ${needle}`);
  }

  assert.ok(
    !page.includes('padStart(2, "0")'),
    "page no longer renders the §01–§06 micro-labels",
  );
  assert.ok(
    !page.includes("number={"),
    "ScreamStatCard calls no longer pass a number prop",
  );

  const cardStart = page.indexOf("function ScreamStatCard");
  const pageDefault = page.indexOf("export default function Home");
  assert.ok(cardStart >= 0 && pageDefault > cardStart, "ScreamStatCard is defined");
  const card = page.slice(cardStart, pageDefault);
  assert.ok(
    !/\bnumber\b/.test(card),
    "ScreamStatCard takes no number prop",
  );
});

// ---------------------------------------------------------------------------
// Desktop grid fill at 1440px (#80)
// ---------------------------------------------------------------------------

test("desktop grids fill their rows and width (#80)", () => {
  const abyss = readSource("src/components/sections/FinancialAbyss.tsx");
  assert.ok(
    abyss.includes("lg:grid-cols-3"),
    "03 detail grid has 3 desktop columns",
  );
  assert.ok(
    abyss.includes("lg:col-span-3"),
    "largest 03 card spans the full desktop row",
  );
  assert.ok(
    !abyss.includes("lg:grid-cols-6"),
    "03 detail grid no longer leaves an empty sixth column",
  );
  assert.ok(
    abyss.includes("lg:grid-cols-[minmax(0,1fr)_auto]"),
    "A.01 splits into a left title/detail column and a right amount column at lg",
  );
  assert.ok(
    abyss.includes("lg:col-start-2") && abyss.includes("lg:text-right"),
    "A.01 amounts align right in the second desktop column",
  );

  const clock = readSource("src/components/radar/ClockOfDespair.tsx");
  assert.ok(
    clock.includes("lg:flex-1 lg:items-stretch"),
    "02 countdown pills grow to fill the stretched clock card",
  );

  const hero = readSource("src/components/sections/HeroBarometer.tsx");
  const statStart = hero.indexOf("function StatBento");
  const heroStart = hero.indexOf("export function HeroBarometer");
  assert.ok(statStart >= 0 && heroStart > statStart, "StatBento is defined");
  const statBento = hero.slice(statStart, heroStart);
  assert.match(
    statBento,
    /\blg:(?:flex-row|text-6xl)\b/,
    "StatBento uses the desktop width",
  );

  const radar = readSource("src/components/sections/CrisisRadar.tsx");
  const radarGridStart = radar.indexOf("grid gap-4 lg:grid-cols-12");
  assert.ok(radarGridStart >= 0, "02 bento grid exists");
  const radarGrid = radar.slice(radarGridStart);
  const spans = [
    ...radarGrid.matchAll(/<[A-Z]\w+\s+className="lg:col-span-(\d+)"/g),
  ].map((match) => match[1]);
  assert.equal(spans.length, 4, "02 bento grid has four col-span cards");
  assert.ok(
    radarGrid.includes("items-start") || spans.join("/") !== "7/5/5/7",
    "02 bento cards either change col-spans or align to content",
  );
});

// ---------------------------------------------------------------------------
// Trend tone mapping and gauge scale labels (#88)
// ---------------------------------------------------------------------------

test("trendTone maps every metric and direction to the right tone (#88)", () => {
  const expected = [
    ["relegation-probability", "up", "negative"],
    ["relegation-probability", "down", "positive"],
    ["relegation-probability", "flat", "neutral"],
    ["current-position", "up", "positive"],
    ["current-position", "down", "negative"],
    ["current-position", "flat", "neutral"],
    ["required-pace", "up", "negative"],
    ["required-pace", "down", "positive"],
    ["required-pace", "flat", "neutral"],
  ] as const;

  assert.equal(expected.length, 9);
  for (const [metric, direction, tone] of expected) {
    assert.equal(
      trendTone(metric, direction),
      tone,
      `${metric} ${direction}`,
    );
  }
});

test("gauge scale labels cover 0, 25%, 50%, 75% and 100% (#88)", () => {
  assert.deepEqual(
    GAUGE_LABELS.map((entry) => entry.label),
    ["0", "25%", "50%", "75%", "100%"],
  );
  assert.deepEqual(
    GAUGE_LABELS.map((entry) => entry.fraction),
    [0, 0.25, 0.5, 0.75, 1],
  );

  const hero = readSource("src/components/sections/HeroBarometer.tsx");
  assert.ok(hero.includes("GAUGE_LABELS.map"), "Gauge renders GAUGE_LABELS");
  assert.ok(hero.includes("fontSize={12}"), "gauge labels are 12px");
  assert.ok(
    hero.includes('fill="var(--text-secondary)"'),
    "gauge labels use the secondary text token",
  );
});

test("every TrendBadge call passes an explicit tone (#88)", () => {
  const badge = readSource("src/components/ui/TrendBadge.tsx");
  assert.ok(
    !badge.includes('tone = "positive"'),
    "TrendBadge has no positive default",
  );
  assert.ok(!/\btone\?/.test(badge), "TrendBadge tone prop is required");
  assert.ok(badge.includes("tone: TrendTone"), "TrendBadge types tone");

  const calls: string[] = [];
  for (const file of collectTsxFiles(ROOT.pathname + "src/components")) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/<TrendBadge\b[\s\S]*?\/>/g)) {
      calls.push(`${file.replace(ROOT.pathname, "")}: ${match[0]}`);
    }
  }
  assert.ok(calls.length >= 3, "expected TrendBadge call sites");
  for (const call of calls) {
    assert.match(call, /\btone=/, `TrendBadge call missing tone: ${call}`);
  }

  const hero = readSource("src/components/sections/HeroBarometer.tsx");
  assert.ok(
    hero.includes('trendTone("current-position", trend.direction)'),
    "position badge uses the current-position tone",
  );
  assert.ok(
    hero.includes(
      'trendTone("relegation-probability", relegationTrend.direction)',
    ),
    "relegation badge uses the relegation-probability tone",
  );
  const mountain = readSource("src/components/radar/SurvivalMountain.tsx");
  assert.ok(
    mountain.includes('trendTone("required-pace", paceTrend.direction)'),
    "pace badge uses the required-pace tone",
  );
});
