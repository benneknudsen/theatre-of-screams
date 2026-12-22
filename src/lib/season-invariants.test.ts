import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import simulationRaw from "../data/simulation.json" with { type: "json" };
import { absurdFacts } from "./absurd-facts.ts";
import { copyFacts, fillTemplate } from "./copy-facts.ts";
import { transformSnapshotData } from "./data-transformer.ts";
import { splitFactNumbers } from "./fact-tokens.ts";
import { dropZoneRows } from "./league-table.ts";
import { roundSumsToDelta } from "./round-decomposition.ts";
import type { Simulation } from "./simulation.ts";
import {
  managerPpgFor,
  previousNextMatch,
  rescuePath,
  showNextFixture,
} from "./season-facts.ts";
import { resultLine, status, type FormEntry, type Status } from "./status.ts";

const simulation = simulationRaw as Simulation;
const ROOT = new URL("../../", import.meta.url);

/**
 * Invariants on the committed data: whatever matchday the feed has reached,
 * the two snapshots must agree with themselves, with the table and with the
 * headline status fields.
 */

function expectedOutcome(goalsFor: number, goalsAgainst: number): string {
  if (goalsFor > goalsAgainst) return "W";
  if (goalsFor === goalsAgainst) return "D";
  return "L";
}

/**
 * At the season's first match there is no previous snapshot yet
 * (`form.previous.played === 0`, no matches in it), so every assertion
 * about the previous snapshot is skipped rather than failing on the
 * empty snapshot; the current-snapshot assertions still run.
 */
function previousSnapshotApplies(candidate: Status): boolean {
  return candidate.form.previous.played > 0;
}

test("each snapshot's record adds up", () => {
  for (const [label, form] of [
    ["previous", status.form.previous],
    ["current", status.form.current],
  ] as const) {
    if (label === "previous" && !previousSnapshotApplies(status)) continue;
    assert.equal(
      form.won + form.drawn + form.lost,
      form.played,
      `${label}: won + drawn + lost must equal played`,
    );
    assert.equal(
      form.points,
      3 * form.won + form.drawn,
      `${label}: points must come from its own record`,
    );
    assert.ok(form.lastFive.length <= 5, `${label}: at most five recent matches`);
    for (const match of form.lastFive) {
      assert.equal(
        match.outcome,
        expectedOutcome(match.goalsFor, match.goalsAgainst),
        `${label}: outcome of matchday ${match.gameweek} must match its score`,
      );
    }
  }
});

test("the latest form match is a real, internally consistent result", () => {
  // The generator (scripts/simulate-season.mjs) writes both the headline
  // fields and the form entry from the same source in the same run, so the
  // two copies agreeing is a pipeline invariant. The cross-copy assertions
  // below are what catch the failure class where the headline fields lag
  // one matchday behind while the form data has been updated.
  const latest = status.form.current.lastFive[0];
  assert.ok(latest, "the current snapshot has a latest match");
  assert.ok(status.lastMatch, "there is a last match");

  assert.equal(latest.gameweek, status.lastMatch.gameweek);
  assert.equal(latest.opponent, status.lastMatch.opponent);
  assert.equal(latest.score, status.lastMatch.score);
  assert.equal(status.lastMatch.gameweek, status.gameweek);

  assert.ok(latest.gameweek >= 1, "latest match is a real round");
  assert.ok(latest.opponent.trim().length > 0, "latest match names an opponent");
  assert.equal(
    latest.outcome,
    expectedOutcome(latest.goalsFor, latest.goalsAgainst),
    "latest outcome must match its own score",
  );
});

/**
 * Invariants that hold for `nextMatch` whatever the feed has reached. A
 * postponed match can be United's next fixture while `status.gameweek` is
 * already later, so no `gameweek + 1` assumption is made: the next match is
 * simply a real fixture (a numbered round against a named opponent). Its
 * kick-off is deliberately not ordered against the last match played: a
 * postponed, not-yet-rearranged fixture still carries kick-off from its
 * original date, before the latest played match.
 */
function nextMatchViolations(candidate: Status): string[] {
  const next = candidate.nextMatch;
  if (!next) return [];

  const violations: string[] = [];
  if (!(next.gameweek >= 1)) {
    violations.push(`nextMatch.gameweek ${next.gameweek} is not a real round`);
  }
  if (!next.opponent.trim()) {
    violations.push("nextMatch.opponent is empty");
  }
  // A "next" fixture that is a copy of the latest match — same round, same
  // opponent, same kick-off — is not a fixture at all, however it got there.
  const last = candidate.lastMatch;
  if (
    last &&
    next.gameweek === last.gameweek &&
    next.opponent === last.opponent &&
    next.kickoff === last.kickoff
  ) {
    violations.push(
      "nextMatch is identical to lastMatch (same gameweek, opponent and kickoff)",
    );
  }
  return violations;
}

test("the next match, when there is one, is a real later fixture", () => {
  assert.deepEqual(nextMatchViolations(status), []);
});

