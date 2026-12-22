import {
  buildArchiveEntries,
  archivedSeason,
  loadSeasonWithArchive,
  refreshHistoryArchive,
  serialiseArchive,
} from "./history-archive.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

import {
  assertCompletedSeason,
  buildDensityHistory,
  buildHalfwayHistory,
  buildHistory,
  buildSameRoundTable,
  buildSeasonTable,
  densityFromTable,
  HISTORY_PAGE_SIZE,
  HISTORY_WINDOW_SEASON_COUNT,
  historyExpectedSeasons,
  historyWindowSeasons,
  loadCompSeasons,
  loadHistorySeason,
  median,
  previousSeasonLabel,
  rankSameRoundRows,
  seasonLabelAfter,
  shortSeasonLabel,
} from "./history.mjs";

/**
 * Synthetic seasons in the feed's shape, built here rather than read from
 * `.cache/` — the gate must not depend on today's numbers. Pairing is the
 * same home/away split every round, so each club plays 38 matches.
 */
function seasonPayload(scoreFor = () => [1, 0]) {
  const fixtures = [];
  let id = 1;
  for (let gameweek = 1; gameweek <= 38; gameweek += 1) {
    for (let match = 0; match < 10; match += 1) {
      const homeId = match;
      const awayId = match + 10;
      const [homeScore, awayScore] = scoreFor(gameweek, match);
      fixtures.push({
        id,
        kickoff: { millis: id },
        status: "C",
        gameweek: {
          gameweek,
          compSeason: {
            id: 999,
            label: "2099/00",
            competition: {
              id: 1,
              description: "Premier League",
              abbreviation: "EN_PR",
            },
          },
        },
        teams: [
          { team: { id: homeId, name: `Club ${homeId}` }, score: homeScore },
          { team: { id: awayId, name: `Club ${awayId}` }, score: awayScore },
        ],
      });
      id += 1;
    }
  }
  return { content: fixtures, finalOrder: [1,2,3,4,5,6,7,8,9,0,10,11,12,13,14,15,16,17,18,19] };
}

/** Home wins everywhere, except a draw in the first match of round one. */
const drawnOpener = (gameweek, match) =>
  gameweek === 1 && match === 0 ? [1, 1] : [1, 0];

test("points at the stage and final positions come from the fixtures", () => {
  const table = buildSeasonTable(seasonPayload(drawnOpener), {
    season: "2099/00",
    stageGameweek: 1,
  });

  assert.equal(table.length, 20);
  const byClub = new Map(table.map((row) => [row.club, row]));

  // After round one the drawn pair sits on one point, the other home
  // clubs on three, the losing away clubs on none.
  assert.equal(byClub.get("Club 0").pointsAtStage, 1);
  assert.equal(byClub.get("Club 10").pointsAtStage, 1);
  assert.equal(byClub.get("Club 1").pointsAtStage, 3);
  assert.equal(byClub.get("Club 11").pointsAtStage, 0);
  assert.equal(byClub.get("Club 0").stagePosition, 10);

  // The drawn pair split the rest of the season the same way: the home
  // club stays above every away club, the away club above the rest.
  assert.equal(byClub.get("Club 0").finalPosition, 10);
  assert.equal(byClub.get("Club 10").finalPosition, 11);
  assert.equal(byClub.get("Club 10").relegated, false);
  assert.equal(byClub.get("Club 19").relegated, true);
  assert.equal(table.filter((row) => row.relegated).length, 3);
  assert.deepEqual(
    table.map((row) => row.finalPosition),
    Array.from({ length: 20 }, (_, index) => index + 1),
  );
});

test("the aggregate line counts every club at or below the current points", () => {
  const seasons = [
    { season: "2098/99", compSeasonId: 998, payload: seasonPayload(drawnOpener) },
    { season: "2099/00", compSeasonId: 999, payload: seasonPayload(drawnOpener) },
  ];
  const history = buildHistory({
    stageGameweek: 1,
    currentSeason: "2100/01",
    current: { club: "Club 0", pointsAtStage: 1, position: 10 },
    seasons,
  });

  assert.deepEqual(history.window, ["2098/99", "2099/00"]);
  const [line] = history.lines;
  // Per season the drawn pair plus the nine losing away clubs are at or
  // below one point; the three relegated clubs are among those nine.
  assert.equal(line.pointsLine, 1);
  assert.equal(line.clubsAtOrBelow, 22);
  assert.equal(line.relegated, 6);
  assert.equal(line.survived, 16);
  assert.equal(line.clubs.length, 22);
});

test("the same payloads build a byte-identical document twice", () => {
  const build = () =>
    buildHistory({
      stageGameweek: 1,
      currentSeason: "2100/01",
      current: { club: "Club 0", pointsAtStage: 1, position: 10 },
      seasons: [
        { season: "2099/00", compSeasonId: 999, payload: seasonPayload(drawnOpener) },
      ],
    });

  assert.equal(JSON.stringify(build(), null, 2), JSON.stringify(build(), null, 2));
});

