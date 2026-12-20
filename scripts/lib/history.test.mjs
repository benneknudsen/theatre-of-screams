import { archivedSeason } from "./history-archive.mjs";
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
  buildHistory,
  buildSeasonTable,
  HISTORY_PAGE_SIZE,
  HISTORY_WINDOW_SEASON_COUNT,
  historyWindowSeasons,
  loadCompSeasons,
  loadHistorySeason,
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

test("the window is the last N completed seasons before the current one (F5)", () => {
  assert.equal(HISTORY_WINDOW_SEASON_COUNT, 7);
  const window = historyWindowSeasons(compSeasonsList(), 841);
  assert.deepEqual(window, [
    { season: "2019/20", compSeasonId: 274 },
    { season: "2020/21", compSeasonId: 363 },
    { season: "2021/22", compSeasonId: 418 },
    { season: "2022/23", compSeasonId: 489 },
    { season: "2023/24", compSeasonId: 578 },
    { season: "2024/25", compSeasonId: 719 },
    { season: "2025/26", compSeasonId: 777 },
  ]);

  // Order in the feed payload does not matter; ids do.
  const shuffled = [...compSeasonsList()].reverse();
  assert.deepEqual(historyWindowSeasons(shuffled, 841), window);
});

test("the window rolls a year forward with the seasons list alone, no code change (F5, AC4)", () => {
  // One more completed season in the list and the current season moving
  // on must slide the window: 2019/20 drops out, 2026/27 (841, long-form
  // label in the feed) becomes the last completed season.
  const rolled = compSeasonsList([{ id: 900, label: "2027/28" }]);
  const window = historyWindowSeasons(rolled, 900);
  assert.deepEqual(window, [
    { season: "2020/21", compSeasonId: 363 },
    { season: "2021/22", compSeasonId: 418 },
    { season: "2022/23", compSeasonId: 489 },
    { season: "2023/24", compSeasonId: 578 },
    { season: "2024/25", compSeasonId: 719 },
    { season: "2025/26", compSeasonId: 777 },
    { season: "2026/27", compSeasonId: 841 },
  ]);

  // Fewer completed seasons than the window needs fails loudly.
  assert.throws(
    () => historyWindowSeasons(compSeasonsList().slice(0, 3), 363),
    /only 2 completed seasons before 2020\/21/,
  );
  // An unknown current season fails loudly too, never a guessed window.
  assert.throws(
    () => historyWindowSeasons(compSeasonsList(), 9999),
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