test("a postponed next match (AC30) is allowed to be an earlier round with an earlier kick-off", () => {
  // Built from explicit fixture matches, never from the committed
  // `status`: at the final matchday the committed season has no next
  // match, and this case must stay green whatever the feed has reached.
  const lastMatch = {
    gameweek: 18,
    opponent: "Arsenal",
    atHome: true,
    score: "2-0",
    goalsFor: 2,
    goalsAgainst: 0,
    kickoff: 1_000,
  };
  const postponedNext = {
    ...lastMatch,
    gameweek: 17,
    opponent: "Postponed FC",
    score: null,
    goalsFor: null,
    goalsAgainst: null,
    kickoff: 500,
  };
  const postponed: Status = {
    ...status,
    gameweek: 18,
    lastMatch,
    nextMatch: postponedNext,
  };

  assert.deepEqual(nextMatchViolations(postponed), []);

  // Positive control (AC52): a "next" match identical to the latest match
  // — same gameweek, same opponent, same kick-off — must be caught.
  const copyOfLast: Status = {
    ...postponed,
    nextMatch: { ...lastMatch },
  };
  const copyViolations = nextMatchViolations(copyOfLast);
  assert.ok(
    copyViolations.some((violation) => violation.includes("identical")),
    copyViolations.join("; "),
  );

  const notARealFixture: Status = {
    ...postponed,
    nextMatch: { ...postponedNext, gameweek: 0, opponent: " " },
  };
  const violations = nextMatchViolations(notARealFixture);
  assert.ok(
    violations.some((violation) => violation.includes("gameweek")),
    violations.join("; "),
  );
  assert.ok(
    violations.some((violation) => violation.includes("opponent")),
    violations.join("; "),
  );
});

/**
 * The gap the generator writes (`scripts/simulate-season.mjs`) is clamped:
 * once United are above the safety club it is 0, never negative.
 */
function assertSafetyGap(safetyGap: number, safetyPoints: number, points: number) {
  assert.equal(safetyGap, Math.max(0, safetyPoints - points));
  assert.ok(safetyGap >= 0, "the clamped gap is never negative");
}

test("positions are real places and the safety gap is clamped", () => {
  // The generator writes the headline position/pointsFromSafety fields and
  // the snapshot's own as copies from the same source in the same run, so
  // the copies agreeing — and the gap following from the snapshot's points
  // — is a pipeline invariant, pinned here in addition to the AC20 case.
  const positions = [
    status.position,
    status.form.current.position,
    status.safety.position,
  ];
  if (previousSnapshotApplies(status)) {
    positions.push(status.form.previous.position);
  }
  for (const position of positions) {
    assert.ok(position >= 1 && position <= 20, `position ${position} is a real place`);
  }
  assert.equal(status.form.current.position, status.position);
  assert.equal(status.pointsFromSafety, status.safety.gap);
  assertSafetyGap(status.safety.gap, status.safety.points, status.form.current.points);
  assert.ok(status.pointsFromSafety >= 0, "points from safety is never negative");
});

test("above the line the clamped gap is 0 without breaking the invariant (AC20)", () => {
  // United 16th on 14 points, Sunderland 17th on 13: the unclamped
  // difference is -1, the written gap is clamped to 0.
  assertSafetyGap(0, 13, 14);
});

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
  return out;
}

function copyStrings(name: string): string[] {
  const parsed = JSON.parse(
    readFileSync(ROOT.pathname + `docs/design/${name}`, "utf8"),
  );
  // `finance.modeNoteActive` is filled in the component with a hand-built
  // scenario object, not with copyFacts (#25), so it is resolved against
  // that receiver there rather than against the facts here.
  const handFilled: unknown = parsed?.finance?.modeNoteActive;
  return collectStrings(parsed).filter((template) => template !== handFilled);
}

test("copyFacts on the committed data resolves every copy string in both languages", () => {
  const facts = copyFacts(status, simulation);
  const factKeys = new Set(Object.keys(facts));

  // The one hand-filled template keeps an inline receiver in production.
  const abyss = readFileSync(
    ROOT.pathname + "src/components/sections/FinancialAbyss.tsx",
    "utf8",
  );
  assert.ok(
    abyss.includes("fillTemplate(copy.finance.modeNoteActive, { scenario:"),
    "modeNoteActive is filled with the displayed scenario name",
  );

  for (const name of ["copy.en.json", "copy.da.json"]) {
    const strings = copyStrings(name);

    for (const template of strings) {
      for (const key of template.matchAll(/\{\{(\w+)\}\}/g)) {
        assert.ok(
          factKeys.has(key[1]),
          `${name} requires placeholder ${key[1]}, which copyFacts does not provide`,
        );
      }

      const resolved = fillTemplate(template, facts);
      assert.ok(!resolved.includes("{{"), `unresolved in ${name}: ${template}`);
      assert.ok(
        !resolved.includes("undefined"),
        `undefined in ${name}: ${template} -> ${resolved}`,
      );
    }
  }
});

