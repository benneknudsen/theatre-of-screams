import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { COLOPHON } from "./colophon.ts";

const { disclaimer, sources, author } = COLOPHON;

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

test("the disclaimer names the club and the league and says it is unofficial", () => {
  assert.match(disclaimer, /Manchester United/);
  assert.match(disclaimer, /Premier League/);
  assert.match(disclaimer, /unofficial/i);
  assert.match(disclaimer, /not affiliated/i);
});

test("the author links are absolute and point at the right domains", () => {
  const portfolio = new URL(author.portfolio);
  assert.equal(portfolio.protocol, "https:");
  assert.equal(portfolio.hostname, "benjaminschou.dk");

  const repository = new URL(author.repository);
  assert.equal(repository.protocol, "https:");
  assert.equal(repository.hostname, "github.com");
  assert.equal(repository.pathname, "/benneknudsen/theatre-of-screams");
});

test("no colophon text field is empty", () => {
  assert.ok(disclaimer.trim().length > 0);
  assert.ok(sources.trim().length > 0);
  assert.ok(author.name.trim().length > 0);
});

test("no colophon text field leaks a code identifier", () => {
  const identifier = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/;

  for (const text of [
    disclaimer,
    sources,
    author.name,
    author.portfolio,
    author.repository,
  ]) {
    assert.doesNotMatch(text, identifier);
  }
});

test("the sources name all four buckets: feed, simulation, audited accounts and editorial figures", () => {
  // The feed: matches, standings and players.
  assert.match(sources, /Premier League public feed/);
  assert.match(sources, /match/i);
  assert.match(sources, /standings/i);
  assert.match(sources, /player/i);

  // The simulation: relegation odds and season projections.
  assert.match(sources, /Monte Carlo/);
  assert.match(sources, /simulation/i);
  assert.match(sources, /relegation odds/i);
  assert.match(sources, /projections/i);

  // The audited FY2025 accounts, which we merely quote.
  assert.match(sources, /audited/);
  assert.match(sources, /FY2025/);

  // The figures that are editorial: only the Pochettino benchmarks.
  assert.match(sources, /editorial/i);
  assert.match(sources, /pound|£/i);
  assert.match(sources, /exposure/i);
  assert.match(sources, /Pochettino/);
  assert.match(sources, /benchmarks/i);

  assert.doesNotMatch(
    sources,
    /revised/i,
    "the accounts are the club's audited figures, not an edition we revised",
  );

  const sentences = sources
    .split(/(?<=[.!?])\s+/u)
    .filter((sentence) => sentence.trim().length > 0);
  assert.ok(
    sentences.length <= 4,
    `the sources must fit in at most four sentences, found ${sentences.length}`,
  );

  // The accounts sentence must attribute the figures as audited, not ours.
  const accountsSentence = sentences.find((sentence) => /accounts/i.test(sentence));
  assert.ok(accountsSentence, "the sources must name the accounts in a sentence of their own");
  assert.match(
    accountsSentence,
    /audited/i,
    "the sentence naming the accounts must also say the figures are audited, not ours",
  );

  // Only the Pochettino benchmarks are editorial; the exposure is derived.
  const editorialSentence = sentences.find((sentence) => /editorial/i.test(sentence));
  assert.ok(
    editorialSentence,
    "one sentence must be marked editorial so the distinction is explicit",
  );
  assert.doesNotMatch(
    editorialSentence,
    /exposure/i,
    "the exposure is modelled from the audited accounts and must not be called editorial",
  );
  assert.match(
    editorialSentence,
    /Pochettino/,
    "the editorial sentence must name the Pochettino benchmarks as the editorial material",
  );
});

test("the page mounts the colophon and renders its disclaimer and both links", () => {
  assert.match(
    page,
    /<Colophon\s*\/>/,
    "page.tsx must render <Colophon /> or the constant never reaches the footer",
  );
  assert.match(
    page,
    /\{COLOPHON\.disclaimer\}/,
    "the footer must interpolate COLOPHON.disclaimer, not just import it",
  );
  assert.match(
    page,
    /href=\{COLOPHON\.author\.portfolio\}/,
    "the footer must link to the portfolio URL from the constant",
  );
  assert.match(
    page,
    /href=\{COLOPHON\.author\.repository\}/,
    "the footer must link to the repository URL from the constant",
  );
});
