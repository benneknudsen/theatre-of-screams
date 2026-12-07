import assert from "node:assert/strict";
import test from "node:test";

import raw from "../data/simulation.json" with { type: "json" };
import statusRaw from "../data/status.json" with { type: "json" };
import { formatProbability, modelProse } from "./model-facts.ts";
import type { Simulation } from "./simulation.ts";
import type { Status } from "./status.ts";

const simulation = raw as Simulation;
const statusData = statusRaw as Status;

test("formatProbability keeps whole numbers bare and rounds others to one decimal", () => {
  assert.equal(formatProbability(48), "48%");
  assert.equal(formatProbability(46), "46%");
  assert.equal(formatProbability(39.4), "39.4%");
  assert.equal(formatProbability(20.1), "20.1%");
});

test("modelProse renders the committed simulation word for word", () => {
  assert.equal(
    modelProse(),
    "Match statistics, standings and squad records are verified via the official Premier League API for the 2026/27 campaign. Relegation odds come from The Screams Model: a Poisson goal model fitted on this season and last, weighted half as heavily per 20 matchdays of age, and calibrated against the league average — 13 games carry little signal, so it keeps 30% of the raw edge. It gives 46% before Coventry and 38% after. Take this season's goals at face value and the same method says 20.1%; treat every club as equal and it says 44.9%. Opta publishes 39.4% and Sky Sports 48%, both before kick-off. Balance-sheet figures are from the club's audited FY2025 accounts; the revenue contraction is a modelled downside case, not club guidance.",
  );
});

test("modelProse reads the before and after figures from their own snapshots", () => {
  const fixture: Simulation = {
    ...simulation,
    snapshots: {
      ...simulation.snapshots,
      current: {
        ...simulation.snapshots.current,
        relegationProbability: 51.2,
      },
    },
    variants: {
      ...simulation.variants,
      equalTeams: 44,
    },
  };

  const prose = modelProse(fixture);

  assert.ok(prose.includes("It gives 46% before Coventry and 51% after."));
  assert.ok(prose.includes("treat every club as equal and it says 44%."));
  assert.ok(!prose.includes("38%"));
});

test("modelProse reads the previous snapshot's relegation probability", () => {
  const fixture: Simulation = {
    ...simulation,
    snapshots: {
      ...simulation.snapshots,
      previous: {
        ...simulation.snapshots.previous,
        relegationProbability: 51.2,
      },
    },
  };

  assert.ok(
    modelProse(fixture).includes(
      "It gives 51% before Coventry and 38% after.",
    ),
  );
});

test("modelProse reads the ratings-at-face-value variant", () => {
  const fixture: Simulation = {
    ...simulation,
    variants: {
      ...simulation.variants,
      ratingsAtFaceValue: 27.5,
    },
  };

  assert.ok(
    modelProse(fixture).includes(
      "Take this season's goals at face value and the same method says 27.5%;",
    ),
  );
});

test("modelProse reads the first reference's relegation probability", () => {
  const [first, second] = simulation.references.models;
  const fixture: Simulation = {
    ...simulation,
    references: {
      ...simulation.references,
      models: [{ ...first, relegationProbability: 35.2 }, second],
    },
  };

  assert.ok(modelProse(fixture).includes("Opta publishes 35.2%"));
});

test("modelProse reads the second reference's name", () => {
  const [first, second] = simulation.references.models;
  const fixture: Simulation = {
    ...simulation,
    references: {
      ...simulation.references,
      models: [first, { ...second, name: "Opta supercomputer" }],
    },
  };

  const prose = modelProse(fixture);

  assert.ok(prose.includes("and Opta 48%, both before kick-off."));
  assert.ok(!prose.includes("supercomputer"));
});

test("modelProse reads the horizon flattening as a percentage", () => {
  const fixture: Simulation = {
    ...simulation,
    model: {
      ...simulation.model,
      horizon: {
        ...simulation.model.horizon,
        flatten: 0.25,
      },
    },
  };

  const prose = modelProse(fixture);

  assert.ok(prose.includes("it keeps 25% of the raw edge"));
  assert.ok(!prose.includes("30%"));
});

test("modelProse reads the previous snapshot's gameweek", () => {
  const fixture: Simulation = {
    ...simulation,
    snapshots: {
      ...simulation.snapshots,
      previous: {
        ...simulation.snapshots.previous,
        throughGameweek: 12,
      },
    },
  };

  assert.ok(modelProse(fixture).includes("12 games carry little signal"));
});

test("modelProse reads the last opponent and shortens it for prose", () => {
  const lastMatch = statusData.lastMatch;
  assert.ok(lastMatch, "the committed status has a last match");

  const fixture: Status = {
    ...statusData,
    lastMatch: { ...lastMatch, opponent: "Arsenal" },
  };

  assert.ok(
    modelProse(simulation, fixture).includes(
      "It gives 46% before Arsenal and 38% after.",
    ),
  );
});
