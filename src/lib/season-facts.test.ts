import assert from "node:assert/strict";
import test from "node:test";

import {
  PUBLISHED_BASELINE_REQUIRED_PPG,
  applicableRelief,
  archiveSummary,
  benchmarkGapLabel,
  currentStats,
  exposureFor,
  fixtureCountLabel,
  grossExposure,
  lastResultLabel,
  lastResultValue,
  lastWinLabel,
  previousNextMatch,
  previousStats,
  probabilityTrend,
  probabilityTrendNote,
  reliefLabelFor,
  requiredPaceTrend,
  revalidationAnnouncement,
  seasonRecord,
  shortClubName,
  showNextFixture,
  snapshotGameweek,
  survivalBlock,
} from "./season-facts.ts";
import type { FormEntry, Status } from "./status.ts";

/** The MD13 snapshot: winless, eight points, last win at home to Ipswich. */
function previousEntry(): FormEntry {
  return {
    position: 19,
    played: 13,
    points: 8,
    won: 1,
    drawn: 5,
    lost: 7,
    goalsFor: 15,
    goalsAgainst: 29,
    lastFive: [
      {
        gameweek: 13,
        opponent: "Newcastle United",
        atHome: false,
        score: "1-2",
        goalsFor: 1,
        goalsAgainst: 2,
        outcome: "L",
      },
    ],
    lastWin: {
      gameweek: 2,
      opponent: "Ipswich Town",
      atHome: true,
      score: "5-2",
      kickoff: 1788103800000,
    },
    winlessRun: 11,
    concededLastThree: 10,
    concededSeasonFirstThree: 6,
    manager: {
      firstGameweek: 11,
      matches: 3,
      points: 0,
      conceded: 10,
      firstThree: { points: 0, conceded: 10 },
    },
  };
}

/** The MD14 snapshot: the Coventry win, eleven points, winless run ended. */
function winEntry(): FormEntry {
  return {
    position: 19,
    played: 14,
    points: 11,
    won: 2,
    drawn: 5,
    lost: 7,
    goalsFor: 18,
    goalsAgainst: 30,
    lastFive: [
      {
        gameweek: 14,
        opponent: "Coventry City",
        atHome: true,
        score: "3-1",
        goalsFor: 3,
        goalsAgainst: 1,
        outcome: "W",
      },
    ],
    lastWin: {
      gameweek: 14,
      opponent: "Coventry City",
      atHome: true,
      score: "3-1",
      kickoff: 1796488500000,
    },
    winlessRun: 0,
    concededLastThree: 7,
    concededSeasonFirstThree: 6,
    manager: {
      firstGameweek: 11,
      matches: 4,
      points: 3,
      conceded: 11,
      firstThree: { points: 0, conceded: 10 },
    },
  };
}

/** The MD15 snapshot: the Palace defeat, still eleven points. */
function defeatEntry(): FormEntry {
  return {
    ...winEntry(),
    played: 15,
    lost: 8,
    goalsFor: 19,
    goalsAgainst: 32,
    lastFive: [
      {
        gameweek: 15,
        opponent: "Crystal Palace",
        atHome: false,
        score: "1-2",
        goalsFor: 1,
        goalsAgainst: 2,
        outcome: "L",
      },
      {
        gameweek: 14,
        opponent: "Coventry City",
        atHome: true,
        score: "3-1",
        goalsFor: 3,
        goalsAgainst: 1,
        outcome: "W",
      },
    ],
    winlessRun: 1,
    manager: {
      firstGameweek: 11,
      matches: 5,
      points: 3,
      conceded: 13,
      firstThree: { points: 0, conceded: 10 },
    },
  };
}

