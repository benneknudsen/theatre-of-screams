import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { copyFacts } from "./copy-facts.ts";
import {
  clockBody,
  clockDays,
  clockEyebrow,
  clockParts,
  eraLeadFor,
  leadFor,
  pointsNote,
  positionNote,
  simulationNote,
  viewedStatus,
} from "./match-notes.ts";
import type { Simulation } from "./simulation.ts";
import { archiveSummary } from "./season-facts.ts";
import type { Status } from "./status.ts";

/** Explicit MD15 fixture: lost 1–2 at Crystal Palace, still 19th on 11. */
function defeatStatus(): Status {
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
    table: { previous: [], current: [] },
    form: {
      previous: {
        position: 19,
        played: 14,
        points: 11,
        won: 2,
        drawn: 5,
        lost: 7,
        goalsFor: 18,
        goalsAgainst: 30,
        lastFive: [],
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
      },
      current: {
        position: 19,
        played: 15,
        points: 11,
        won: 2,
        drawn: 5,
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
        ],
        lastWin: {
          gameweek: 14,
          opponent: "Coventry City",
          atHome: true,
          score: "3-1",
          kickoff: 1796488500000,
        },
        winlessRun: 1,
        concededLastThree: 6,
        concededSeasonFirstThree: 6,
        manager: {
          firstGameweek: 11,
          matches: 5,
          points: 3,
          conceded: 13,
          firstThree: { points: 0, conceded: 10 },
        },
      },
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

/** Explicit MD14 fixture: beat Coventry City 3–1 at home, 19th on 11. */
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
    form: {
      previous: {
        position: 19,
        played: 13,
        points: 8,
        won: 1,
        drawn: 5,
        lost: 7,
        goalsFor: 15,
        goalsAgainst: 29,
        lastFive: [],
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
      },
      current: {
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
      },
    },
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

/** Explicit MD16 fixture: drew 1–1 at home with Brentford, 16 played, 12 points. */
function drawStatus(): Status {
  const win = winStatus();

  return {
    ...win,
    gameweek: 16,
    previousGameweek: 15,
    played: 16,
    drawn: 6,
    lost: 8,
    points: 12,
    goalsFor: 20,
    goalsAgainst: 33,
    goalDifference: -13,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 14, gap: 2 },
    form: {
      previous: win.form.current,
      current: {
        ...win.form.current,
        played: 16,
        points: 12,
        drawn: 6,
        lost: 8,
        goalsFor: 20,
        goalsAgainst: 33,
        lastFive: [
          {
            gameweek: 16,
            opponent: "Brentford",
            atHome: true,
            score: "1-1",
            goalsFor: 1,
            goalsAgainst: 1,
            outcome: "D",
          },
        ],
        winlessRun: 1,
        manager: {
          firstGameweek: 11,
          matches: 6,
          points: 4,
          conceded: 14,
          firstThree: { points: 0, conceded: 10 },
        },
      },
    },
    manager: {
      firstGameweek: 11,
      matches: 6,
      points: 4,
      conceded: 14,
      firstThree: { points: 0, conceded: 10 },
    },
    lastMatch: {
      gameweek: 16,
      opponent: "Brentford",
      atHome: true,
      score: "1-1",
      goalsFor: 1,
      goalsAgainst: 1,
      kickoff: 1798000000000,
    },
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
}

/** Minimal explicit simulation for the copyFacts last-result line below. */
function simulationFixture(): Simulation {
  const snapshot = (
    throughGameweek: number,
    relegationProbability: number,
  ) => ({
    throughGameweek,
    matchesPlayed: throughGameweek * 10,
    remainingFixtures: 380 - throughGameweek * 10,
    pointsAtCutoff: 11,
    positionAtCutoff: 19,
    relegationProbability,
    expectedPoints: 41.7,
    meanPosition: 16.04,
  });

  return {
    model: {
      name: "The Screams Model",
      method: "Poisson goal model",
      runs: 10000,
      seed: 1,
      generatedAt: "2026-12-13T21:19:36.863Z",
      source: "fixture",
      homeAverageGoals: 1.5,
      horizon: {
        halfLifeMatchdays: 20,
        flatten: 0.3,
        priorSeason: 0.5,
        priorMatches: 100,
      },
    },
    variants: {
      equalTeams: 47.9,
      formOnly: 59.9,
      ratingsAtFaceValue: 14.8,
    },
    references: {
      asOf: "2026-12-13",
      note: "fixture",
      source: "fixture",
      url: "https://example.invalid",
      models: [],
    },
    snapshots: {
      previous: snapshot(14, 37.8),
      current: snapshot(15, 37.7),
    },
    delta: -0.1,
  };
}

function scoreIn(text: string): string {
  const match = text.match(/\d+–\d+/);
  assert.ok(match, `no scoreline in: ${text}`);
  return match[0];
}

test("eraLeadFor counts played matches, not the gameweek number (AC44)", () => {
  const blankRound = defeatStatus();
  const withBlankRound = {
    ...blankRound,
    previousGameweek: 16,
    form: {
      ...blankRound.form,
      previous: { ...blankRound.form.previous, played: 15 },
    },
  };

  assert.equal(
    eraLeadFor(withBlankRound.form.previous),
    "15 matches have turned an era of restoration into a survival document.",
  );
});

test("leadFor names a home win with 'over' and the home-first score", () => {
  const lead = leadFor(winStatus());

  assert.ok(lead.includes("A 3–1 win over Coventry City"), lead);
  assert.ok(!lead.includes("A 3–1 win at Coventry City"), lead);
});

test("leadFor names an away defeat with 'at' and the home-first score", () => {
  const lead = leadFor(defeatStatus());

  assert.ok(lead.includes("A 2–1 defeat at Crystal Palace"), lead);
  assert.ok(!lead.includes("1–2"), lead);
  assert.ok(!lead.includes("defeat over"), lead);
});

test("leadFor names a home draw with 'with', never 'over'", () => {
  const lead = leadFor(drawStatus());

  assert.ok(lead.includes("A 1–1 draw with Brentford"), lead);
  assert.ok(!lead.includes("draw over"), lead);
});

test("leadFor shows the same scoreline as the last-result line for the match", () => {
  for (const fixture of [winStatus(), defeatStatus(), drawStatus()]) {
    const facts = copyFacts(fixture, simulationFixture());

    assert.equal(scoreIn(leadFor(fixture)), scoreIn(facts.lastResultLine));
    assert.equal(scoreIn(leadFor(fixture)), facts.lastScore);
  }
});

test("after a defeat the notes carry no win's language", () => {
  const defeat = defeatStatus();
  const forbidden = ["win over", "beat", "victory", "Three points"];

  assert.ok(positionNote(defeat).includes("19"), positionNote(defeat));
  assert.ok(pointsNote(defeat).includes("11"), pointsNote(defeat));
  assert.ok(!pointsNote(defeat).includes("gained"), pointsNote(defeat));

  for (const note of [positionNote(defeat), pointsNote(defeat), clockBody(defeat)]) {
    for (const phrase of forbidden) {
      assert.ok(
        !note.toLowerCase().includes(phrase.toLowerCase()),
        `defeat note must not say "${phrase}": ${note}`,
      );
    }
  }
});

test("after a win the points came from that win and nothing is frozen", () => {
  const win = winStatus();

  assert.ok(
    pointsNote(win).includes("Three points gained"),
    pointsNote(win),
  );
  assert.ok(pointsNote(win).includes("11"), pointsNote(win));
  assert.ok(
    !clockEyebrow(win).toLowerCase().includes("frozen"),
    clockEyebrow(win),
  );
  assert.ok(
    !clockBody(win).toLowerCase().includes("frozen"),
    clockBody(win),
  );
});

test("clockDays counts the days since the last win's kick-off", () => {
  const defeat = defeatStatus();
  const kickoff = defeat.form.current.lastWin?.kickoff;
  assert.ok(kickoff !== null && kickoff !== undefined, "fixture has a last win");

  const expectedDays = Math.floor(
    (Date.parse(defeat.updatedAt) - kickoff) / 86_400_000,
  );

  assert.ok(expectedDays > 0, "fixture's win is not on the status day");
  assert.equal(clockDays(defeat), expectedDays);
});

test("safety sentences follow the standings, never the clamped gap (AC21)", () => {
  const behind = defeatStatus();
  assert.ok(
    leadFor(behind).includes("2 points behind 17th-placed Sunderland"),
    leadFor(behind),
  );
  assert.ok(
    positionNote(behind).includes("2 points behind 17th-placed Sunderland"),
    positionNote(behind),
  );

  const above: Status = {
    ...defeatStatus(),
    position: 16,
    points: 14,
    pointsFromSafety: 0,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 0 },
    form: {
      ...defeatStatus().form,
      current: { ...defeatStatus().form.current, position: 16, points: 14 },
    },
  };
  for (const sentence of [leadFor(above), positionNote(above)]) {
    assert.ok(
      sentence.includes("one point clear of 17th-placed Sunderland"),
      sentence,
    );
    assert.ok(!sentence.includes("level with"), sentence);
    assert.ok(!sentence.includes("behind"), sentence);
  }

  const level: Status = {
    ...defeatStatus(),
    pointsFromSafety: 0,
    safety: { position: 17, team: "Sunderland", points: 11, gap: 0 },
  };
  for (const sentence of [leadFor(level), positionNote(level)]) {
    assert.ok(
      sentence.includes("level on points with 17th-placed Sunderland"),
      sentence,
    );
    assert.ok(!sentence.includes("level behind"), sentence);
  }
});

