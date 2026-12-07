import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  CORE_SQUAD_ENTITIES,
  SQUAD_ENTITY_KEYS,
  SQUAD_UNAVAILABLE_MESSAGE,
  flopIndexView,
  flopRanking,
  flopScore,
  formatCards,
  formatContributions,
  formatDiscipline,
  formatMinutes,
  hasCoreEntities,
  loadSquad,
  squad,
  type SquadData,
  type SquadEntities,
  type SquadPlayer,
} from "./squad.ts";

const ALL_ENTITIES_OK = Object.fromEntries(
  SQUAD_ENTITY_KEYS.map((key) => [key, "ok"]),
) as SquadEntities;

const NUMERIC_FIELDS = [
  "appearances",
  "minutes",
  "goals",
  "assists",
  "yellowCards",
  "redCards",
  "errorsLeadingToGoal",
  "bigChancesMissed",
  "duelsWon",
] as const;

/** An otherwise healthy set of entity statuses with explicit holes. */
function entities(overrides: Partial<SquadEntities> = {}): SquadEntities {
  return { ...ALL_ENTITIES_OK, ...overrides };
}

function player(overrides: Partial<SquadPlayer> = {}): SquadPlayer {
  return {
    id: 1,
    name: "Test Player",
    shirt: 1,
    position: "Midfielder",
    nation: "England",
    ageYears: 25,
    appearances: 10,
    minutes: 900,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    errorsLeadingToGoal: 0,
    bigChancesMissed: 0,
    duelsWon: 0,
    ...overrides,
  };
}

function squadData(
  players: readonly SquadPlayer[],
  entityStatus: SquadEntities,
): SquadData {
  return {
    updatedAt: new Date().toISOString(),
    compSeason: 841,
    teamId: 12,
    players: [...players],
    entities: entityStatus,
  };
}

test("squad.json records every fetched entity and keeps the core ones healthy", () => {
  assert.ok(squad.players.length >= 15);
  assert.equal(squad.compSeason, 841);
  assert.equal(squad.teamId, 12);
  assert.equal(new Date(squad.updatedAt).toISOString(), squad.updatedAt);

  assert.deepEqual(
    Object.keys(squad.entities ?? {}).sort(),
    [...SQUAD_ENTITY_KEYS].sort(),
    "every fetched entity needs an ok/missing marker",
  );
  for (const key of SQUAD_ENTITY_KEYS) {
    assert.ok(
      squad.entities?.[key] === "ok" || squad.entities?.[key] === "missing",
      `${key} must be ok or missing`,
    );
  }
  for (const key of CORE_SQUAD_ENTITIES) {
    assert.equal(
      squad.entities?.[key],
      "ok",
      `${key} is a core entity and must be ok in the committed file`,
    );
  }

  for (const player of squad.players) {
    assert.ok(player.appearances > 0, `${player.name} has no appearances`);

    for (const field of NUMERIC_FIELDS) {
      assert.equal(
        typeof player[field],
        "number",
        `${player.name}.${field} must be a number`,
      );
    }
  }

  for (let index = 1; index < squad.players.length; index += 1) {
    const previous = squad.players[index - 1];
    const current = squad.players[index];

    assert.ok(
      previous.appearances > current.appearances ||
        (previous.appearances === current.appearances &&
          previous.name.localeCompare(current.name, "en") <= 0),
      `${previous.name} must sort before ${current.name}`,
    );
  }
});

function assertRanked(
  ranking: readonly SquadPlayer[],
  entityStatus: SquadEntities,
): void {
  for (let index = 1; index < ranking.length; index += 1) {
    const previous = ranking[index - 1];
    const current = ranking[index];
    const previousScore = flopScore(previous, entityStatus);
    const currentScore = flopScore(current, entityStatus);

    assert.ok(
      previousScore >= currentScore,
      "scores must not increase down the list",
    );

    if (previousScore !== currentScore) continue;

    assert.ok(
      previous.minutes >= current.minutes,
      "equal scores must sort minutes descending",
    );
    if (previous.minutes !== current.minutes) continue;

    assert.ok(
      previous.name.localeCompare(current.name, "en") <= 0,
      "full ties must sort name ascending",
    );
  }
}

test("flopRanking ranks a red card above an error above a missed chance", () => {
  const red = player({ id: 1, redCards: 1 });
  const error = player({ id: 2, errorsLeadingToGoal: 1 });
  const chance = player({ id: 3, bigChancesMissed: 1 });

  assert.deepEqual(
    flopRanking([chance, error, red], entities()).map((entry) => entry.id),
    [1, 2, 3],
  );
});

test("flopRanking requires a positive net deficit", () => {
  const clean = player({ id: 1 });
  const producer = player({
    id: 2,
    goals: 3,
    assists: 1,
    redCards: 1,
    bigChancesMissed: 2,
  });
  const flagged = player({ id: 3, bigChancesMissed: 1 });

  assert.deepEqual(
    flopRanking([clean, producer, flagged], entities()).map((entry) => entry.id),
    [3],
  );
});

