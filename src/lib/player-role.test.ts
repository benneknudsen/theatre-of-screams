import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyPlayerRole,
  isOffensivePlayer,
  isOffensiveRole,
  roleLabelForPlayer,
} from "./player-role.ts";

/**
 * One test per role type, on the fixture feed's own labels. Attacking roles
 * are forwards, wingers and attacking midfielders; every other known label
 * and every unknown label is not attacking.
 */

test("centre forwards and strikers are attacking roles", () => {
  for (const [label, category] of [
    ["Centre Forward", "forward"],
    ["Forward", "forward"],
    ["Centre Striker", "striker"],
    ["Striker", "striker"],
    ["Left/Centre Second Striker", "striker"],
    ["Second Striker", "striker"],
    ["Left/Centre/Right Striker", "striker"],
  ] as const) {
    assert.equal(classifyPlayerRole(label), category, label);
    assert.equal(isOffensiveRole(label), true, label);
  }
});

test("wingers are attacking roles, wing backs are not", () => {
  for (const label of ["Right Winger", "Left Winger", "Left/Right Winger", "Winger"]) {
    assert.equal(classifyPlayerRole(label), "winger", label);
    assert.equal(isOffensiveRole(label), true, label);
  }
  assert.equal(classifyPlayerRole("Centre/Right Wing Back"), "non-offensive");
  assert.equal(isOffensiveRole("Centre/Right Wing Back"), false);
});

test("attacking midfielders are attacking roles in every listed shape", () => {
  for (const label of [
    "Attacking Midfielder",
    "Centre Attacking Midfielder",
    "Right Attacking Midfielder",
    "Left/Centre/Right Attacking Midfielder",
  ]) {
    assert.equal(classifyPlayerRole(label), "attacking-midfielder", label);
    assert.equal(isOffensiveRole(label), true, label);
  }
});

test("central defenders are not attacking roles", () => {
  for (const label of [
    "Centre Central Defender",
    "Central Defender",
    "Left/Centre Central Defender",
    "Defender",
  ]) {
    assert.equal(classifyPlayerRole(label), "non-offensive", label);
    assert.equal(isOffensiveRole(label), false, label);
  }
});

test("full backs are not attacking roles", () => {
  for (const label of ["Left Full Back", "Right Full Back", "Left/Centre Full Back"]) {
    assert.equal(classifyPlayerRole(label), "non-offensive", label);
    assert.equal(isOffensiveRole(label), false, label);
  }
});

test("defensive and central midfielders are not attacking roles", () => {
  for (const label of [
    "Defensive Midfielder",
    "Centre Defensive Midfielder",
    "Central Midfielder",
    "Centre Central Midfielder",
    "Left Central Midfielder",
    "Midfielder",
  ]) {
    assert.equal(classifyPlayerRole(label), "non-offensive", label);
    assert.equal(isOffensiveRole(label), false, label);
  }
});

test("goalkeepers are not attacking roles", () => {
  assert.equal(classifyPlayerRole("Goalkeeper"), "non-offensive");
  assert.equal(isOffensiveRole("Goalkeeper"), false);
});

test("an unknown position is never attacking", () => {
  for (const label of ["", "   ", "Utility Player", "Unknown"]) {
    assert.equal(classifyPlayerRole(label), "unknown", JSON.stringify(label));
    assert.equal(isOffensiveRole(label), false, JSON.stringify(label));
  }
  assert.equal(classifyPlayerRole(null), "unknown");
  assert.equal(classifyPlayerRole(undefined), "unknown");
  assert.equal(isOffensiveRole(null), false);
  assert.equal(isOffensiveRole(undefined), false);
  assert.equal(isOffensivePlayer({}), false);
});

test("the lineup label decides a record: positionInfo first, then a descriptive matchPosition, then the squad position", () => {
  // The match lineup's positionInfo outranks the joined squad row's label.
  assert.equal(
    roleLabelForPlayer({
      position: "Centre Central Defender",
      positionInfo: "Right Winger",
    }),
    "Right Winger",
  );
  assert.equal(
    isOffensivePlayer({
      position: "Right Winger",
      positionInfo: "Left Full Back",
    }),
    false,
  );

  // A descriptive label carried as matchPosition decides the same way.
  assert.equal(
    isOffensivePlayer({ position: "Central Midfielder", matchPosition: "Centre Forward" }),
    true,
  );
  assert.equal(
    isOffensivePlayer({
      position: "Left/Centre/Right Attacking Midfielder",
      matchPosition: "Left/Centre/Right Attacking Midfielder",
    }),
    true,
  );

  // The bare F code names a forward on its own; the other bare codes do
  // not decide, so the descriptive labels behind them do.
  assert.equal(isOffensivePlayer({ matchPosition: "F" }), true);
  assert.equal(
    isOffensivePlayer({ position: "Right Winger", matchPosition: "M" }),
    true,
  );
  assert.equal(
    isOffensivePlayer({
      position: "Centre Central Defender",
      matchPosition: "D",
    }),
    false,
  );
  assert.equal(isOffensivePlayer({ position: "Goalkeeper", matchPosition: "G" }), false);
  assert.equal(isOffensivePlayer({ matchPosition: "M" }), false);
});