/** A full MD14 status whose latest match is the Coventry win. */
function winStatus(): Status {
  return {
    updatedAt: "2026-12-13T20:33:42.872Z",
    gameweek: 14,
    previousGameweek: 13,
    played: 14,
    won: 2,
    drawn: 5,
    lost: 7,
    points: 11,
    goalsFor: 18,
    goalsAgainst: 30,
    goalDifference: -12,
    position: 19,
    pointsFromSafety: 1,
    safety: { position: 17, team: "Ipswich Town", points: 12, gap: 1 },
    table: { previous: [], current: [] },
    form: { previous: previousEntry(), current: winEntry() },
    manager: {
      firstGameweek: 11,
      matches: 4,
      points: 3,
      conceded: 11,
      firstThree: { points: 0, conceded: 10 },
    },
    lastMatch: {
      gameweek: 14,
      opponent: "Coventry City",
      atHome: true,
      score: "3-1",
      goalsFor: 3,
      goalsAgainst: 1,
      kickoff: 1796488500000,
    },
    nextMatch: {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1797188400000,
    },
  };
}

/** A full MD15 status whose latest match is the Palace defeat. */
function defeatStatus(): Status {
  return {
    ...winStatus(),
    updatedAt: "2026-12-13T21:19:36.863Z",
    gameweek: 15,
    previousGameweek: 14,
    played: 15,
    lost: 8,
    goalsFor: 19,
    goalsAgainst: 32,
    goalDifference: -13,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 2 },
    form: { previous: winEntry(), current: defeatEntry() },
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

test("seasonRecord formats each snapshot's record", () => {
  assert.equal(seasonRecord(winEntry()), "2 W · 5 D · 7 L");
  assert.equal(seasonRecord(previousEntry()), "1 W · 5 D · 7 L");
  assert.equal(seasonRecord(defeatEntry()), "2 W · 5 D · 8 L");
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

test("previousStats reads the previous snapshot", () => {
  const rows = previousStats(previousEntry(), "46%", exposureFor(previousEntry()));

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

test("currentStats reads the current snapshot", () => {
  const rows = currentStats(winEntry(), "38%", exposureFor(winEntry()));

  assert.deepEqual(rows[0], [
    "Manchester United 3–1 Coventry City",
    "Last result, at Old Trafford",
  ]);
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

test("currentStats shows an away result home team first (AC22)", () => {
  const rows = currentStats(defeatEntry(), "38%", exposureFor(defeatEntry()));

  assert.deepEqual(rows[0], [
    "Crystal Palace 2–1 Manchester United",
    "Last result, away at Crystal Palace",
  ]);
});

test("previousStats shows an away last win home team first (AC35)", () => {
  const awayWin: FormEntry = {
    ...previousEntry(),
    lastWin: {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: "2-0",
      kickoff: null,
    },
  };

  const rows = previousStats(awayWin, "38%", "£350M");

  assert.deepEqual(rows[1], ["0–2", "Last three points: away at Arsenal"]);
});

test("previousStats follows the entry it is given, not the committed file", () => {
  const base = previousEntry();
  const synthetic: FormEntry = {
    ...base,
    winlessRun: 4,
    concededLastThree: 2,
    manager: {
      ...base.manager,
      firstThree: { points: 0, conceded: 9 },
    },
  };

  const rows = previousStats(synthetic, "46%", "£350M");

  assert.equal(rows[0][0], "4");
  assert.equal(rows[2][0], "9");
  assert.notEqual(rows[2][0], "2");
  assert.equal(rows[4][0], "1 W · 5 D · 7 L");
});

test("previousStats shows the manager's first three, not the last three (AC13)", () => {
  // The MD14 fixture carries concededLastThree 7 and a manager
  // first-three conceded of 10; the label promises the manager's first
  // three matches, so the row must show 10.
  assert.equal(winEntry().concededLastThree, 7);
  assert.equal(winEntry().manager.firstThree.conceded, 10);

  const rows = previousStats(winEntry(), "38%", "£350M");

  assert.deepEqual(rows[2], [
    "10",
    "Goals conceded in Pochettino's first three matches",
  ]);
});

test("the archive and revalidation prose is derived from status", () => {
  assert.equal(
    archiveSummary(winStatus()),
    "Matchday 14 standings · the bottom six. The 3–1 win over Coventry leaves United 19th on 11 points, one point behind 17th-placed Ipswich.",
  );
  assert.equal(
    revalidationAnnouncement(winStatus()),
    "Present-day snapshot revalidated. Manchester United sit 19th with 11 points after beating Coventry City 3–1.",
  );
  assert.equal(
    lastWinLabel(previousEntry().lastWin),
    "Last three points: 30 Aug, at home to Ipswich",
  );
});

test("the archive and revalidation prose follows a defeat", () => {
  assert.equal(
    archiveSummary(defeatStatus()),
    "Matchday 15 standings · the bottom six. The 2–1 defeat at Crystal Palace leaves United 19th on 11 points, 2 points behind 17th-placed Sunderland.",
  );
  assert.equal(
    revalidationAnnouncement(defeatStatus()),
    "Present-day snapshot revalidated. Manchester United sit 19th with 11 points after losing 2–1 at Crystal Palace.",
  );
});

test("result relief applies only to its own match", () => {
  assert.equal(applicableRelief(winStatus()), 140);
  assert.equal(applicableRelief(defeatStatus()), 0);
});

test("exposureFor is gross once the relief match has passed (AC25)", () => {
  assert.equal(exposureFor(defeatEntry()), "£350M");
  assert.equal(grossExposure(), "£350M");
});

test("exposureFor is net while the Coventry relief still applies (AC25)", () => {
  // The previous snapshot of the MD15 status is the Coventry win itself.
  assert.equal(exposureFor(winEntry()), "£210M");
  assert.equal(exposureFor(defeatStatus().form.previous), "£210M");
  assert.equal(exposureFor(defeatStatus().form.current), "£350M");
});

test("behind the line the archive names the points behind safety (AC21a)", () => {
  const summary = archiveSummary(defeatStatus());

  assert.ok(summary.includes("2 points behind 17th-placed Sunderland"), summary);
  assert.ok(!summary.includes("level with"), summary);
});

test("above the line the archive reads clear of safety, never level (AC21b)", () => {
  const above: Status = {
    ...defeatStatus(),
    position: 16,
    points: 14,
    pointsFromSafety: 0,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 0 },
  };

  const summary = archiveSummary(above);

  assert.ok(summary.includes("one point clear of 17th-placed Sunderland"), summary);
  assert.ok(!summary.includes("level with"), summary);
  assert.ok(!summary.includes("behind"), summary);
});

test("level on points reads as level on points with the safety club (AC21c)", () => {
  const level: Status = {
    ...defeatStatus(),
    pointsFromSafety: 0,
    safety: { position: 17, team: "Sunderland", points: 11, gap: 0 },
  };

  const summary = archiveSummary(level);

  assert.ok(
    summary.includes("level on points with 17th-placed Sunderland"),
    summary,
  );
  assert.ok(!summary.includes("level behind"), summary);
});

test("when safety is United itself the archive does not name United as the opponent (AC32)", () => {
  const selfSafety: Status = {
    ...defeatStatus(),
    position: 17,
    points: 13,
    pointsFromSafety: 0,
    safety: { position: 17, team: "Manchester United", points: 13, gap: 0 },
  };

  const summary = archiveSummary(selfSafety);

  assert.ok(summary.includes("above the line"), summary);
  assert.ok(!summary.includes("17th-placed Manchester United"), summary);
  assert.ok(!summary.includes("level on points with 17th-placed"), summary);
});

test("the probability trend follows the sign of the delta (AC36)", () => {
  assert.deepEqual(probabilityTrend(8.6, "vs. matchday 14"), {
    direction: "up",
    value: "9%",
    label: "vs. matchday 14",
  });
  assert.deepEqual(probabilityTrend(-8.6, "vs. matchday 14"), {
    direction: "down",
    value: "9%",
    label: "vs. matchday 14",
  });
  assert.deepEqual(probabilityTrend(0, "vs. matchday 14"), {
    direction: "flat",
    value: "0%",
    label: "vs. matchday 14",
  });
});

test("a sub-half-point probability move is flat, never a 0% arrow move (AC56)", () => {
  // The badge and the gauge render whole percents: -0.1 and +0.1 round to
  // the same whole number the gauge shows, so the rendered trend is flat
  // (no arrow in TrendBadge) in both directions, exactly as for 0.
  for (const delta of [-0.1, 0.1, 0]) {
    const trend = probabilityTrend(delta, "vs. matchday 14");
    assert.equal(trend.direction, "flat", `delta ${delta}`);
    assert.equal(trend.value, "0%", `delta ${delta}`);
    assert.equal(
      probabilityTrendNote(trend, 37.8, 14),
      "unchanged since matchday 14",
      `delta ${delta}`,
    );
  }

  // Otherwise the note quotes the baseline with the same whole-percent
  // rounding as the gauge (37.8 -> 38%, 46.4 -> 46%).
  assert.equal(
    probabilityTrendNote(probabilityTrend(-8.6, "vs. matchday 14"), 46.4, 14),
    "Down from 46% at matchday 14",
  );
  assert.equal(
    probabilityTrendNote(probabilityTrend(8.6, "vs. matchday 14"), 37.8, 14),
    "Up from 38% at matchday 14",
  );
});

test("the required pace trend follows the sign of the change (AC28)", () => {
  const baseline = PUBLISHED_BASELINE_REQUIRED_PPG;

  const falling = requiredPaceTrend(baseline - 0.02);
  assert.equal(falling.direction, "down");
  assert.equal(falling.value, "-0.02");
  assert.equal(falling.label, "PPG Relief");

  const rising = requiredPaceTrend(baseline + 0.02);
  assert.equal(rising.direction, "up");
  assert.equal(rising.value, "+0.02");
  assert.notEqual(rising.label, "PPG Relief");

  const unchanged = requiredPaceTrend(baseline);
  assert.equal(unchanged.direction, "flat");
  assert.equal(unchanged.value, "0.00");
});

test("the relief label describes the snapshot it is taken from (AC62)", () => {
  // Previous snapshot of the MD15 status is the MD14 Coventry win: relief
  // applies there, and not to the MD15 Palace defeat that followed it.
  assert.equal(reliefLabelFor(winEntry()), "↑ +£140M Exposure Relief");
  assert.equal(
    reliefLabelFor(defeatEntry()),
    "No result relief from the latest match",
  );
  assert.equal(reliefLabelFor(previousEntry()), "No result relief from the latest match");
});

test("the previous Next is the fixture after the previous snapshot's latest match (AC63)", () => {
  // Normal sequence: previous latest MD14, lastMatch MD15 is its next.
  const normal = defeatStatus();
  assert.equal(previousNextMatch(normal)?.opponent, "Crystal Palace");
  assert.equal(showNextFixture(normal, false), true);
  assert.equal(showNextFixture(normal, true), true);

  // Postponed earlier round: previous latest is MD14 but the MD15 fixture
  // was postponed (still the upcoming nextMatch at MD17) and MD16 is the
  // last match played. The already-played MD16 must not be shown as the
  // previous snapshot's Next; the postponed MD15 fixture is.
  const postponed: Status = {
    ...defeatStatus(),
    gameweek: 16,
    previousGameweek: 15,
    form: {
      previous: winEntry(),
      current: {
        ...defeatEntry(),
        played: 16,
        lastFive: [
          {
            gameweek: 16,
            opponent: "Arsenal",
            atHome: false,
            score: "2-0",
            goalsFor: 2,
            goalsAgainst: 0,
            outcome: "W",
          },
        ],
      },
    },
    lastMatch: {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: "2-0",
      goalsFor: 2,
      goalsAgainst: 0,
      kickoff: 1797784200000,
    },
    nextMatch: {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1797188400000,
    },
  };
  assert.equal(previousNextMatch(postponed)?.opponent, "Crystal Palace");
  assert.equal(showNextFixture(postponed, false), true);

  // When neither the last match nor the upcoming fixture is the round
  // after the previous snapshot's latest match, the Next row is hidden
  // rather than naming an already-played match.
  const unknowable: Status = {
    ...postponed,
    nextMatch: {
      gameweek: 17,
      opponent: "Liverpool",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1798390200000,
    },
  };
  assert.equal(previousNextMatch(unknowable), null);
  assert.equal(showNextFixture(unknowable, false), false);

  // Season's first match: no previous latest match, so no previous Next.
  const firstMatch: Status = {
    ...defeatStatus(),
    form: {
      previous: { ...previousEntry(), played: 0, lastFive: [] },
      current: defeatEntry(),
    },
  };
  assert.equal(previousNextMatch(firstMatch), null);
  assert.equal(showNextFixture(firstMatch, false), false);
});

test("the matchday label follows the gameweek in a blank round (AC64)", () => {
  const blank: Status = { ...defeatStatus(), gameweek: 16, played: 15 };

  assert.equal(snapshotGameweek(blank, true), 16);
  assert.equal(snapshotGameweek(blank, false), blank.previousGameweek);
  assert.ok(archiveSummary(blank).startsWith("Matchday 16 standings"), archiveSummary(blank));
  assert.ok(!archiveSummary(blank).startsWith("Matchday 15 standings"), archiveSummary(blank));
});

test("at season end the survival block never says points are still required (AC65)", () => {
  const reached = survivalBlock({
    points: 45,
    pointsNeeded: 0,
    remainingFixtures: 0,
    survivalTarget: 40,
  });
  assert.equal(reached.eyebrow, "Season complete");
  assert.equal(reached.value, 45);
  assert.equal(reached.sentence, "Survival secured by 5 points");
  assert.ok(!reached.eyebrow.includes("still required"));

  const missed = survivalBlock({
    points: 35,
    pointsNeeded: 5,
    remainingFixtures: 0,
    survivalTarget: 40,
  });
  assert.equal(missed.eyebrow, "Season complete");
  assert.equal(missed.value, 35);
  assert.equal(missed.sentence, "5 points short of survival");

  const midSeason = survivalBlock({
    points: 11,
    pointsNeeded: 29,
    remainingFixtures: 23,
    survivalTarget: 40,
  });
  assert.equal(midSeason.eyebrow, "Points still required");
  assert.equal(midSeason.value, 29);
  assert.equal(midSeason.sentence, null);
});

test("the benchmark gap names above and below after the sign (AC66)", () => {
  assert.equal(benchmarkGapLabel(2.0, 1.8), "0.20 PPG above the benchmark");
  assert.equal(benchmarkGapLabel(1.6, 1.8), "0.20 PPG below the benchmark");
  assert.equal(benchmarkGapLabel(1.8, 1.8), "Level with the benchmark");
  assert.ok(!benchmarkGapLabel(2.0, 1.8).includes("below"));
  assert.ok(!benchmarkGapLabel(1.6, 1.8).includes("above"));
});

test("badge and note use the same rounded percents, arrow only on a real change (AC68)", () => {
  // Raw delta -0.6 but both sides round to 38%: flat, no arrow badge.
  const residue = probabilityTrend(-0.6, "vs. matchday 14", 37.7, 38.3);
  assert.equal(residue.direction, "flat");
  assert.equal(residue.value, "0%");
  assert.equal(probabilityTrendNote(residue, 38.3, 14), "unchanged since matchday 14");

  // Rounded change 46 -> 38 is 8 points, matching gauge and note.
  const real = probabilityTrend(-8.6, "vs. matchday 14", 37.7, 46.4);
  assert.equal(real.direction, "down");
  assert.equal(real.value, "8%");
  assert.equal(
    probabilityTrendNote(real, 46.4, 14),
    "Down from 46% at matchday 14",
  );

  const up = probabilityTrend(8.6, "vs. matchday 14", 46.4, 37.8);
  assert.equal(up.direction, "up");
  assert.equal(up.value, "8%");
  assert.equal(probabilityTrendNote(up, 37.8, 14), "Up from 38% at matchday 14");
});

test("both Manchester clubs get unambiguous short names (AC70)", () => {
  assert.equal(shortClubName("Manchester City"), "Man City");
  assert.equal(shortClubName("Manchester United"), "Manchester United");
  assert.notEqual(
    shortClubName("Manchester City"),
    shortClubName("Manchester United"),
  );
  assert.equal(shortClubName("Leicester City"), "Leicester");
  assert.equal(shortClubName("Hull City"), "Hull");
  assert.equal(shortClubName("Coventry City"), "Coventry");
  assert.equal(shortClubName("Ipswich Town"), "Ipswich");
});

test("one remaining fixture is singular everywhere (AC71)", () => {
  assert.equal(fixtureCountLabel(1), "1 fixture");
  assert.equal(fixtureCountLabel(0), "0 fixtures");
  assert.equal(fixtureCountLabel(23), "23 fixtures");
});