test("flopRanking sorts by score, then minutes, then name", () => {
  const earlyTie = player({
    id: 1,
    name: "Alpha",
    redCards: 1,
    minutes: 900,
  });
  const lateTie = player({
    id: 2,
    name: "Beta",
    redCards: 1,
    minutes: 900,
  });
  const shortTie = player({
    id: 3,
    name: "Gamma",
    redCards: 1,
    minutes: 300,
  });

  const ranking = flopRanking([shortTie, lateTie, earlyTie], entities());

  assert.deepEqual(
    ranking.map((entry) => entry.id),
    [1, 2, 3],
  );
  assertRanked(ranking, entities());
});

test("the committed squad yields a non-empty list of net producers", () => {
  const ranking = flopRanking(squad.players, squad.entities);

  assert.ok(ranking.length > 0, "the committed squad must produce flops");
  assert.ok(
    ranking.slice(0, 6).length <= 6,
    "the card list is capped at six rows",
  );

  for (const entry of ranking) {
    assert.ok(
      flopScore(entry, squad.entities) > 0,
      `${entry.id} must have a positive net deficit`,
    );
    assert.ok(
      entry.goals + entry.assists < 3,
      `${entry.id} contributes too much to be called a flop`,
    );
  }

  assertRanked(ranking, squad.entities ?? ALL_ENTITIES_OK);
});

test("a missing core entity hides the ranking behind the unavailable message", () => {
  const data = squadData([player({ id: 1, redCards: 2 })], entities());

  assert.deepEqual(flopIndexView({ ...data, entities: entities({ goals: "missing" }) }), {
    status: "unavailable",
    message: "Player figures are unavailable until the next refresh.",
  });
  assert.deepEqual(
    flopRanking(data.players, entities({ goals: "missing" })),
    [],
  );

  for (const key of CORE_SQUAD_ENTITIES) {
    assert.equal(hasCoreEntities(entities({ [key]: "missing" })), false);
    assert.deepEqual(
      flopRanking(data.players, entities({ [key]: "missing" })),
      [],
      `a missing ${key} must disable the ranking`,
    );
  }

  assert.equal(
    SQUAD_UNAVAILABLE_MESSAGE,
    "Player figures are unavailable until the next refresh.",
  );

  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /view\.status === "unavailable"/);
  assert.match(source, /view\.message/);
  assert.match(source, /bento-card/);
  assert.match(source, /type-mono/);
  assert.match(source, /text-ink-secondary/);
});

test("a missing secondary entity dashes its column and leaves the ranking running", () => {
  const missingChances = entities({ big_chances_missed: "missing" });
  const chanceMerchant = player({ id: 1, bigChancesMissed: 4 });
  const sentOff = player({ id: 2, redCards: 1 });

  const ranking = flopRanking([chanceMerchant, sentOff], missingChances);

  assert.deepEqual(
    ranking.map((entry) => entry.id),
    [2],
    "the ranking continues without the missing big-chance term",
  );
  assert.equal(
    flopScore(chanceMerchant, missingChances),
    0,
    "four missed chances cannot count when the entity is missing",
  );
  assert.equal(flopScore(chanceMerchant, entities()), 8);

  assert.equal(
    formatDiscipline(chanceMerchant, missingChances),
    "No dismissals or missed big chances",
    "the available red-card and error zeroes still deserve a sentence",
  );
  assert.equal(formatCards(chanceMerchant, missingChances), "0 Y · 0 R");
  assert.equal(formatMinutes(chanceMerchant.minutes), "900'");

  assert.equal(
    formatCards(
      player({ yellowCards: 2, redCards: 1 }),
      entities({ yellow_card: "missing" }),
    ),
    "– Y · 1 R",
  );
  assert.equal(
    formatCards(
      player({ yellowCards: 2, redCards: 1 }),
      entities({ red_card: "missing" }),
    ),
    "2 Y · – R",
  );
});

test("discipline keeps every part whose entity answered", () => {
  const full = player({
    redCards: 1,
    errorsLeadingToGoal: 2,
    bigChancesMissed: 3,
  });
  const withoutErrors = entities({ errors_leading_to_goal: "missing" });

  assert.equal(
    formatDiscipline(full, entities()),
    "1 red card · 2 errors leading to a goal · 3 big chances missed",
  );
  assert.equal(
    formatDiscipline(full, withoutErrors),
    "1 red card · 3 big chances missed",
    "the missing errors term is dropped, not turned into a dash",
  );
  assert.equal(
    formatDiscipline(
      player({ errorsLeadingToGoal: 2 }),
      entities(),
    ),
    "2 errors leading to a goal",
  );

  const blank = player();
  assert.equal(
    formatDiscipline(blank, entities()),
    "No dismissals or missed big chances",
  );
  assert.equal(
    formatDiscipline(
      blank,
      entities({
        red_card: "missing",
        errors_leading_to_goal: "missing",
        big_chances_missed: "missing",
      }),
    ),
    "–",
    "only a trio with no answering entity blanks the cell",
  );
});

