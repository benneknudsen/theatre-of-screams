import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import simulationRaw from "../data/simulation.json" with { type: "json" };
import { copyFacts, fillTemplate } from "./copy-facts.ts";
import { splitFactNumbers } from "./fact-tokens.ts";
import { history, historyFacts, type HistoryData } from "./history.ts";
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

test("REFERENCE PIN — update when the window rolls: committed window 2019/20–2025/26, 2019/20 final table (stage-invariant, F2)", () => {
  // The one documented pin on committed data. It asserts only facts a
  // finished matchday cannot move — the window's season labels and one
  // completed season's final order — so it stays green at every stage.
  // When the derived window rolls forward (2027/28), this test failing
  // is the signal to update these expectations deliberately.
  assert.deepEqual(history.window, [
    "2019/20",
    "2020/21",
    "2021/22",
    "2022/23",
    "2023/24",
    "2024/25",
    "2025/26",
  ]);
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
      assert.match(fillTemplate(templates.target, facts), /40.*West Ham.*42.*2002\/03/);
    }
  }
});