test("a season short of completed fixtures fails loudly, never a zero row (AC4)", () => {
  const unfinished = seasonPayload(drawnOpener);
  unfinished.content.at(-1).status = "S";
  unfinished.content.at(-1).teams[0].score = null;

  assert.throws(
    () => assertCompletedSeason(unfinished, "2099/00 fixtures"),
    /expected 380 completed fixtures, found 379/,
  );
  assert.throws(
    () =>
      buildSeasonTable(unfinished, {
        season: "2099/00",
        stageGameweek: 1,
      }),
    /expected 380 completed fixtures, found 379/,
  );

  const short = seasonPayload(drawnOpener);
  short.content.pop();
  assert.throws(
    () => assertCompletedSeason(short, "2099/00 fixtures"),
    /expected 380 matches, found 379/,
  );
});

test("a fetched season is cached per season and the cache is reused (AC5)", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "history-cache-"));
  try {
    const full = seasonPayload(drawnOpener);
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      const page = Number(new URL(url).searchParams.get("page"));
      return {
        ok: true,
        json: async () => ({
          pageInfo: {
            page,
            numPages: 4,
            pageSize: HISTORY_PAGE_SIZE,
            numEntries: full.content.length,
          },
          content: full.content.slice(page * 100, page * 100 + 100),
        }),
      };
    };

    const first = await loadHistorySeason({
      cacheDir,
      season: "2099/00",
      compSeasonId: 999,
      fetchImpl,
    });
    assert.equal(first.content.length, 380);
    assert.equal(urls.length, 4);
    for (const [index, url] of urls.entries()) {
      assert.ok(url.includes("comps=1"), url);
      assert.ok(url.includes("compSeasons=999"), url);
      assert.ok(url.includes(`page=${index}`), url);
      assert.ok(url.includes(`pageSize=${HISTORY_PAGE_SIZE}`), url);
      assert.ok(url.includes("sort=asc"), url);
    }
    assert.ok(existsSync(join(cacheDir, "history-999.json")));

    const second = await loadHistorySeason({
      cacheDir,
      season: "2099/00",
      compSeasonId: 999,
      fetchImpl,
    });
    assert.equal(urls.length, 4, "the second load must come from the cache");
    assert.deepEqual(second, first);
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("the stage selects points at that gameweek only; the final table never moves (F2)", () => {
  const payload = seasonPayload(drawnOpener);
  const byClub = (table) => new Map(table.map((row) => [row.club, row]));

  const at1 = buildSeasonTable(payload, { season: "2099/00", stageGameweek: 1 });
  const at2 = buildSeasonTable(payload, { season: "2099/00", stageGameweek: 2 });
  const at38 = buildSeasonTable(payload, { season: "2099/00", stageGameweek: 38 });

  // Club 0 drew round one, then won every home game: 1, 4 and 112 points.
  assert.equal(byClub(at1).get("Club 0").pointsAtStage, 1);
  assert.equal(byClub(at2).get("Club 0").pointsAtStage, 4);
  assert.equal(byClub(at38).get("Club 0").pointsAtStage, 112);

  // Final positions and relegation flags are stage-independent facts.
  const finals = (table) =>
    table.map((row) => [row.club, row.finalPosition, row.relegated]);
  assert.deepEqual(finals(at1), finals(at38));
  assert.equal(byClub(at1).get("Club 0").finalPosition, 10);
  assert.equal(byClub(at38).get("Club 0").finalPosition, 10);
});

test("a club bottom at the stage can survive: stage position and relegation are independent (F4)", () => {
  // Club 19 loses every away game for 32 rounds, then wins its last six:
  // bottom at the stage, comfortably up by the end. Clubs 17 and 18 are
  // the other two stage-bottom clubs and both do go down.
  const lateSurvivor = (gameweek, match) =>
    match === 9 && gameweek > 32 ? [0, 2] : drawnOpener(gameweek, match);
  const late = seasonPayload(lateSurvivor);
  late.finalOrder.splice(10, 0, late.finalOrder.pop());
  const table = buildSeasonTable(late, {
    season: "2099/00",
    stageGameweek: 32,
  });
  const byClub = new Map(table.map((row) => [row.club, row]));

  assert.equal(byClub.get("Club 19").stagePosition, 20);
  assert.equal(byClub.get("Club 19").pointsAtStage, 0);
  assert.equal(byClub.get("Club 19").finalPosition, 11);
  assert.equal(byClub.get("Club 19").relegated, false);
  assert.equal(byClub.get("Club 18").stagePosition, 19);
  assert.equal(byClub.get("Club 18").relegated, true);
  assert.equal(byClub.get("Club 17").stagePosition, 18);
  assert.equal(byClub.get("Club 17").relegated, true);

  // Of the bottom three at the stage, exactly two were relegated.
  const bottomThree = table.filter((row) => row.stagePosition > 17);
  assert.equal(bottomThree.length, 3);
  assert.equal(bottomThree.filter((row) => row.relegated).length, 2);
});

