import assert from "node:assert/strict";
import test from "node:test";

import simulationRaw from "../data/simulation.json" with { type: "json" };
import squadRaw from "../data/squad.json" with { type: "json" };
import statusRaw from "../data/status.json" with { type: "json" };
import { absurdFacts } from "./absurd-facts.ts";
import { splitFactNumbers } from "./fact-tokens.ts";
import type { Simulation } from "./simulation.ts";
import type { SquadData } from "./squad.ts";
import type { Status } from "./status.ts";
import type { SnapshotMode } from "../types/snapshot.ts";

const simulation = simulationRaw as Simulation;
const squad = squadRaw as SquadData;
const status = statusRaw as Status;
const MODES: SnapshotMode[] = ["pre_match", "post_coventry"];

function numericTexts(fact: string): string[] {
  return splitFactNumbers(fact)
    .filter((token) => token.numeric)
    .map((token) => token.text);
}

test("splits a fact into at least two numeric tokens and leaves the prose alone", () => {
  const fact = "24 big chances missed — 1.7 a match, and counting.";
  const tokens = splitFactNumbers(fact);

  assert.ok(
    numericTexts(fact).length >= 2,
    `expected at least two numbers in: ${fact}`,
  );
  assert.deepEqual(numericTexts(fact), ["24", "1.7"]);
  assert.equal(
    tokens.map((token) => token.text).join(""),
    fact,
    "rejoining the tokens must reproduce the sentence",
  );
  assert.equal(
    tokens
      .filter((token) => !token.numeric)
      .map((token) => token.text)
      .join(""),
    " big chances missed —  a match, and counting.",
  );
});

test("keeps currency, percentages, decimals and signed numbers whole", () => {
  assert.deepEqual(
    numericTexts("£210M is the modelled cost of relegation."),
    ["£210M"],
  );
  assert.deepEqual(
    numericTexts("37.8% to go down; 44.9% if every club were exactly average."),
    ["37.8%", "44.9%"],
  );
  assert.deepEqual(
    numericTexts("One point behind Sunderland; goal difference −12 to −11."),
    ["−12", "−11"],
  );
  assert.deepEqual(numericTexts("then a 3–1 at home to Coventry."), ["3–1"]);
});

test("word boundaries leave identifiers alone and never split a scoreline", () => {
  const cases: [string, string[]][] = [
    ["then a 3–1 at home to Coventry.", ["3–1"]],
    ["£210M is the modelled cost of relegation.", ["£210M"]],
    ["goal difference −12 to −11.", ["−12", "−11"]],
    ["37.8% to go down.", ["37.8%"]],
    ["1.7 a match, and counting.", ["1.7"]],
    ["post_coventry", []],
    ["matchday13form", []],
  ];

  for (const [fact, expected] of cases) {
    assert.deepEqual(numericTexts(fact), expected, fact);
    assert.equal(
      splitFactNumbers(fact)
        .map((token) => token.text)
        .join(""),
      fact,
      `tokenising changed: ${fact}`,
    );
  }
});

test("every committed fact reassembles exactly and carries a number", () => {
  for (const mode of MODES) {
    for (const fact of absurdFacts(status, simulation, squad, mode)) {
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