test("the committed squad's discipline column keeps the figures the feed has", () => {
  assert.equal(squad.entities?.red_card, "ok");
  assert.equal(squad.entities?.big_chances_missed, "ok");

  const sentOff = squad.players.find(
    (entry) => entry.redCards > 0 && entry.bigChancesMissed === 0,
  );
  assert.ok(sentOff, "the committed squad must include a player with a red card");
  assert.equal(
    formatDiscipline(sentOff, squad.entities),
    `${sentOff.redCards} red card${sentOff.redCards === 1 ? "" : "s"}`,
    `${sentOff.name}'s red card must not be replaced by a dash`,
  );

  const chanceMisser = squad.players.find(
    (entry) => entry.bigChancesMissed > 0 && entry.redCards === 0,
  );
  assert.ok(
    chanceMisser,
    "the committed squad must include a player with a missed big chance",
  );
  assert.equal(
    formatDiscipline(chanceMisser, squad.entities),
    `${chanceMisser.bigChancesMissed} big chance${
      chanceMisser.bigChancesMissed === 1 ? "" : "s"
    } missed`,
    `${chanceMisser.name}'s missed chances must not be replaced by a dash`,
  );

  const spotless = squad.players.find(
    (entry) => entry.redCards === 0 && entry.bigChancesMissed === 0,
  );
  assert.ok(spotless, "the committed squad must include a clean disciplinary row");
  assert.equal(
    formatDiscipline(spotless, squad.entities),
    "No dismissals or missed big chances",
  );
});

test("a corrupted squad file is tolerated and ranks nothing", () => {
  const directory = mkdtempSync(join(tmpdir(), "theatre-of-screams-squad-"));
  const file = join(directory, "squad.json");
  writeFileSync(file, '{"players": [');

  try {
    const loaded = loadSquad(readFileSync(file, "utf8"));

    assert.deepEqual(loaded.players, []);
    assert.equal(hasCoreEntities(loaded.entities), false);
    assert.deepEqual(flopRanking(loaded.players, loaded.entities), []);
    assert.deepEqual(flopIndexView(loaded), {
      status: "unavailable",
      message: SQUAD_UNAVAILABLE_MESSAGE,
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("formatMinutes adds a thousands separator and a minute mark", () => {
  assert.equal(formatMinutes(1089), "1,089'");
  assert.equal(formatMinutes(0), "0'");
  assert.equal(formatMinutes(999), "999'");
});

test("formatContributions spells out goals and assists", () => {
  assert.equal(formatContributions({ goals: 0, assists: 1 }), "0 G · 1 A");
  assert.equal(formatContributions({ goals: 3, assists: 2 }), "3 G · 2 A");
});

test("the component no longer carries hand-written flop copy", () => {
  const source = readFileSync(
    new URL("../components/archive/SquadFlopIndex.tsx", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /Dismissed eight minutes/);
  assert.doesNotMatch(source, /disaster/i);
  assert.doesNotMatch(source, /FLOPS/);
});

test("the refresh workflow gates the data before it is committed", () => {
  const workflow = readFileSync(
    new URL("../../.github/workflows/refresh-data.yml", import.meta.url),
    "utf8",
  );
  const simulate = workflow.indexOf("npm run simulate");
  const check = workflow.indexOf("npm run check");
  const commit = workflow.indexOf("git commit");

  assert.ok(simulate >= 0, "the workflow must rebuild from the feed");
  assert.ok(
    check > simulate,
    "npm run check must run after the simulation produced the files",
  );
  assert.ok(commit > check, "the gate must finish before anything is committed");
  assert.match(
    workflow,
    /git diff --quiet -- src\/data/,
    "the existing diff guard must stay in place",
  );
});

test("the squad temp file cannot be committed from src/data", () => {
  const script = readFileSync(
    new URL("../../scripts/simulate-season.mjs", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(
    script,
    /\$\{path\}\.tmp/,
    "the temp file must not sit next to the data file inside src/data",
  );
  assert.match(script, /\.cache/, "the temp file belongs in the ignored cache");
  assert.match(script, /renameSync/);

  const gitignore = readFileSync(
    new URL("../../.gitignore", import.meta.url),
    "utf8",
  );
  assert.match(gitignore, /^\.cache$/m, "the temp directory must stay ignored");
});

test("the squad test is part of npm run check", () => {
  const packageJson = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  ) as { scripts: Record<string, string> };

  assert.equal(
    packageJson.scripts["test:squad"],
    "node --test --experimental-strip-types src/lib/squad.test.ts",
  );
  assert.match(packageJson.scripts.check, /npm run test:squad/);
});