test("rescue target reads the simulated 18th place, not the safe 17th (#68 AC6)", () => {
  // Seven pairs draw every match so their fourteen clubs crowd the safe
  // places; three pairs are one-sided so their weak clubs finish 18th-20th
  // far below 17th. The advisory target's median must come from the
  // 18th-placed club's final points, so it stays far below the 17th-place
  // median that the old off-by-one index would have reported instead.
  const scratch = mkdtempSync(join(tmpdir(), "rescue-18th-"));
  try {
    cpSync(join(REPO_ROOT, "scripts"), join(scratch, "scripts"), { recursive: true });
    cpSync(join(REPO_ROOT, "src", "data"), join(scratch, "src", "data"), { recursive: true });

    const cacheDir = join(scratch, ".cache");
    mkdirSync(cacheDir, { recursive: true });

    const currentPayload = seasonPayload((gameweek, match) => {
      if (gameweek > 15) return [0, 0];
      return match < 7 ? [1, 1] : [5, 0];
    });
    for (const fixture of currentPayload.content) {
      for (const side of fixture.teams) {
        if (side.team.id === 0) side.team.name = "Manchester United";
      }
      if (fixture.gameweek.gameweek > 15) {
        fixture.status = "S";
        fixture.teams[0].score = null;
        fixture.teams[1].score = null;
      }
    }
    writeFileSync(
      join(cacheDir, "fixtures-2026-27.json"),
      JSON.stringify(currentPayload),
    );

    const compSeasons = compSeasonsList();
    writeFileSync(
      join(cacheDir, "compseasons-1.json"),
      JSON.stringify({ content: compSeasons }),
    );
    for (const { compSeasonId } of historyWindowSeasons(compSeasons, 841)) {
      const { payload } = archivedSeason(compSeasonId);
      writeFileSync(
        join(cacheDir, `history-${compSeasonId}.json`),
        JSON.stringify(payload),
      );
    }

    const run = spawnSync(
      process.execPath,
      ["scripts/simulate-season.mjs", "--offline", "--no-prior", "--runs=101"],
      { cwd: scratch, encoding: "utf8", timeout: 180_000 },
    );
    assert.equal(
      run.status,
      0,
      `generator failed:\n${run.stdout ?? ""}\n${run.stderr ?? ""}`,
    );
    const simulation = JSON.parse(
      readFileSync(join(scratch, "src", "data", "simulation.json"), "utf8"),
    );
    for (const key of ["previous", "current"]) {
      const target = simulation.snapshots[key].rescueTarget;
      assert.ok(target, `${key}: rescue target present`);
      assert.equal(target.runs, 101);
      assert.equal(target.points, Math.ceil(target.median + 1));
      assert.ok(
        target.median <= 10,
        `${key}: median must come from the 18th-placed club, got ${target.median}`,
      );
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("the generator's history stage follows the cache, never the old status file (F1)", () => {
  // QA's probe, isolated, on synthetic data built here: the gate must not
  // depend on a machine's `.cache/` (gitignored, absent in a clean
  // checkout), so the scratch project gets its own small season. The
  // generator still requires a whole season — 20 clubs, 380 fixtures,
  // each club 38 times — which `seasonPayload` already builds; here only
  // gameweeks 1–15 are played, club 0 is Manchester United (the club the
  // generator looks for), and the history window's seasons are the same
  // synthetic payload per season. Run the generator offline and require
  // both output files to name the stage the cache says: 15 before GW16
  // is marked completed, 16 after. Before the fix the history stage was
  // read back from the previous status.json (15) while the new status
  // said 16.
  const scratch = mkdtempSync(join(tmpdir(), "history-gw16-"));
  try {
    cpSync(join(REPO_ROOT, "scripts"), join(scratch, "scripts"), { recursive: true });
    cpSync(join(REPO_ROOT, "src", "data"), join(scratch, "src", "data"), { recursive: true });

    const cacheDir = join(scratch, ".cache");
    mkdirSync(cacheDir, { recursive: true });

    const currentPayload = seasonPayload();
    for (const fixture of currentPayload.content) {
      for (const side of fixture.teams) {
        if (side.team.id === 0) side.team.name = "Manchester United";
      }
      if (fixture.gameweek.gameweek > 15) {
        fixture.status = "S";
        fixture.teams[0].score = null;
        fixture.teams[1].score = null;
      }
    }
    const cachePath = join(cacheDir, "fixtures-2026-27.json");
    writeFileSync(cachePath, JSON.stringify(currentPayload));

    // The previous season is only the quality prior, and each history
    // season must be a whole completed season; the same synthetic
    // payload serves for all of them.
    const completedSeason = JSON.stringify(seasonPayload());
    writeFileSync(join(cacheDir, "fixtures-2025-26.json"), completedSeason);

    const compSeasons = compSeasonsList();
    writeFileSync(
      join(cacheDir, "compseasons-1.json"),
      JSON.stringify({ content: compSeasons }),
    );
    for (const { compSeasonId } of historyWindowSeasons(compSeasons, 841)) {
      const { payload } = archivedSeason(compSeasonId);
      writeFileSync(join(cacheDir, `history-${compSeasonId}.json`), JSON.stringify(payload));
    }

    const runGenerator = () => {
      const run = spawnSync(
        process.execPath,
        ["scripts/simulate-season.mjs", "--offline", "--runs=10"],
        { cwd: scratch, encoding: "utf8", timeout: 180_000 },
      );
      assert.equal(
        run.status,
        0,
        `generator failed:\n${run.stdout ?? ""}\n${run.stderr ?? ""}`,
      );
      return {
        statusNow: JSON.parse(
          readFileSync(join(scratch, "src", "data", "status.json"), "utf8"),
        ),
        historyNow: JSON.parse(
          readFileSync(join(scratch, "src", "data", "history.json"), "utf8"),
        ),
      };
    };

    const before = runGenerator();
    assert.equal(before.statusNow.gameweek, 15);
    assert.equal(before.historyNow.stageGameweek, 15);
    assert.equal(before.historyNow.stageGameweek, before.statusNow.gameweek);

    let marked = 0;
    for (const fixture of currentPayload.content) {
      if (fixture.gameweek.gameweek === 16) {
        fixture.status = "C";
        fixture.teams[0].score = 1;
        fixture.teams[1].score = 0;
        marked += 1;
      }
    }
    assert.equal(marked, 10, "the GW16 probe needs all ten GW16 fixtures");
    writeFileSync(cachePath, JSON.stringify(currentPayload));

    const after = runGenerator();
    assert.equal(after.statusNow.gameweek, 16);
    assert.equal(after.historyNow.stageGameweek, 16);
    assert.equal(after.historyNow.stageGameweek, after.statusNow.gameweek);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

/** Feed-shaped compseasons entries (`competitions/1/compseasons`). */
function compSeasonsList(extra = []) {
  return [
    { id: 210, label: "2018/19" },
    { id: 274, label: "2019/20" },
    { id: 363, label: "2020/21" },
    { id: 418, label: "2021/22" },
    { id: 489, label: "2022/23" },
    { id: 578, label: "2023/24" },
    { id: 719, label: "2024/25" },
    { id: 777, label: "2025/26" },
    { id: 841, label: "English Premier League Season 2026/2027" },
    ...extra,
  ];
}

/** All feed-shaped compseasons entries, 1992/93 through 2026/27. */
function fullCompSeasonsList(extra = []) {
  const ids = [
    [1, "1992/93", "1992/1993"],
    [2, "1993/94", "1993/1994"],
    [3, "1994/95", "1994/1995"],
    [4, "1995/96", "1995/1996"],
    [5, "1996/97", "1996/1997"],
    [6, "1997/98", "1997/1998"],
    [7, "1998/99", "1998/1999"],
    [8, "1999/00", "1999/2000"],
    [9, "2000/01", "2000/2001"],
    [10, "2001/02", "2001/2002"],
    [11, "2002/03", "2002/2003"],
    [12, "2003/04", "2003/2004"],
    [13, "2004/05", "2004/2005"],
    [14, "2005/06", "2005/2006"],
    [15, "2006/07", "2006/2007"],
    [16, "2007/08", "2007/2008"],
    [17, "2008/09", "2008/2009"],
    [18, "2009/10", "2009/2010"],
    [20, "2011/12", "2011/2012"],
    [19, "2010/11", "2010/2011"],
    [21, "2012/13", "2012/2013"],
    [22, "2013/14", "2013/2014"],
    [27, "2014/15", "2014/2015"],
    [42, "2015/16", "2015/2016"],
    [54, "2016/17", "2016/2017"],
    [79, "2017/18", "2017/2018"],
    [210, "2018/19", "2018/2019"],
    [274, "2019/20", "2019/2020"],
    [363, "2020/21", "2020/2021"],
    [418, "2021/22", "2021/2022"],
    [489, "2022/23", "2022/2023"],
    [578, "2023/24", "2023/2024"],
    [719, "2024/25", "2024/2025"],
    [777, "2025/26", "2025/2026"],
    [841, "English Premier League Season 2026/2027", "2026/27"],
  ];
  return [
    ...ids.map(([id, label]) => ({ id, label })),
    ...extra,
  ];
}

test("the window covers every completed 20-club season from 1995/96 (F5, #68)", () => {
  assert.equal(HISTORY_WINDOW_SEASON_COUNT, 31);
  const window = historyWindowSeasons(fullCompSeasonsList(), 841);
  assert.equal(window.length, 31);
  assert.equal(window[0].season, "1995/96");
  assert.equal(window[0].compSeasonId, 4);
  assert.equal(window.at(-1).season, "2025/26");
  assert.equal(window.at(-1).compSeasonId, 777);
  // Pre-1995/96 22-club seasons and the current season are excluded.
  assert.ok(window.every((entry) => entry.season >= "1995/96"));
  assert.ok(window.every((entry) => entry.season !== "2026/27"));

  // Order in the feed payload does not matter; ids do.
  const shuffled = [...fullCompSeasonsList()].reverse();
  assert.deepEqual(historyWindowSeasons(shuffled, 841), window);

  // An explicit windowSize still caps the list from the end.
  assert.equal(historyWindowSeasons(fullCompSeasonsList(), 841, 7).length, 7);
});

test("the window rolls a year forward without dropping 1995/96 (F5, AC4)", () => {
  // A new current season adds the old current season to the completed
  // window; the 1995/96 start stays fixed, so the full history grows.
  const rolled = fullCompSeasonsList([{ id: 900, label: "2027/28" }]);
  const window = historyWindowSeasons(rolled, 900);
  assert.equal(window.length, 32);
  assert.deepEqual(window[0], { season: "1995/96", compSeasonId: 4 });
  assert.deepEqual(window.at(-1), { season: "2026/27", compSeasonId: 841 });

  // A compseasons list with no completed 20-club season fails loudly.
  assert.throws(
    () => historyWindowSeasons(fullCompSeasonsList().slice(0, 4), 3),
    /no completed 20-club seasons/,
  );
  // An unknown current season fails loudly too, never a guessed window.
  assert.throws(
    () => historyWindowSeasons(fullCompSeasonsList(), 9999),
    /current compSeason 9999 is not in the compseasons list/,
  );
});

test("season labels normalise to the short form the window uses (F5)", () => {
  assert.equal(shortSeasonLabel("2025/26"), "2025/26");
  assert.equal(
    shortSeasonLabel("English Premier League Season 2026/2027"),
    "2026/27",
  );
  assert.equal(shortSeasonLabel("2026/2027"), "2026/27");
  assert.throws(() => shortSeasonLabel("someday"), /Not a season label/);
});

test("compseasons are fetched once per competition and cached (F5)", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "compseasons-cache-"));
  try {
    const entries = compSeasonsList();
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      return {
        ok: true,
        json: async () => ({
          pageInfo: { page: 0, numPages: 1, pageSize: 100, numEntries: entries.length },
          content: entries,
        }),
      };
    };

    const first = await loadCompSeasons({ cacheDir, fetchImpl });
    assert.equal(first.length, entries.length);
    assert.equal(urls.length, 1);
    assert.ok(urls[0].includes("competitions/1/compseasons"), urls[0]);

    const second = await loadCompSeasons({ cacheDir, fetchImpl });
    assert.equal(urls.length, 1, "the second load must come from the cache");
    assert.deepEqual(second, first);
    assert.ok(existsSync(join(cacheDir, "compseasons-1.json")));
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("season labels roll forward one year", () => {
  assert.equal(seasonLabelAfter("2025/26"), "2026/27");
  assert.equal(seasonLabelAfter("2099/00"), "2100/01");
  assert.throws(() => seasonLabelAfter("2099"), /Not a season label/);
});

test("a postponed win counts in round two but not in the first two matches", () => {
  const payload = seasonPayload((gw) => gw === 1 ? [1,1] : gw === 3 ? [0,1] : [1,0]);
  for (const f of payload.content) {
    f.kickoff = { millis: f.gameweek.gameweek === 2 ? 40 : f.gameweek.gameweek };
  }
  payload.content.reverse();
  const row = buildSeasonTable(payload, { season: "2099/00", stageGameweek: 2 })
    .find(r => r.club === "Club 0");
  assert.equal(row.pointsAtStage, 1);
  assert.equal(row.roundPoints, 4);
});


test("2019/20–2025/26: actual first 16 and nominal round 16 produce different cohorts", () => {
  const seasons = [274,363,418,489,578,719,777].map(archivedSeason);
  const history = buildHistory({
    seasons, stageGameweek: 16, matchesPlayed: 16,
    current: { club: "Manchester United", pointsAtStage: 11, position: 20 },
  });
  const nominal = history.seasons.flatMap(s => s.table.filter(r => r.roundPoints <= 11));
  assert.deepEqual([nominal.length, nominal.filter(r => r.relegated).length], [16,13]);
  const [line] = history.lines;
  assert.deepEqual([line.clubsAtOrBelow, line.relegated], [14,12]);
  assert.deepEqual(line.clubs.filter(c => c.finalPosition < 18).map(c =>
    [c.season, c.club, c.pointsAtStage, c.finalPosition]), [
    ["2021/22", "Newcastle United", 10, 11],
    ["2024/25", "Wolverhampton Wanderers", 9, 16],
  ]);
  for (const [index, name, before, after] of [[1,"Fulham",11,12],[3,"Wolverhampton Wanderers",10,13]]) {
    const row = history.seasons[index].table.find(r => r.club === name);
    assert.deepEqual([row.roundPoints, row.pointsAtStage], [before,after]);
  }
});

test("official 18th overrides 17th on raw results", () => {
  const payload = seasonPayload(drawnOpener);
  [payload.finalOrder[16],payload.finalOrder[17]] = [17,16];
  const row = buildSeasonTable(payload, { season: "2099/00", stageGameweek: 38 })
    .find(r => r.club === "Club 16");
  assert.deepEqual([row.stagePosition, row.finalPosition, row.relegated], [17,18,true]);
});

test("a pending game does not enter a completed match sample", () => {
  const payload = seasonPayload(drawnOpener);
  payload.content[0].status = "S";
  assert.throws(() => buildSeasonTable(payload, {
    season: "2099/00", stageGameweek: 3, matchesPlayed: 2,
  }), /379/);
});

test("the match count can differ from the round", () => {
  const payload = seasonPayload(drawnOpener);
  const row = buildSeasonTable(payload, {
    season: "2099/00", stageGameweek: 3, matchesPlayed: 2,
  }).find(r => r.club === "Club 0");
  assert.deepEqual([row.pointsAtStage, row.roundPoints], [4, 7]);
});

test("incomplete seasons are omitted with coverage reported, never half rows (#68)", () => {
  const complete = seasonPayload(drawnOpener);
  const unfinished = seasonPayload(drawnOpener);
  unfinished.content[0].status = "S";
  unfinished.content[0].teams[0].score = null;

  const history = buildHistory({
    stageGameweek: 1,
    currentSeason: "2100/01",
    current: { club: "Club 0", pointsAtStage: 1, position: 10 },
    seasons: [
      { season: "2098/99", compSeasonId: 998, payload: complete },
      { season: "2099/00", compSeasonId: 999, payload: unfinished },
    ],
    candidateSeasons: [
      { season: "2097/98" },
      { season: "2098/99" },
      { season: "2099/00" },
    ],
  });

  assert.deepEqual(history.window, ["2098/99"]);
  assert.equal(history.seasons.length, 1);
  assert.equal(history.seasons[0].table.length, 20);
  assert.equal(history.seasons[0].table.filter((row) => row.relegated).length, 3);
  assert.deepEqual(history.coverage, {
    expected: 3,
    included: 1,
    from: "2098/99",
    to: "2098/99",
    missing: ["2097/98", "2099/00"],
    complete: false,
  });
  assert.equal(history.density.coverageComplete, false);
  assert.equal(history.density.recordKind, null, "no record claim across a coverage gap");
  assert.deepEqual(history.samePosition.clubs.map((club) => club.season), ["2098/99"]);
});

test("expected season labels run from 1995/96 through the season before current", () => {
  const labels = historyExpectedSeasons("2026/27");
  assert.equal(labels.length, 31);
  assert.equal(labels[0], "1995/96");
  assert.equal(labels.at(-1), "2025/26");
  assert.equal(previousSeasonLabel("1996/97"), "1995/96");
  assert.equal(previousSeasonLabel("2025/26"), "2024/25");
});

test("archived seasons load with zero network calls; a new season fetches normally (#68 AC2)", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "history-archive-reuse-"));
  try {
    let calls = 0;
    const forbiddenFetch = async () => {
      calls += 1;
      throw new Error("network must not be called for an archived season");
    };
    const payload = await loadSeasonWithArchive({
      season: "2019/20",
      compSeasonId: 274,
      cacheDir,
      fetchImpl: forbiddenFetch,
    });
    assert.equal(calls, 0);
    assert.equal(payload.content.length, 380);
    assert.equal(payload.finalOrder.length, 20);

    const full = seasonPayload(drawnOpener);
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      if (url.includes("/standings?")) {
        return {
          ok: true,
          json: async () => ({
            compSeason: { id: 8888 },
            tables: [
              {
                entries: Array.from({ length: 20 }, (_, index) => ({
                  position: index + 1,
                  team: { id: index, name: `Club ${index}` },
                  overall: { played: 38 },
                })),
              },
            ],
          }),
        };
      }
      const page = Number(new URL(url).searchParams.get("page"));
      return {
        ok: true,
        json: async () => ({
          pageInfo: { page, numPages: 4, pageSize: 100, numEntries: 380 },
          content: full.content.slice(page * 100, page * 100 + 100),
        }),
      };
    };
    const fresh = await loadSeasonWithArchive({
      season: "2099/00",
      compSeasonId: 8888,
      cacheDir,
      fetchImpl,
    });
    assert.equal(urls.length, 5, "four fixture pages plus one standings call");
    assert.equal(fresh.finalOrder.length, 20);
    assert.equal(fresh.finalOrder[0], 0);
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("a failed or invalid archive source leaves the existing archive byte-identical (#68 AC2)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "history-archive-atomic-"));
  try {
    const archivePath = join(dir, "archive.json");
    const original = '{"preserved":true}\n';
    writeFileSync(archivePath, original);
    const cacheDir = join(dir, "cache");
    mkdirSync(cacheDir, { recursive: true });
    const seasons = [{ season: "2099/00", compSeasonId: 999 }];

    const failingFetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
    await assert.rejects(
      () =>
        refreshHistoryArchive({
          archivePath,
          seasons,
          cacheDir,
          fetchImpl: failingFetch,
          fetchMissingOnly: false,
        }),
      /request failed: 503/,
    );
    assert.equal(readFileSync(archivePath, "utf8"), original);

    const invalidPayload = seasonPayload(drawnOpener);
    invalidPayload.content.pop();
    const invalidFetch = async (url) => {
      if (url.includes("/standings?")) {
        return { ok: true, json: async () => ({}) };
      }
      const page = Number(new URL(url).searchParams.get("page"));
      return {
        ok: true,
        json: async () => ({
          pageInfo: { page, numPages: 4, pageSize: 100, numEntries: 379 },
          content: invalidPayload.content.slice(page * 100, page * 100 + 100),
        }),
      };
    };
    await assert.rejects(
      () =>
        refreshHistoryArchive({
          archivePath,
          seasons,
          cacheDir: join(dir, "cache-invalid"),
          fetchImpl: invalidFetch,
          fetchMissingOnly: false,
        }),
      /expected 380 matches, found 379/,
    );
    assert.equal(readFileSync(archivePath, "utf8"), original);

    // Existing archived seasons are reused without calling the feed.
    const archive = JSON.parse(
      readFileSync(join(REPO_ROOT, "scripts/lib/history-archive.json"), "utf8"),
    );
    let calls = 0;
    const next = await buildArchiveEntries({
      seasons: [{ season: "2019/20", compSeasonId: 274 }],
      cacheDir,
      existing: archive,
      fetchMissingOnly: true,
      fetchImpl: async () => {
        calls += 1;
        throw new Error("no fetch");
      },
    });
    assert.equal(calls, 0);
    assert.deepEqual(next[274], archive[274]);
    assert.equal(serialiseArchive(next).length > 0, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("same-round ranking uses club name after points, goal difference and goals for (#68)", () => {
  const allDraws = seasonPayload(() => [0, 0]);
  const table = buildSameRoundTable(allDraws, {
    season: "2099/00",
    matchesPlayed: 1,
  });
  const expectedNames = Array.from(
    { length: 20 },
    (_, index) => `Club ${index}`,
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  assert.deepEqual(table.map((row) => row.club), expectedNames);
  assert.ok(table.every((row) => row.points === 1 && row.goalDifference === 0));
});

test("density boundaries are inclusive at 3 and 6 points, and median handles even/odd (#68 AC3)", () => {
  assert.equal(median([]), null);
  assert.equal(median([3]), 3);
  assert.equal(median([1, 3]), 2);
  assert.equal(median([1, 2, 3]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);

  const points = [
    25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 10, 10,
    9, 5,
  ];
  const table = points.map((value, index) => ({
    position: index + 1,
    club: `Club ${index + 1}`,
    points: value,
    goalsFor: 0,
    goalsAgainst: 0,
  }));
  const density = densityFromTable(table);
  assert.equal(density.rank18Points, 10);
  assert.equal(density.gap, 5, "17th minus 20th");
  // Differences to 18th among places 1-17 include 0,0,1,2,3 (3 inclusive)
  // and 4,5,6 (6 inclusive) up to 15.
  assert.equal(density.clubsWithin3, 5);
  assert.equal(density.clubsWithin6, 8);

  // Ranking the same rows by the same tie-break keeps the density.
  assert.equal(densityFromTable(rankSameRoundRows(table)).clubsWithin3, 5);
});

test("density aggregate reports median, matching seasons and suppresses record claims on gaps (#68 AC3)", () => {
  const tableForGap = (rank20) =>
    Array.from({ length: 20 }, (_, index) => ({
      club: `Club ${index + 1}`,
      points: index === 19 ? rank20 : 30 - Math.floor(index / 2),
      goalsFor: 0,
      goalsAgainst: 0,
    }));
  // rank17 = 22, rank20 = 20 -> gap 2.
  const currentTable = tableForGap(20);
  assert.equal(densityFromTable(rankSameRoundRows(currentTable)).gap, 2);

  const seasonDensities = [
    { season: "2000/01", gap: 5, clubsWithin3: 4, clubsWithin6: 6 },
    { season: "2001/02", gap: 7, clubsWithin3: 3, clubsWithin6: 5 },
    { season: "2002/03", gap: 2, clubsWithin3: 2, clubsWithin6: 4 },
    { season: "2003/04", gap: 2, clubsWithin3: 1, clubsWithin6: 3 },
  ];
  const complete = buildDensityHistory({
    seasonDensities,
    currentTable,
    coverageComplete: true,
  });
  assert.equal(complete.medianGap, 3.5, "even count averages the middle pair");
  assert.equal(complete.matchingCount, 2);
  assert.deepEqual(complete.matchingSeasons, ["2002/03", "2003/04"]);
  assert.equal(complete.recordKind, "shared");
  assert.equal(complete.shared, true);

  const incomplete = buildDensityHistory({
    seasonDensities,
    currentTable,
    coverageComplete: false,
  });
  assert.equal(incomplete.recordKind, null, "no record claim with coverage gaps");
  assert.equal(incomplete.coverageComplete, false);

  const singleMatch = buildDensityHistory({
    seasonDensities: seasonDensities.slice(2, 3).map((entry) => ({ ...entry, gap: 2 })),
    currentTable,
    coverageComplete: true,
  });
  assert.equal(singleMatch.matchingCount, 1);
  assert.equal(singleMatch.recordKind, "shared", "one matching completed season is a shared record");
  assert.equal(singleMatch.shared, true);

  const tighter = buildDensityHistory({
    seasonDensities: seasonDensities.slice(0, 2),
    currentTable,
    coverageComplete: true,
  });
  assert.equal(tighter.matchingCount, 0);
  assert.equal(tighter.recordKind, "new");
  assert.equal(tighter.shared, false);
});

test("official final order wins over raw points after a points deduction (#68 AC5)", () => {
  const payload = seasonPayload(() => [1, 0]);
  // Raw points put Club 1 at the top; the official table places that same
  // club 18th (a deduction). finalPosition/relegated follow the official order.
  const order = payload.finalOrder.filter((id) => id !== 1);
  order.splice(17, 0, 1);
  payload.finalOrder = order;
  const table = buildSeasonTable(payload, {
    season: "2099/00",
    stageGameweek: 38,
  });
  const byClub = new Map(table.map((row) => [row.club, row]));
  assert.equal(byClub.get("Club 1").stagePosition, 2);
  assert.equal(byClub.get("Club 1").pointsAtStage, 114);
  assert.equal(byClub.get("Club 1").finalPosition, 18);
  assert.equal(byClub.get("Club 1").relegated, true);
  assert.equal(table.filter((row) => row.relegated).length, 3);
  const safe = byClub.get(table.find((row) => row.finalPosition === 17).club);
  assert.equal(safe.relegated, false);
  assert.ok(safe.pointsAtStage < byClub.get("Club 1").pointsAtStage);
});

test("same-position and halfway history stay separate from the current round (#68 AC4)", () => {
  const renamed = (renames) => {
    const payload = seasonPayload(drawnOpener);
    for (const fixture of payload.content) {
      for (const side of fixture.teams) {
        if (renames[side.team.id]) side.team.name = renames[side.team.id];
      }
    }
    return payload;
  };
  const predecessor = renamed({});
  const current = renamed({ 5: "Promoted FC" });
  const next = renamed({ 5: "Promoted FC", 6: "New Boys" });

  const halfway = buildHalfwayHistory({
    seasonSeasons: [
      { season: "2098/99", compSeasonId: 1, payload: predecessor },
      { season: "2099/00", compSeasonId: 2, payload: current },
      { season: "2100/01", compSeasonId: 3, payload: next },
    ],
    currentPoints: 57,
    currentPosition: 1,
    coverageComplete: true,
  });
  assert.equal(halfway.matchesPlayed, 19);
  assert.equal(halfway.stage, 19);
  assert.equal(halfway.promoted.count, 2);
  assert.deepEqual(
    halfway.promoted.clubs.map((club) => `${club.season}:${club.club}`).sort(),
    ["2099/00:Promoted FC", "2100/01:New Boys"],
  );
  assert.equal(halfway.established.count, 16);
  assert.equal(halfway.unknownExcluded, 9, "1995/96-like missing predecessor excluded");
  assert.deepEqual(halfway.seasonsWithoutPredecessor, ["2098/99"]);
  assert.ok(
    halfway.unknownClubs.every((club) => club.season === "2098/99"),
    "unknown status is excluded from the promoted/established split",
  );

  const history = buildHistory({
    stageGameweek: 1,
    matchesPlayed: 1,
    currentSeason: "2101/02",
    current: { club: "Club 0", pointsAtStage: 1, position: 10 },
    seasons: [
      { season: "2098/99", compSeasonId: 1, payload: predecessor },
      { season: "2099/00", compSeasonId: 2, payload: current },
      { season: "2100/01", compSeasonId: 3, payload: next },
    ],
  });
  assert.equal(history.stageGameweek, 1);
  assert.equal(history.halfway.matchesPlayed, 19);
  assert.equal(history.halfway.reference.points, 1);
  assert.equal(history.samePosition.matchesPlayed, 1);
  assert.equal(history.samePosition.position, 10);
  assert.equal(history.samePosition.count, 3, "separate same-position sample at the selected stage");
  assert.ok(
    history.samePosition.clubs.every((club) => club.position === 10),
  );
  assert.ok(
    history.halfway.promoted.clubs.every((club) => club.pointsAtStage === 57),
    "halfway rows always come from match 19, never the selected round",
  );
});
