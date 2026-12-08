#!/usr/bin/env node
/**
 * Arm the next matchday refresh, or wait for the current one to settle.
 *
 *   node scripts/schedule-next-refresh.mjs
 *   node scripts/schedule-next-refresh.mjs --wait-for-completion
 *   node scripts/schedule-next-refresh.mjs --offline --dry-run
 *
 * The workflow calls this twice. On a repository_dispatch run it waits until
 * the dispatched fixtures have status "C" (the feed lags full time by a few
 * minutes). Afterwards it computes the next moment the published numbers can
 * change — United's final whistle or the round's — and hands that single
 * delivery to Upstash QStash. A dropped message is repaired by the daily
 * GitHub Actions watchdog.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  assertLeagueSeason,
  PREMIER_LEAGUE_COMPETITION,
} from "./lib/competition.mjs";
import {
  computeNextRefreshTarget,
  normaliseFixtures,
} from "./lib/refresh-schedule.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = resolve(ROOT, ".cache/fixtures-2026-27.json");

const COMP_SEASON = 841;

const POLL_ATTEMPTS = 7;
const POLL_INTERVAL_MS = 3 * 60 * 1000;

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key, value ?? "true"];
  }),
);

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function loadPayload() {
  if (args.has("offline")) {
    if (!existsSync(CACHE)) {
      throw new Error(`Offline fixture cache not found at ${CACHE}`);
    }
    const payload = JSON.parse(readFileSync(CACHE, "utf8"));
    assertLeagueSeason(payload, "Premier League fixtures");
    return payload;
  }

  const url =
    "https://footballapi.pulselive.com/football/fixtures" +
    `?comps=${PREMIER_LEAGUE_COMPETITION}&compSeasons=${COMP_SEASON}&pageSize=500&page=0`;

  const response = await fetch(url, {
    headers: {
      Origin: "https://www.premierleague.com",
      Referer: "https://www.premierleague.com/",
      "User-Agent":
        "theatre-of-screams/1.0 (+https://theatreofscreams.live)",
    },
  });

  if (!response.ok) {
    throw new Error(`Premier League fixtures request failed: ${response.status}`);
  }

  const payload = await response.json();
  assertLeagueSeason(payload, "Premier League fixtures");
  return payload;
}

function parseFixtureIds(value) {
  return (value ?? "")
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);
}

async function waitForCompletion() {
  const fixtureIds = parseFixtureIds(process.env.DISPATCH_FIXTURE_IDS);

  if (fixtureIds.length === 0) {
    console.log("No dispatched fixture ids — nothing to wait for.");
    return;
  }

  const intervalMs = Number(args.get("poll-interval-ms") ?? POLL_INTERVAL_MS);

  for (let attempt = 1; attempt <= POLL_ATTEMPTS; attempt += 1) {
    let pending = fixtureIds;

    try {
      const payload = await loadPayload();
      const byId = new Map(
        (payload.content ?? []).map((fixture) => [fixture.id, fixture]),
      );
      pending = fixtureIds.filter((id) => byId.get(id)?.status !== "C");
    } catch (error) {
      console.warn(
        `Check ${attempt}/${POLL_ATTEMPTS}: fixture feed unavailable — ` +
          `${error.message}. Treating fixtures as not settled.`,
      );
    }

    if (pending.length === 0) {
      console.log(
        `Fixtures settled after ${attempt} check(s): ${fixtureIds.join(", ")}`,
      );
      return;
    }

    if (attempt === POLL_ATTEMPTS) {
      console.warn(
        `Fixtures still not settled after ${POLL_ATTEMPTS} checks: ` +
          `${pending.join(", ")} — continuing with the current feed.`,
      );
      return;
    }

    console.log(
      `Check ${attempt}/${POLL_ATTEMPTS}: ${pending.join(", ")} not settled — ` +
        `retrying in ${intervalMs} ms.`,
    );
    await sleep(intervalMs);
  }
}

async function scheduleNextRefresh() {
  const payload = await loadPayload();
  const fixtures = normaliseFixtures(payload);
  const united = fixtures
    .flatMap((fixture) => [fixture.home, fixture.away])
    .find((team) => /manchester united/i.test(team.name));

  if (!united) {
    throw new Error("Manchester United not found in fixture list");
  }

  const target = computeNextRefreshTarget(fixtures, united.id, Date.now());

  if (!target) {
    console.log("Season complete — nothing to schedule.");
    return;
  }

  console.log(`eventKey: ${target.eventKey}`);
  console.log(`type: ${target.type}`);
  console.log(`gameweek: ${target.gameweek}`);
  console.log(`fixtureIds: ${JSON.stringify(target.fixtureIds)}`);
  console.log(`targetIso: ${target.targetIso}`);
  console.log(`withinQStashWindow: ${target.withinQStashWindow}`);
  console.log(`dueNow: ${target.dueNow}`);

  if (args.has("dry-run") || !process.env.QSTASH_TOKEN) {
    console.log(
      "Dry run / QSTASH_TOKEN not set — skipping QStash publish.",
    );
    return;
  }

  if (!target.withinQStashWindow) {
    console.log("Next target is >6 days away — deferring to daily watchdog.");
    return;
  }

  if (target.dueNow) {
    console.log(
      "Target is already due — skipping QStash publish (watchdog/current run handles it).",
    );
    return;
  }

  const webhookUrl = process.env.DISPATCH_WEBHOOK_URL;
  const dispatchSecret = process.env.DISPATCH_SECRET;

  if (!webhookUrl || !dispatchSecret) {
    throw new Error(
      "DISPATCH_WEBHOOK_URL and DISPATCH_SECRET must be set when QSTASH_TOKEN is set",
    );
  }

  // QStash v2 takes the raw destination URL after /v2/publish/.
  const response = await fetch(
    `https://qstash.upstash.io/v2/publish/${webhookUrl}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.QSTASH_TOKEN}`,
        "Content-Type": "application/json",
        "Upstash-Not-Before": String(target.targetUnixSec),
        "Upstash-Deduplication-Id": `tos-${target.eventKey}-${target.targetUnixSec}`,
        "Upstash-Forward-Authorization": `Bearer ${dispatchSecret}`,
        "Upstash-Retries": "3",
      },
      body: JSON.stringify({
        eventKey: target.eventKey,
        type: target.type,
        gameweek: target.gameweek,
        fixtureIds: target.fixtureIds,
        targetIso: target.targetIso,
      }),
    },
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      `QStash publish failed: ${response.status} ${result.error ?? ""}`.trim(),
    );
  }

  console.log(
    `QStash accepted: messageId=${result.messageId ?? "unknown"} ` +
      `deduplicated=${Boolean(result.deduplicated)}`,
  );
}

async function main() {
  if (args.has("wait-for-completion")) {
    await waitForCompletion();
    return;
  }

  await scheduleNextRefresh();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