test("the baseline clock freezes at the fixture after its latest played match (AC77)", () => {
  // Blank round: the previous snapshot's nominal gameweek is 16, but its
  // latest played match is gameweek 14. The fixture after that match is
  // the postponed gameweek 15 match (still the next match); its kick-off
  // freezes the baseline clock, 20 days after the last win — not the
  // gameweek 17 last match, 34 days after it.
  const base = defeatStatus();
  const lastWinKickoff = 1788103800000;
  const followingKickoff = lastWinKickoff + 20 * 86_400_000;
  const blank: Status = {
    ...base,
    gameweek: 17,
    previousGameweek: 16,
    lastMatch: {
      gameweek: 17,
      opponent: "Arsenal",
      atHome: false,
      score: "2-0",
      goalsFor: 2,
      goalsAgainst: 0,
      kickoff: followingKickoff + 14 * 86_400_000,
    },
    nextMatch: {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: followingKickoff,
    },
    form: {
      previous: {
        ...base.form.previous,
        played: 14,
        lastFive: [
          {
            gameweek: 14,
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
          kickoff: lastWinKickoff,
        },
      },
      current: base.form.current,
    },
  };

  const viewed = viewedStatus(blank, false);
  assert.equal(
    viewed.updatedAt,
    new Date(followingKickoff).toISOString(),
    "the baseline freeze is the kick-off after its latest played match",
  );
  assert.equal(clockDays(viewed), 20);
  assert.ok(clockBody(viewed).includes("20 days since the last league win"), clockBody(viewed));
  assert.ok(!clockBody(viewed).includes("34 days"), clockBody(viewed));

  // The present day keeps the status timestamp untouched.
  assert.equal(viewedStatus(blank, true).updatedAt, blank.updatedAt);
});

test("clockParts splits an elapsed span from kick-off to now (#40 AC1)", () => {
  const kickoff = 1796488500000;
  const day = 86_400_000;
  const hour = 3_600_000;
  const minute = 60_000;

  assert.deepEqual(clockParts(kickoff, kickoff + 1_000), {
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 1,
  });
  assert.deepEqual(
    clockParts(
      kickoff,
      kickoff + 8 * day + 5 * hour + 6 * minute + 49_000,
    ),
    { days: 8, hours: 5, minutes: 6, seconds: 49 },
  );
  assert.deepEqual(clockParts(kickoff, kickoff - 1_000), {
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
  assert.deepEqual(clockParts(null, kickoff + 8 * day), {
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
});

test("clockDays and clockBody default to updatedAt and accept an explicit now (#40 AC1)", () => {
  const defeat = defeatStatus();
  const kickoff = defeat.form.current.lastWin?.kickoff;
  assert.ok(kickoff !== null && kickoff !== undefined, "fixture has a last win");

  // Without `now` the output is exactly the pre-#40 behaviour: the span
  // ends at the status timestamp, not at the real clock.
  const expectedDays = Math.floor(
    (Date.parse(defeat.updatedAt) - kickoff) / 86_400_000,
  );
  assert.equal(clockDays(defeat), expectedDays);
  assert.ok(
    clockBody(defeat).includes(
      `${expectedDays} ${expectedDays === 1 ? "day" : "days"} since the last league win`,
    ),
    clockBody(defeat),
  );

  // With `now` both count to the same instant, so prose and pill agree.
  const now = kickoff + 9 * 86_400_000 + 5 * 3_600_000;
  assert.equal(clockDays(defeat, now), 9);
  assert.ok(
    clockBody(defeat, now).includes("9 days since the last league win"),
    clockBody(defeat, now),
  );
  assert.deepEqual(clockParts(kickoff, now), {
    days: 9,
    hours: 5,
    minutes: 0,
    seconds: 0,
  });
});

test("ClockOfDespair derives its pills from a ticking clock, never a frozen literal (#40 AC2)", () => {
  const root = new URL("../../", import.meta.url);
  const source = readFileSync(
    root.pathname + "src/components/radar/ClockOfDespair.tsx",
    "utf8",
  );

  assert.ok(
    !/value:\s*["']\d+["']/.test(source),
    "ClockOfDespair must not hardcode a pill value literal",
  );
  assert.ok(
    !/\bFROZEN\b/.test(source),
    "ClockOfDespair must not reintroduce a FROZEN pill object",
  );
  assert.ok(
    source.includes("clockParts"),
    "ClockOfDespair must derive its pills via clockParts",
  );
  assert.ok(
    source.includes("setInterval"),
    "ClockOfDespair must tick with setInterval",
  );
});

test("simulationNote names its own cutoff gameweek", () => {
  const note = simulationNote({
    throughGameweek: 15,
    matchesPlayed: 149,
    remainingFixtures: 231,
    pointsAtCutoff: 11,
    positionAtCutoff: 19,
    relegationProbability: 37.7,
    expectedPoints: 41.7,
    meanPosition: 16.04,
  });

  assert.ok(note.includes("Matchday 15"), note);
});

test("position and archive notes state the facts once without replaying the match (#77)", () => {
  const draw = drawStatus();
  const note = positionNote(draw);
  const summary = archiveSummary(draw);

  assert.match(note, /after \d+ matches/);
  assert.ok(note.includes("after 16 matches"), note);
  assert.ok(!note.includes("defeat"), note);
  assert.ok(!note.includes("leaves United"), note);

  assert.ok(summary.includes("United are"), summary);
  assert.ok(summary.includes("points after"), summary);
  assert.ok(!summary.includes("defeat"), summary);
  assert.ok(!summary.includes("leaves United"), summary);
  assert.ok(!summary.includes("behind"), summary);
});