test("the current drop zone is the bottom six, ending at 20th", () => {
  const rows = dropZoneRows(status, "current");

  assert.equal(rows.length, 6);
  assert.equal(rows.at(-1)?.pos, "20");
});

/**
 * A snapshot taken before the manager's first match in charge legitimately
 * has zero matches in charge (the generator filters on the first gameweek
 * in charge). That holds for the current snapshot too — a newly appointed
 * manager whose first match has not been played yet — so both snapshots
 * are only required to have a non-negative count that its own points and
 * conceded totals can account for.
 */
function managerViolations(form: FormEntry): string[] {
  const manager = form.manager;
  const violations: string[] = [];

  if (manager.matches < 0) {
    violations.push("manager.matches is negative");
  }
  if (manager.matches > form.played) {
    violations.push("cannot have managed more matches than were played");
  }
  if (manager.points > manager.matches * 3) {
    violations.push("points cannot exceed three per match in charge");
  }
  if (manager.conceded < manager.firstThree.conceded) {
    violations.push("total conceded includes the first three");
  }
  return violations;
}

test("the manager record only ever grows with the matches played", () => {
  const previous = status.form.previous;
  const current = status.form.current;

  if (previousSnapshotApplies(status)) {
    assert.deepEqual(managerViolations(previous), [], "previous");

    // Within one tenure the record only grows. Across a change of manager
    // (a different first gameweek in charge) the counts describe different
    // tenures, so a successor's zero does not regress a predecessor's tally.
    if (current.manager.firstGameweek === previous.manager.firstGameweek) {
      assert.ok(
        current.manager.matches >= previous.manager.matches,
        "the current snapshot managed at least as many matches as the previous",
      );
    }
  }
  assert.deepEqual(managerViolations(current), [], "current");
  assert.deepEqual(status.form.current.manager, status.manager);
});

test("zero matches in charge is valid for both snapshots (AC53)", () => {
  const zeroManager = {
    firstGameweek: 16,
    matches: 0,
    points: 0,
    conceded: 0,
    firstThree: { points: 0, conceded: 0 },
  };

  assert.deepEqual(
    managerViolations({ ...status.form.previous, manager: zeroManager }),
    [],
  );
  assert.deepEqual(
    managerViolations({ ...status.form.current, manager: zeroManager }),
    [],
    "current with matches played may have zero in charge for a new manager",
  );

  // The same zero record as an explicit Status attrap: no violations, and
  // the benchmark CrisisRadar renders through managerPpgFor is null
  // (never NaN) for it.
  const attrap: Status = {
    ...status,
    manager: zeroManager,
    form: {
      ...status.form,
      current: { ...status.form.current, manager: zeroManager },
    },
  };
  assert.deepEqual(managerViolations(attrap.form.current), []);
  assert.equal(managerPpgFor(attrap.form.current.manager), null);
});

test("transformSnapshotData reads both baselines from the committed status", () => {
  const snapshots = transformSnapshotData();

  for (const mode of ["previous", "current"] as const) {
    if (mode === "previous" && !previousSnapshotApplies(status)) continue;
    const snapshot = snapshots[mode];
    const form = status.form[mode];

    assert.equal(snapshot.played, form.played);
    assert.equal(snapshot.points, form.points);
    assert.deepEqual(
      [snapshot.wins, snapshot.draws, snapshot.losses],
      [form.won, form.drawn, form.lost],
    );
  }
});

test("transformSnapshotData keeps each committed last result in its own perspective", () => {
  const snapshots = transformSnapshotData();

  const expectedLine = (entry: FormEntry): string => {
    const latest = entry.lastFive[0];
    return latest.atHome
      ? `Manchester United ${latest.score.replace("-", "–")} ${latest.opponent}`
      : `${latest.opponent} ${latest.goalsAgainst}–${latest.goalsFor} Manchester United`;
  };

  if (previousSnapshotApplies(status)) {
    assert.equal(
      snapshots.previous.lastResult,
      expectedLine(status.form.previous),
    );
  }
  assert.equal(snapshots.current.lastResult, expectedLine(status.form.current));
});

test("with no fixtures left the required pace is null, never Infinity (AC37)", () => {
  for (const target of [39, 40]) {
    const seasonOver = rescuePath({ target, points: 11, played: 38 });
    assert.equal(seasonOver.remainingMatches, 0);
    assert.equal(seasonOver.requiredPpg, null);
    assert.equal(rescuePath({ target, points: 11, played: 39 }).requiredPpg, null);
  }
  assert.equal(rescuePath({ target: 39, points: 11, played: 16 }).requiredPpg, 1.27);
  const previous = rescuePath({ target: 40, points: 11, played: 15 });
  assert.equal(previous.requiredPpg, 1.26);
  assert.ok(Number.isFinite(previous.requiredPpg ?? Number.NaN));
});

