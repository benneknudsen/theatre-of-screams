import assert from "node:assert/strict";
import test from "node:test";

import { parseBigChancesMissed } from "./chances.mjs";

/**
 * The ranked-stats payload shape, verified against the live feed: rows
 * under `stats.content`, each `{ owner, value }`. A top-level `content`
 * decoy rides along in the first payload so the test fails if the parser
 * ever reads the fixtures-endpoint shape instead.
 */
test("parsing reads the rows under stats.content", () => {
  const payload = {
    entity: "big_chance_missed",
    content: [
      { owner: { display: "Ghost Player", first: "Ghost", last: "Player" }, value: 99 },
    ],
    stats: {
      content: [
        {
          owner: { display: "Alpha Striker", first: "Alpha", last: "Striker" },
          value: 4,
        },
        {
          owner: {
            name: { display: "Beta Winger", first: "Beta", last: "Winger" },
          },
          value: 3,
        },
      ],
    },
  };

  assert.deepEqual(parseBigChancesMissed(payload), {
    players: [
      { name: "Alpha Striker", missed: 4 },
      { name: "Beta Winger", missed: 3 },
    ],
    total: 7,
  });
});

test("a top-level content without stats.content yields no rows", () => {
  const payload = {
    entity: "big_chance_missed",
    content: [
      { owner: { display: "Ghost Player", first: "Ghost", last: "Player" }, value: 9 },
    ],
  };

  assert.deepEqual(parseBigChancesMissed(payload), { players: [], total: 0 });
});

test("an empty or shapeless payload yields no rows", () => {
  for (const payload of [null, undefined, {}, { stats: {} }, { stats: { content: [] } }]) {
    assert.deepEqual(parseBigChancesMissed(payload), { players: [], total: 0 });
  }
});
