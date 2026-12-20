import assert from "node:assert/strict";
import test from "node:test";

import { assertLeagueSeason } from "./competition.mjs";
import { fetchJsonWithRetry } from "./feed-retry.mjs";

const URL = "https://footballapi.pulselive.com/football/fixtures";
const REQUEST_NAME = "Premier League fixtures";
const PAYLOAD = { content: [{ id: 100 }] };

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return payload;
    },
  };
}

function scriptedFetch(...responses) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const response =
      responses[Math.min(calls.length - 1, responses.length - 1)];
    if (response instanceof Error) throw response;
    return response;
  };
  return { fetchImpl, calls };
}

function recordingSleep() {
  const delays = [];
  return {
    delays,
    sleep: async (ms) => {
      delays.push(ms);
    },
  };
}

test("401 on the first attempt is retried until the feed answers 200", async () => {
  const { fetchImpl, calls } = scriptedFetch(
    jsonResponse({}, 401),
    jsonResponse(PAYLOAD),
  );
  const { sleep, delays } = recordingSleep();

  const payload = await fetchJsonWithRetry(URL, {
    fetchImpl,
    sleep,
    requestName: REQUEST_NAME,
  });

  assert.deepEqual(payload, PAYLOAD);
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [2000]);
});

test("200 on the first attempt makes exactly one request", async () => {
  const { fetchImpl, calls } = scriptedFetch(jsonResponse(PAYLOAD));
  const { sleep, delays } = recordingSleep();

  const payload = await fetchJsonWithRetry(URL, {
    fetchImpl,
    sleep,
    requestName: REQUEST_NAME,
  });

  assert.deepEqual(payload, PAYLOAD);
  assert.equal(calls.length, 1);
  assert.deepEqual(delays, []);
});

test("persistent 401 fails loudly after four attempts", async () => {
  const { fetchImpl, calls } = scriptedFetch(
    jsonResponse({}, 401),
    jsonResponse({}, 401),
    jsonResponse({}, 401),
    jsonResponse({}, 401),
  );
  const { sleep } = recordingSleep();

  await assert.rejects(
    fetchJsonWithRetry(URL, { fetchImpl, sleep, requestName: REQUEST_NAME }),
    (error) => {
      assert.match(
        error.message,
        /Premier League fixtures request failed: 401/,
      );
      return true;
    },
  );
  assert.equal(calls.length, 4);
});

test("a non-transient status fails immediately without retrying", async () => {
  for (const status of [400, 404]) {
    const { fetchImpl, calls } = scriptedFetch(
      jsonResponse({}, status),
      jsonResponse(PAYLOAD),
    );
    const { sleep, delays } = recordingSleep();

    await assert.rejects(
      fetchJsonWithRetry(URL, { fetchImpl, sleep, requestName: REQUEST_NAME }),
      new RegExp(`${REQUEST_NAME} request failed: ${status}`),
    );
    assert.equal(calls.length, 1, `status ${status} must not be retried`);
    assert.deepEqual(delays, []);
  }
});

test("a transient network error is retried until the feed answers 200", async () => {
  const { fetchImpl, calls } = scriptedFetch(
    new TypeError("fetch failed"),
    jsonResponse(PAYLOAD),
  );
  const { sleep, delays } = recordingSleep();

  const payload = await fetchJsonWithRetry(URL, {
    fetchImpl,
    sleep,
    requestName: REQUEST_NAME,
  });

  assert.deepEqual(payload, PAYLOAD);
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [2000]);
});

test("backoff doubles from 2s to 8s and sleeps only between four attempts", async () => {
  const { fetchImpl, calls } = scriptedFetch(
    jsonResponse({}, 401),
    jsonResponse({}, 401),
    jsonResponse({}, 401),
    jsonResponse({}, 401),
  );
  const { sleep, delays } = recordingSleep();

  await assert.rejects(
    fetchJsonWithRetry(URL, { fetchImpl, sleep, requestName: REQUEST_NAME }),
  );

  assert.equal(calls.length, 4);
  assert.deepEqual(delays, [2000, 4000, 8000]);
});

test("a 200 response that fails assertLeagueSeason rejects instead of returning", async () => {
  const { fetchImpl, calls } = scriptedFetch(jsonResponse({ content: [] }));
  const { sleep, delays } = recordingSleep();

  await assert.rejects(
    fetchJsonWithRetry(URL, {
      fetchImpl,
      sleep,
      requestName: REQUEST_NAME,
      validate: (payload) =>
        assertLeagueSeason(payload, "Premier League fixtures"),
    }),
    /Premier League fixtures: expected 20 clubs, found 0/,
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(delays, []);
});

test("403, 408, 429, and 5xx responses are retried as transient failures", async () => {
  for (const status of [403, 408, 429, 500, 503]) {
    const { fetchImpl, calls } = scriptedFetch(
      jsonResponse({}, status),
      jsonResponse(PAYLOAD),
    );
    const { sleep, delays } = recordingSleep();

    const payload = await fetchJsonWithRetry(URL, {
      fetchImpl,
      sleep,
      requestName: REQUEST_NAME,
    });

    assert.deepEqual(payload, PAYLOAD, `status ${status} must retry`);
    assert.equal(calls.length, 2, `status ${status} must retry once`);
    assert.deepEqual(delays, [2000]);
  }
});