test("snapshot data derives target, points needed and pace from its own rescueTarget (#72)", () => {
  const snapshots = transformSnapshotData();

  for (const mode of ["previous", "current"] as const) {
    if (mode === "previous" && !previousSnapshotApplies(status)) continue;
    const form = status.form[mode];
    const target = simulation.snapshots[mode].rescueTarget?.points;
    const path = rescuePath({
      target,
      points: form.points,
      played: form.played,
    });
    const snapshot = snapshots[mode];

    assert.equal(snapshot.survivalTarget, path.target);
    assert.equal(snapshot.pointsNeeded, path.pointsNeeded);
    assert.equal(snapshot.requiredPpg, path.requiredPpg);
    assert.equal(snapshot.remainingFixtures, path.remainingMatches);
    assert.equal(snapshot.currentPpg, path.currentPpg);
    assert.equal(snapshot.ppgGap, path.requiredPpg !== null && path.currentPpg !== null
      ? Math.round((path.requiredPpg - path.currentPpg) * 100) / 100
      : null);
  }
});

test("the committed absurd facts are at least five distinct, number-led sentences that reassemble", () => {
  for (const mode of ["previous", "current"] as const) {
    if (mode === "previous" && !previousSnapshotApplies(status)) continue;
    const list = absurdFacts(status, simulation, mode);

    assert.ok(list.length >= 5, `${mode} needs at least five facts`);
    assert.equal(new Set(list).size, list.length, "no sentence may repeat");

    for (const fact of list) {
      assert.ok(fact.trim().length > 0, "no empty sentence");
      assert.ok(fact.length <= 90, `sentence is too long: ${fact}`);
      assert.match(
        fact,
        /^(?:\d|£)/,
        `every line must open with a derived number: ${fact}`,
      );

      const tokens = splitFactNumbers(fact);
      assert.equal(
        tokens.map((token) => token.text).join(""),
        fact,
        `tokenising changed: ${fact}`,
      );
      assert.ok(
        tokens.some((token) => token.numeric),
        `no number spotted in: ${fact}`,
      );
    }
  }
});

test("resultLine puts the home team's score first (AC49)", () => {
  const base = {
    gameweek: 15,
    score: "1-2",
    kickoff: 1_000,
  };

  assert.equal(
    resultLine({
      ...base,
      opponent: "Crystal Palace",
      atHome: false,
      goalsFor: 1,
      goalsAgainst: 2,
    }),
    "Lost to Crystal Palace 2–1 away",
  );
  assert.equal(
    resultLine({
      ...base,
      opponent: "Coventry City",
      atHome: true,
      goalsFor: 3,
      goalsAgainst: 1,
    }),
    "Beat Coventry City 3–1 at home",
  );
  assert.equal(
    resultLine({
      ...base,
      opponent: "Arsenal",
      atHome: false,
      goalsFor: 2,
      goalsAgainst: 0,
    }),
    "Beat Arsenal 0–2 away",
  );
});

test("the Next fixture row is hidden when there is no next match (AC50)", () => {
  const seasonEnd: Status = { ...status, nextMatch: null };
  const withNextMatch: Status = {
    ...status,
    nextMatch: {
      gameweek: 16,
      opponent: "Arsenal",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1_797_784_200_000,
    },
  };

  assert.equal(showNextFixture(withNextMatch, true), true);
  assert.equal(showNextFixture(seasonEnd, true), false);
  // The baseline contract is `previousNextMatch`, not the mere existence
  // of a last match: after a blank round the previous snapshot's latest
  // played match can sit two rounds behind its nominal gameweek, and
  // neither candidate may be the round after it.
  assert.equal(
    showNextFixture(seasonEnd, false),
    previousNextMatch(seasonEnd) !== null,
  );

  // QA's blank-round state as an explicit synthetic Status with its own
  // previous snapshot (AC73): gameweek 17, previousGameweek 16, previous
  // played 14 with its latest match in gameweek 14, last match in
  // gameweek 17 and the postponed gameweek 15 fixture still upcoming.
  // The previous Next is that postponed fixture, so the relation above
  // holds — and with no next match it is null and the row hides.
  const blankPrevious: FormEntry = {
    ...status.form.previous,
    played: 14,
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
  };
  const blankRound: Status = {
    ...status,
    gameweek: 17,
    previousGameweek: 16,
    lastMatch: {
      gameweek: 17,
      opponent: "Crystal Palace",
      atHome: false,
      score: "1-2",
      goalsFor: 1,
      goalsAgainst: 2,
      kickoff: 1_797_188_400_000,
    },
    nextMatch: {
      gameweek: 15,
      opponent: "Fulham",
      atHome: true,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1_797_000_000_000,
    },
    form: { ...status.form, previous: blankPrevious },
  };

  assert.equal(blankRound.form.previous.played, 14);
  assert.equal(blankRound.form.previous.lastFive[0]?.gameweek, 14);
  assert.equal(blankRound.lastMatch?.gameweek, 17);
  assert.equal(blankRound.nextMatch?.gameweek, 15);
  assert.equal(previousNextMatch(blankRound)?.gameweek, 15);
  assert.equal(
    showNextFixture(blankRound, false),
    previousNextMatch(blankRound) !== null,
  );
  assert.equal(showNextFixture(blankRound, false), true);

  const blankSeasonEnd: Status = { ...blankRound, nextMatch: null };
  assert.equal(previousNextMatch(blankSeasonEnd), null);
  assert.equal(showNextFixture(blankSeasonEnd, false), false);

  const crisisRadar = readFileSync(
    new URL("../components/sections/CrisisRadar.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(
    crisisRadar.includes("showNextFixture(status, isPresentDay)"),
    "Fixture Polarity must gate the Next row on showNextFixture",
  );
});

test("the invariants hold on committed, season-end and first-match states (AC80)", () => {
  // Season end as an explicit fixture: 38 played, nothing left to play.
  const seasonEndManager = {
    firstGameweek: 11,
    matches: 28,
    points: 30,
    conceded: 50,
    firstThree: { points: 0, conceded: 10 },
  };
  const seasonEnd: Status = {
    ...status,
    gameweek: 38,
    previousGameweek: 37,
    played: 38,
    won: 8,
    drawn: 10,
    lost: 20,
    points: 34,
    position: 19,
    pointsFromSafety: 0,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 0 },
    manager: seasonEndManager,
    lastMatch: {
      gameweek: 38,
      opponent: "Tottenham Hotspur",
      atHome: true,
      score: "2-0",
      goalsFor: 2,
      goalsAgainst: 0,
      kickoff: 1_800_000_000_000,
    },
    nextMatch: null,
    table: {
      previous: status.table.previous.map((row) =>
        row.club === "Manchester United"
          ? { ...row, played: 37, won: 8, drawn: 10, lost: 19, points: 34 }
          : row,
      ),
      current: status.table.current.map((row) =>
        row.club === "Manchester United"
          ? { ...row, played: 38, won: 8, drawn: 10, lost: 20, points: 34 }
          : row,
      ),
    },
    form: {
      previous: {
        ...status.form.previous,
        position: 19,
        played: 37,
        points: 34,
        won: 8,
        drawn: 10,
        lost: 19,
        winlessRun: 1,
        manager: {
          firstGameweek: 11,
          matches: 27,
          points: 28,
          conceded: 48,
          firstThree: { points: 0, conceded: 10 },
        },
        lastFive: [
          {
            gameweek: 37,
            opponent: "Arsenal",
            atHome: false,
            score: "1-1",
            goalsFor: 1,
            goalsAgainst: 1,
            outcome: "D",
          },
        ],
      },
      current: {
        ...status.form.current,
        position: 19,
        played: 38,
        points: 34,
        won: 8,
        drawn: 10,
        lost: 20,
        winlessRun: 0,
        lastWin: {
          gameweek: 38,
          opponent: "Tottenham Hotspur",
          atHome: true,
          score: "2-0",
          kickoff: 1_800_000_000_000,
        },
        manager: seasonEndManager,
        lastFive: [
          {
            gameweek: 38,
            opponent: "Tottenham Hotspur",
            atHome: true,
            score: "2-0",
            goalsFor: 2,
            goalsAgainst: 0,
            outcome: "W",
          },
        ],
      },
    },
  };

  // The season's first match as an explicit fixture: no previous snapshot.
  const firstMatchManager = {
    firstGameweek: 1,
    matches: 1,
    points: 1,
    conceded: 1,
    firstThree: { points: 1, conceded: 1 },
  };
  const firstMatch: Status = {
    ...status,
    gameweek: 1,
    previousGameweek: 0,
    played: 1,
    won: 0,
    drawn: 1,
    lost: 0,
    points: 1,
    goalsFor: 1,
    goalsAgainst: 1,
    goalDifference: 0,
    position: 19,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 3, gap: 2 },
    manager: firstMatchManager,
    lastMatch: {
      gameweek: 1,
      opponent: "Leeds United",
      atHome: true,
      score: "1-1",
      goalsFor: 1,
      goalsAgainst: 1,
      kickoff: 1_750_000_000_000,
    },
    nextMatch: {
      gameweek: 2,
      opponent: "Arsenal",
      atHome: false,
      score: null,
      goalsFor: null,
      goalsAgainst: null,
      kickoff: 1_750_100_000_000,
    },
    table: {
      previous: status.table.previous,
      current: status.table.current.map((row) =>
        row.club === "Manchester United"
          ? {
              ...row,
              played: 1,
              won: 0,
              drawn: 1,
              lost: 0,
              points: 1,
              goalsFor: 1,
              goalsAgainst: 1,
              goalDifference: 0,
            }
          : row,
      ),
    },
    form: {
      previous: {
        position: 0,
        played: 0,
        points: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        lastFive: [],
        lastWin: null,
        winlessRun: 0,
        concededLastThree: 0,
        concededSeasonFirstThree: 0,
        manager: {
          firstGameweek: 1,
          matches: 0,
          points: 0,
          conceded: 0,
          firstThree: { points: 0, conceded: 0 },
        },
      },
      current: {
        ...status.form.current,
        position: 19,
        played: 1,
        points: 1,
        won: 0,
        drawn: 1,
        lost: 0,
        goalsFor: 1,
        goalsAgainst: 1,
        lastWin: null,
        winlessRun: 1,
        concededLastThree: 1,
        concededSeasonFirstThree: 1,
        manager: firstMatchManager,
        lastFive: [
          {
            gameweek: 1,
            opponent: "Leeds United",
            atHome: true,
            score: "1-1",
            goalsFor: 1,
            goalsAgainst: 1,
            outcome: "D",
          },
        ],
      },
    },
  };

  assert.equal(seasonEnd.played, 38);
  assert.equal(seasonEnd.form.current.played, 38);
  assert.equal(seasonEnd.nextMatch, null);
  assert.equal(firstMatch.form.previous.played, 0);
  assert.equal(previousSnapshotApplies(firstMatch), false);

  // The candidate-parameterised invariants of this suite, run against all
  // three states: each snapshot's record, the latest match, the next
  // fixture, positions and the clamped safety gap, the manager record,
  // the table row and drop zone, copy resolution and the absurd facts.
  for (const { label, candidate } of [
    { label: "committed data", candidate: status },
    { label: "season end", candidate: seasonEnd },
    { label: "first match", candidate: firstMatch },
  ]) {
    for (const [snapLabel, form] of [
      ["previous", candidate.form.previous],
      ["current", candidate.form.current],
    ] as const) {
      if (snapLabel === "previous" && !previousSnapshotApplies(candidate)) {
        continue;
      }
      assert.equal(
        form.won + form.drawn + form.lost,
        form.played,
        `${label} ${snapLabel}: record adds up`,
      );
      assert.equal(
        form.points,
        3 * form.won + form.drawn,
        `${label} ${snapLabel}: points from its own record`,
      );
      assert.ok(
        form.lastFive.length <= 5,
        `${label} ${snapLabel}: at most five recent matches`,
      );
      for (const match of form.lastFive) {
        assert.equal(
          match.outcome,
          expectedOutcome(match.goalsFor, match.goalsAgainst),
          `${label} ${snapLabel}: outcome of matchday ${match.gameweek}`,
        );
      }
    }

    const latest = candidate.form.current.lastFive[0];
    assert.ok(latest, `${label}: latest match exists`);
    assert.ok(candidate.lastMatch, `${label}: last match exists`);
    assert.equal(latest.gameweek, candidate.lastMatch.gameweek, label);
    assert.equal(latest.opponent, candidate.lastMatch.opponent, label);
    assert.equal(latest.score, candidate.lastMatch.score, label);
    assert.equal(candidate.lastMatch.gameweek, candidate.gameweek, label);

    assert.deepEqual(nextMatchViolations(candidate), [], label);

    const positions = [
      candidate.position,
      candidate.form.current.position,
      candidate.safety.position,
    ];
    if (previousSnapshotApplies(candidate)) {
      positions.push(candidate.form.previous.position);
    }
    for (const position of positions) {
      assert.ok(
        position >= 1 && position <= 20,
        `${label}: position ${position} is a real place`,
      );
    }
    assert.equal(candidate.form.current.position, candidate.position, label);
    assert.equal(candidate.pointsFromSafety, candidate.safety.gap, label);
    assertSafetyGap(
      candidate.safety.gap,
      candidate.safety.points,
      candidate.form.current.points,
    );

    if (previousSnapshotApplies(candidate)) {
      assert.deepEqual(
        managerViolations(candidate.form.previous),
        [],
        `${label} previous manager`,
      );
      if (
        candidate.form.current.manager.firstGameweek ===
        candidate.form.previous.manager.firstGameweek
      ) {
        assert.ok(
          candidate.form.current.manager.matches >=
            candidate.form.previous.manager.matches,
          `${label}: manager record only grows`,
        );
      }
    }
    assert.deepEqual(
      managerViolations(candidate.form.current),
      [],
      `${label} current manager`,
    );
    assert.deepEqual(candidate.manager, candidate.form.current.manager, label);

    const rows = dropZoneRows(candidate, "current");
    assert.equal(rows.length, 6, label);
    assert.equal(rows.at(-1)?.pos, "20", label);
    const united = candidate.table.current.find(
      (row) => row.club === "Manchester United",
    );
    assert.ok(united, `${label}: United is in the current table`);
    assert.deepEqual(
      {
        played: united.played,
        won: united.won,
        drawn: united.drawn,
        lost: united.lost,
        points: united.points,
      },
      {
        played: candidate.form.current.played,
        won: candidate.form.current.won,
        drawn: candidate.form.current.drawn,
        lost: candidate.form.current.lost,
        points: candidate.form.current.points,
      },
      `${label}: United's table row is the current snapshot`,
    );

    const facts = copyFacts(candidate, simulation);
    for (const name of ["copy.en.json", "copy.da.json"]) {
      for (const template of copyStrings(name)) {
        const resolved = fillTemplate(template, facts);
        assert.ok(!resolved.includes("{{"), `${label} ${name}: ${template}`);
        assert.ok(
          !resolved.includes("undefined"),
          `${label} ${name}: ${template} -> ${resolved}`,
        );
        assert.ok(!resolved.includes("NaN"), `${label} ${name}: ${resolved}`);
      }
    }

    for (const mode of ["previous", "current"] as const) {
      if (mode === "previous" && !previousSnapshotApplies(candidate)) {
        continue;
      }
      const list = absurdFacts(candidate, simulation, mode);
      assert.ok(list.length >= 5, `${label} ${mode}: at least five facts`);
      assert.equal(new Set(list).size, list.length, `${label} ${mode}: distinct`);
      for (const fact of list) {
        assert.ok(fact.trim().length > 0, `${label} ${mode}: no empty sentence`);
        assert.ok(fact.length <= 90, `${label} ${mode}: too long: ${fact}`);
        assert.match(fact, /^(?:\d|£)/, `${label} ${mode}: number-led: ${fact}`);
        const tokens = splitFactNumbers(fact);
        assert.equal(
          tokens.map((token) => token.text).join(""),
          fact,
          `${label} ${mode}: tokenising changed: ${fact}`,
        );
        assert.ok(
          tokens.some((token) => token.numeric),
          `${label} ${mode}: no number spotted in: ${fact}`,
        );
      }
    }
  }

  // The Next row on the synthetic states, against explicit expectations.
  assert.equal(showNextFixture(seasonEnd, true), false);
  assert.equal(previousNextMatch(seasonEnd)?.gameweek, 38);
  assert.equal(showNextFixture(seasonEnd, false), true);
  assert.equal(showNextFixture(firstMatch, true), true);
  assert.equal(previousNextMatch(firstMatch), null);
  assert.equal(showNextFixture(firstMatch, false), false);
});

test("the financial losses are built per viewed snapshot (AC45)", () => {
  const financialAbyss = readFileSync(
    new URL("../components/sections/FinancialAbyss.tsx", import.meta.url),
    "utf8",
  );
  const lossWaterfall = readFileSync(
    new URL("../components/abyss/LossWaterfall.tsx", import.meta.url),
    "utf8",
  );

  assert.ok(
    financialAbyss.includes("principalLossesFor(viewedFacts)"),
    "Financial Abyss must build the losses from the viewed snapshot facts",
  );
  assert.ok(
    !lossWaterfall.includes("PRINCIPAL_LOSSES"),
    "LossWaterfall must not keep a module-level current-facts list",
  );
});

test("United's table row is the current snapshot", () => {
  const united = status.table.current.find(
    (row) => row.club === "Manchester United",
  );
  assert.ok(united, "Manchester United is in the current table");

  assert.deepEqual(
    {
      played: united.played,
      won: united.won,
      drawn: united.drawn,
      lost: united.lost,
      points: united.points,
    },
    {
      played: status.form.current.played,
      won: status.form.current.won,
      drawn: status.form.current.drawn,
      lost: status.form.current.lost,
      points: status.form.current.points,
    },
  );
});

test("the season's first match skips previous-snapshot assertions (AC67)", () => {
  // Attrap: the first match of the season has no previous snapshot. The
  // previous entry is deliberately impossible as a real snapshot
  // (position 0, no matches) — the invariants must stay green by
  // skipping it, while copy derivation on the attrap still resolves.
  const zeroPrevious: FormEntry = {
    position: 0,
    played: 0,
    points: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    lastFive: [],
    lastWin: null,
    winlessRun: 0,
    concededLastThree: 0,
    concededSeasonFirstThree: 0,
    manager: {
      firstGameweek: 11,
      matches: 0,
      points: 0,
      conceded: 0,
      firstThree: { points: 0, conceded: 0 },
    },
  };
  const attrap: Status = {
    ...status,
    form: { previous: zeroPrevious, current: status.form.current },
  };

  assert.equal(attrap.form.previous.played, 0);
  assert.equal(previousSnapshotApplies(attrap), false);
  // The relation, not today's data (AC74): the previous snapshot applies
  // exactly when it has matches played, on the attrap and on the
  // committed status alike — at MD1 the committed status also reads
  // false here and the previous assertions below are skipped.
  assert.equal(
    previousSnapshotApplies(attrap),
    attrap.form.previous.played > 0,
  );
  assert.equal(
    previousSnapshotApplies(status),
    status.form.previous.played > 0,
  );
  const checkedPreviousPositions: number[] = [];
  if (previousSnapshotApplies(attrap)) {
    checkedPreviousPositions.push(attrap.form.previous.position);
  }
  assert.deepEqual(
    checkedPreviousPositions,
    [],
    "the impossible previous position of the MD1 attrap is never asserted",
  );
  assert.deepEqual(managerViolations(zeroPrevious), []);
  assert.equal(previousNextMatch(attrap), null);
  assert.equal(showNextFixture(attrap, false), false);

  const attrapFacts = copyFacts(attrap, simulation);
  for (const name of ["copy.en.json", "copy.da.json"]) {
    for (const template of copyStrings(name)) {
      const resolved = fillTemplate(template, attrapFacts);
      assert.ok(!resolved.includes("{{"), `unresolved in ${name}: ${template}`);
      assert.ok(
        !resolved.includes("undefined"),
        `undefined in ${name}: ${template} -> ${resolved}`,
      );
      assert.ok(!resolved.includes("NaN"), `NaN in ${name}: ${resolved}`);
    }
  }
});

test("matchday labels and the survival block come from the gameweek helpers (AC64/AC65)", () => {
  const og = readFileSync(new URL("../app/opengraph-image.tsx", import.meta.url), "utf8");
  assert.ok(
    og.includes("Matchday {status.gameweek}"),
    "OG image must name the gameweek, not the played count",
  );
  assert.ok(!og.includes("form.current.played"), "OG image must not use played as matchday");

  const archiveCard = readFileSync(
    new URL("../components/sections/CursedArchive.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(
    archiveCard.includes("snapshotGameweek(status, isPresentDay)"),
    "archive card must name the snapshot gameweek",
  );
  assert.ok(
    !archiveCard.includes("Matchday {data.played}"),
    "archive card must not use played as matchday",
  );

  const mountain = readFileSync(
    new URL("../components/radar/SurvivalMountain.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(
    mountain.includes("survivalBlock({"),
    "SurvivalMountain must render the survival block through survivalBlock",
  );
  assert.ok(
    !mountain.includes(">Points still required<"),
    "the still-required label must not be hardcoded in the component",
  );
});

test("the OG image computes its debt headline instead of hardcoding a £ figure (issue #24)", () => {
  const source = readFileSync(
    new URL("../app/opengraph-image.tsx", import.meta.url),
    "utf8",
  );

  // Formatter calls are the one place a £B figure may be produced; strip
  // them (including multiline argument lists) before scanning what remains.
  const withoutFormatterCalls = source
    .replace(/formatGrossDebtBurden\([^)]*\)/g, "formatGrossDebtBurden()")
    .replace(/formatMillionsAsBillions\([^)]*\)/g, "formatMillionsAsBillions()");

  const poundFigure = /£\s*[0-9]/;
  const suffixedFigure = /[0-9]+(?:\.[0-9]+)?\s*(?:B|M|bn|m)\b/;

  const hits: string[] = [];
  withoutFormatterCalls.split("\n").forEach((line, index) => {
    if (poundFigure.test(line)) {
      hits.push(`opengraph-image.tsx:${index + 1}: pound figure: ${line.trim()}`);
    }
    if (suffixedFigure.test(line)) {
      hits.push(
        `opengraph-image.tsx:${index + 1}: suffixed figure: ${line.trim()}`,
      );
    }
  });

  assert.deepEqual(
    hits,
    [],
    `hardcoded £ figure(s) in the OG image:\n${hits.join("\n")}`,
  );

  assert.ok(
    source.includes("formatGrossDebtBurden("),
    "OG image must render the gross debt burden through formatGrossDebtBurden",
  );
});

test("the committed round decomposition sums to the delta and counts the current bottom clubs (AC1)", () => {
  // A relationship invariant on the committed data, not a pin: whatever
  // round the feed has reached, a written round block must agree with the
  // two snapshots, with the headline delta and with the current table.
  if (!simulation.round) {
    assert.ok(
      simulation.snapshots.previous.throughGameweek < 1,
      "a missing round block is only the season-opening case",
    );
    return;
  }

  const round = simulation.round;
  assert.equal(round.previousGameweek, simulation.snapshots.previous.throughGameweek);
  assert.equal(round.currentGameweek, simulation.snapshots.current.throughGameweek);
  assert.equal(round.currentGameweek, status.gameweek);
  assert.equal(round.previousGameweek, status.previousGameweek);
  assert.equal(round.previousProbability, simulation.snapshots.previous.relegationProbability);
  assert.equal(round.currentProbability, simulation.snapshots.current.relegationProbability);
  assert.ok(roundSumsToDelta(round), "own + bottom + rest must equal the delta");
  assert.equal(
    Math.round((round.currentProbability - round.previousProbability) * 10),
    Math.round(simulation.delta * 10),
    "the round's own probabilities must reproduce the headline delta",
  );

  const expectedBottomClubs = status.table.current
    .filter((row) => row.position >= 15 && row.position <= 20 && row.club !== "Manchester United")
    .map((row) => ({ club: row.club, position: row.position, points: row.points }));
  assert.deepEqual(round.bottomClubs, expectedBottomClubs);
});
