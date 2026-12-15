import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { register } from "node:module";
import test, { afterEach, beforeEach } from "node:test";

import {
  CLAIM_TTL_SECONDS,
  claimDispatchAttempt,
  dispatchClaimKey,
  type DispatchClaimInput,
} from "./dispatch-claim.ts";

/**
 * Synthetic route tests for the bounded at-most-once dispatch claim.
 *
 * The real handler is loaded under Node's test runner with the same
 * test-only `next/server` resolution hook as the #46 route tests. Both
 * outbound boundaries are stubbed in-process: Upstash Redis REST and the
 * GitHub dispatch endpoint. The Redis stub records every command and
 * implements SET ... NX semantics in memory; no network, environment files
 * or production values are used.
 */
register(
  "data:text/javascript," +
    encodeURIComponent(
      "export async function resolve(specifier, context, nextResolve) {" +
        "if (specifier === 'next/server') {" +
        "return nextResolve('next/server.js', context);" +
        "}" +
        "return nextResolve(specifier, context);" +
        "}",
    ),
  import.meta.url,
);

const { NextRequest } = await import("next/server.js");
const { POST } = await import("../app/api/dispatch-refresh/route.ts");

const BEARER_SECRET = "dummy-dispatch-secret";
const GITHUB_TOKEN = "dummy-github-dispatch-token";
const CURRENT_KEY = "dummy-current-signing-key-for-tests-0001";
const NEXT_KEY = "dummy-next-signing-key-for-tests-0002";
const WRONG_KEY = "dummy-wrong-signing-key-for-tests-9999";
const WEBHOOK_URL = "https://example.test/api/dispatch-refresh";
const REDIS_URL = "https://redis-dummy.example.test";
const REDIS_TOKEN = "dummy-redis-rest-token";
const NAMESPACE = "production";

const NOW = 1_700_000_000;
const IAT = NOW - 60;
const EXP = NOW + 240;

const BASE_PAYLOAD = {
  eventKey: "gw12-united_end",
  type: "united_end" as const,
  gameweek: 12,
  fixtureIds: [101, 102],
  targetIso: "2023-11-14T22:00:00Z",
};
const CANONICAL_TARGET_ISO = "2023-11-14T22:00:00.000Z";
const BASE_CLAIM_KEY =
  "tos:dispatch-refresh:v1:production:gw12-united_end:2023-11-14T22%3A00%3A00.000Z";
const BASE_COMMAND = [
  "SET",
  BASE_CLAIM_KEY,
  "1",
  "NX",
  "EX",
  CLAIM_TTL_SECONDS,
];

const ENV_KEYS = [
  "DISPATCH_SECRET",
  "GITHUB_DISPATCH_TOKEN",
  "QSTASH_CURRENT_SIGNING_KEY",
  "QSTASH_NEXT_SIGNING_KEY",
  "DISPATCH_WEBHOOK_URL",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "DISPATCH_CLAIM_NAMESPACE",
] as const;

const DUMMY_ENV: Record<(typeof ENV_KEYS)[number], string> = {
  DISPATCH_SECRET: BEARER_SECRET,
  GITHUB_DISPATCH_TOKEN: GITHUB_TOKEN,
  QSTASH_CURRENT_SIGNING_KEY: CURRENT_KEY,
  QSTASH_NEXT_SIGNING_KEY: NEXT_KEY,
  DISPATCH_WEBHOOK_URL: WEBHOOK_URL,
  UPSTASH_REDIS_REST_URL: REDIS_URL,
  UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN,
  DISPATCH_CLAIM_NAMESPACE: NAMESPACE,
};

type RedisCall = { url: string; init: RequestInit; command: unknown };
type GithubCall = { url: string; init: RequestInit };

let savedEnv = new Map<string, string | undefined>();
let savedFetch: typeof fetch;
let savedNow: typeof Date.now;
let redisCalls: RedisCall[] = [];
let githubCalls: GithubCall[] = [];
let redisKeys = new Map<string, string>();
let redisHandler: (command: unknown) => Response | Promise<Response>;
let githubHandler: (callNumber: number) => Response | Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function setEnv(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

beforeEach(() => {
  savedEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) {
    process.env[key] = DUMMY_ENV[key];
  }

  redisCalls = [];
  githubCalls = [];
  redisKeys = new Map();

  redisHandler = (command) => {
    if (!Array.isArray(command)) {
      return jsonResponse({ error: "unexpected command shape" }, 400);
    }
    const [verb, key, value, nx, ex, ttl] = command;
    if (
      verb !== "SET" ||
      typeof key !== "string" ||
      typeof value !== "string" ||
      nx !== "NX" ||
      ex !== "EX" ||
      ttl !== CLAIM_TTL_SECONDS
    ) {
      return jsonResponse({ error: "unexpected command" }, 400);
    }
    if (redisKeys.has(key)) {
      return jsonResponse({ result: null });
    }
    redisKeys.set(key, value);
    return jsonResponse({ result: "OK" });
  };

  githubHandler = () => new Response(null, { status: 204 });

  savedFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (url === REDIS_URL) {
      const command: unknown = init?.body
        ? JSON.parse(String(init.body))
        : null;
      redisCalls.push({ url, init: init ?? {}, command });
      return await redisHandler(command);
    }

    githubCalls.push({ url, init: init ?? {} });
    return await githubHandler(githubCalls.length);
  }) as typeof fetch;

  savedNow = Date.now;
  Date.now = () => NOW * 1000;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    setEnv(key, savedEnv.get(key));
  }
  globalThis.fetch = savedFetch;
  Date.now = savedNow;
});

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function sign(
  bodyBytes: Uint8Array,
  options: { key?: string } = {},
): string {
  const headerPart = base64Url(
    new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })),
  );
  const digest = createHash("sha256").update(bodyBytes).digest();
  const bodyClaim = digest
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_");
  const payloadPart = base64Url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: "Upstash",
        sub: WEBHOOK_URL,
        exp: EXP,
        nbf: IAT,
        iat: IAT,
        jti: "jwt_dummy51handler",
        body: bodyClaim,
      }),
    ),
  );
  const signingInput = `${headerPart}.${payloadPart}`;
  const signaturePart = base64Url(
    createHmac("sha256", Buffer.from(options.key ?? CURRENT_KEY, "utf8"))
      .update(signingInput, "ascii")
      .digest(),
  );
  return `${signingInput}.${signaturePart}`;
}

function payloadBytes(overrides: Record<string, unknown> = {}): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({ ...BASE_PAYLOAD, ...overrides }),
  );
}

function makeRequest(
  bodyBytes: Uint8Array,
  options: { signature?: string | null } = {},
): InstanceType<typeof NextRequest> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${BEARER_SECRET}`,
  };
  if (options.signature) {
    headers["upstash-signature"] = options.signature;
  }
  return new NextRequest(WEBHOOK_URL, {
    method: "POST",
    headers,
    body: new Uint8Array(bodyBytes),
  });
}

async function deliver(
  overrides: Record<string, unknown> = {},
): Promise<Response> {
  const bytes = payloadBytes(overrides);
  return POST(makeRequest(bytes, { signature: sign(bytes) }));
}

function redisCommand(index: number): unknown[] {
  const command = redisCalls[index]?.command;
  assert.ok(Array.isArray(command));
  return command;
}

test("confirmed claim dispatches once with one atomic SET NX EX 86400", async () => {
  const bytes = payloadBytes();
  const signature = sign(bytes);
  const response = await POST(makeRequest(bytes, { signature }));

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    ok: true,
    dispatched: BASE_PAYLOAD.eventKey,
  });

  assert.equal(redisCalls.length, 1);
  assert.equal(githubCalls.length, 1);
  assert.equal(redisCalls[0]?.url, REDIS_URL);
  assert.equal(redisCalls[0]?.init.method, "POST");
  const headers = new Headers(redisCalls[0]?.init.headers);
  assert.equal(headers.get("authorization"), `Bearer ${REDIS_TOKEN}`);
  assert.equal(headers.get("content-type"), "application/json");
  assert.deepEqual(redisCommand(0), BASE_COMMAND);

  const storedWire = String(redisCalls[0]?.init.body);
  assert.ok(!storedWire.includes(BEARER_SECRET));
  assert.ok(!storedWire.includes(GITHUB_TOKEN));
  assert.ok(!storedWire.includes(REDIS_TOKEN));
  assert.ok(!storedWire.includes(signature));
  assert.ok(!storedWire.includes("fixtureIds"));
  assert.ok(!storedWire.includes("client_payload"));

  const githubCall = githubCalls[0];
  assert.ok(githubCall);
  assert.equal(
    githubCall.url,
    "https://api.github.com/repos/benneknudsen/theatre-of-screams/dispatches",
  );
  assert.ok(githubCall.init.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(String(githubCall.init.body)), {
    event_type: "matchday-refresh",
    client_payload: BASE_PAYLOAD,
  });
});

test("existing claim (null reply) is duplicate: 200, zero GitHub requests", async () => {
  redisKeys.set(BASE_CLAIM_KEY, "1");

  const response = await deliver();

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    deduplicated: true,
  });
  assert.equal(redisCalls.length, 1);
  assert.deepEqual(redisCommand(0), BASE_COMMAND);
  assert.equal(githubCalls.length, 0);
  assert.equal(redisKeys.get(BASE_CLAIM_KEY), "1");
});

test("repeat delivery of the same refresh produces one GitHub attempt", async () => {
  const first = await deliver();
  const second = await deliver();

  assert.equal(first.status, 202);
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, deduplicated: true });
  assert.equal(githubCalls.length, 1);
  assert.equal(redisCalls.length, 2);
  assert.deepEqual(redisCommand(0), BASE_COMMAND);
  assert.deepEqual(redisCommand(1), BASE_COMMAND);
  assert.equal(redisKeys.size, 1);
});

test("concurrent deliveries of the same refresh produce one GitHub attempt", async () => {
  githubHandler = async () => {
    await Promise.resolve();
    return new Response(null, { status: 204 });
  };

  const responses = await Promise.all([deliver(), deliver()]);
  const statuses = responses.map((response) => response.status).sort();
  const duplicates = responses.filter((response) => response.status === 200);
  const dispatched = responses.filter((response) => response.status === 202);

  assert.deepEqual(statuses, [200, 202]);
  assert.equal(duplicates.length, 1);
  assert.equal(dispatched.length, 1);
  assert.deepEqual(await duplicates[0]?.json(), {
    ok: true,
    deduplicated: true,
  });
  assert.deepEqual(await dispatched[0]?.json(), {
    ok: true,
    dispatched: BASE_PAYLOAD.eventKey,
  });
  assert.equal(githubCalls.length, 1);
  assert.equal(redisCalls.length, 2);
  assert.equal(redisKeys.size, 1);
});

test("different targetIso for the same eventKey is a different refresh", async () => {
  const first = await deliver({ targetIso: "2023-11-14T22:00:00Z" });
  const second = await deliver({ targetIso: "2023-11-14T23:00:00Z" });

  assert.equal(first.status, 202);
  assert.equal(second.status, 202);
  assert.equal(githubCalls.length, 2);
  assert.equal(redisKeys.size, 2);
  const firstKey = redisCommand(0)[1];
  const secondKey = redisCommand(1)[1];
  assert.notEqual(firstKey, secondKey);

  const third = await deliver({ targetIso: "2023-11-14T23:00:00Z" });
  assert.equal(third.status, 200);
  assert.deepEqual(await third.json(), { ok: true, deduplicated: true });
  assert.equal(githubCalls.length, 2);
});

test("different eventKey for the same targetIso is a different refresh", async () => {
  const first = await deliver({ eventKey: "gw12-united_end" });
  const second = await deliver({ eventKey: "gw13-united_end" });

  assert.equal(first.status, 202);
  assert.equal(second.status, 202);
  assert.equal(githubCalls.length, 2);
  assert.equal(redisKeys.size, 2);
  assert.notEqual(redisCommand(0)[1], redisCommand(1)[1]);
});

test("equivalent targetIso spellings share one canonical claim", async () => {
  const first = await deliver({ targetIso: "2023-11-14T22:00:00Z" });
  const second = await deliver({ targetIso: "2023-11-14T23:00:00+01:00" });

  assert.equal(first.status, 202);
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, deduplicated: true });
  assert.equal(githubCalls.length, 1);
  assert.equal(redisCalls.length, 2);
  assert.equal(redisCommand(0)[1], BASE_CLAIM_KEY);
  assert.equal(redisCommand(1)[1], BASE_CLAIM_KEY);
  assert.equal(
    dispatchClaimKey("production", "gw12-united_end", CANONICAL_TARGET_ISO),
    BASE_CLAIM_KEY,
  );
});

test("deployment namespace isolates preview from production", async () => {
  const production = await deliver();
  setEnv("DISPATCH_CLAIM_NAMESPACE", "preview-branch");
  const preview = await deliver();
  const previewRepeat = await deliver();

  assert.equal(production.status, 202);
  assert.equal(preview.status, 202);
  assert.equal(previewRepeat.status, 200);
  assert.deepEqual(await previewRepeat.json(), { ok: true, deduplicated: true });
  assert.equal(githubCalls.length, 2);
  assert.equal(redisKeys.size, 2);
  assert.equal(
    redisCommand(0)[1],
    "tos:dispatch-refresh:v1:production:gw12-united_end:2023-11-14T22%3A00%3A00.000Z",
  );
  assert.equal(
    redisCommand(1)[1],
    "tos:dispatch-refresh:v1:preview-branch:gw12-united_end:2023-11-14T22%3A00%3A00.000Z",
  );

  setEnv("DISPATCH_CLAIM_NAMESPACE", "production");
  const productionRepeat = await deliver();
  assert.equal(productionRepeat.status, 200);
  assert.deepEqual(await productionRepeat.json(), {
    ok: true,
    deduplicated: true,
  });
  assert.equal(githubCalls.length, 2);
});

test("claim key encoding is unambiguous across field boundaries", () => {
  assert.notEqual(
    dispatchClaimKey("prod", "a:b", "c"),
    dispatchClaimKey("prod", "a", "b:c"),
  );
  assert.notEqual(
    dispatchClaimKey("a:b", "c", "d"),
    dispatchClaimKey("a", "b:c", "d"),
  );
  assert.ok(
    !dispatchClaimKey(
      "production",
      "gw12:united_end",
      CANONICAL_TARGET_ISO,
    ).includes("gw12:united_end"),
  );
});

test("missing or invalid Redis configuration is 500 with zero outbound calls", async () => {
  const cases: Record<string, string | undefined>[] = [
    { UPSTASH_REDIS_REST_URL: undefined },
    { UPSTASH_REDIS_REST_TOKEN: undefined },
    { DISPATCH_CLAIM_NAMESPACE: undefined },
    { UPSTASH_REDIS_REST_URL: "" },
    { UPSTASH_REDIS_REST_TOKEN: "   " },
    { DISPATCH_CLAIM_NAMESPACE: "   " },
    { UPSTASH_REDIS_REST_URL: "not a url" },
    { UPSTASH_REDIS_REST_URL: "ftp://redis.example.test" },
  ];

  for (const changes of cases) {
    for (const [key, value] of Object.entries(changes)) {
      setEnv(key, value);
    }
    const response = await deliver();
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: "Server misconfigured",
    });
    for (const key of Object.keys(changes)) {
      setEnv(key, DUMMY_ENV[key as (typeof ENV_KEYS)[number]]);
    }
  }

  assert.equal(redisCalls.length, 0);
  assert.equal(githubCalls.length, 0);
});

test("Redis transport error never dispatches and returns non-2xx", async () => {
  redisHandler = async () => {
    throw new TypeError("synthetic network failure");
  };

  const response = await deliver();

  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Claim unavailable",
  });
  assert.equal(redisCalls.length, 1);
  assert.equal(githubCalls.length, 0);
});

test("Redis timeout never dispatches and returns non-2xx", async () => {
  redisHandler = async () => {
    throw new DOMException("synthetic timeout", "TimeoutError");
  };

  const response = await deliver();

  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Claim timed out",
  });
  assert.equal(redisCalls.length, 1);
  assert.ok(redisCalls[0]?.init.signal instanceof AbortSignal);
  assert.equal(githubCalls.length, 0);
});

test("Redis HTTP failure never dispatches and returns non-2xx", async () => {
  redisHandler = () => jsonResponse({ error: "synthetic" }, 503);

  const response = await deliver();

  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Claim unavailable",
  });
  assert.equal(redisCalls.length, 1);
  assert.equal(githubCalls.length, 0);
});

test("Redis protocol anomalies never dispatch and return non-2xx", async () => {
  const bodies: (() => Response)[] = [
    () => new Response("not json", { status: 200 }),
    () => new Response("", { status: 200 }),
    () => jsonResponse({}),
    () => jsonResponse([]),
    () => jsonResponse({ result: "QUEUED" }),
    () => jsonResponse({ result: false }),
    () => jsonResponse({ result: "ok" }),
  ];

  for (const makeBody of bodies) {
    const before = redisCalls.length;
    redisHandler = () => makeBody();
    const response = await deliver();
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: "Claim unavailable",
    });
    assert.equal(redisCalls.length, before + 1);
  }

  assert.equal(githubCalls.length, 0);
});

test("rejected GitHub response keeps existing 502 contract and retains claim", async () => {
  githubHandler = () => new Response(null, { status: 422 });

  const first = await deliver();
  assert.equal(first.status, 502);
  assert.deepEqual(await first.json(), { ok: false, status: 422 });
  assert.equal(githubCalls.length, 1);

  const second = await deliver();
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, deduplicated: true });
  assert.equal(githubCalls.length, 1);
  assert.equal(redisKeys.get(BASE_CLAIM_KEY), "1");
});

test("GitHub transport error returns non-2xx and retains claim without retry", async () => {
  githubHandler = async () => {
    throw new TypeError("synthetic transport failure");
  };

  const first = await deliver();
  assert.equal(first.status, 502);
  assert.deepEqual(await first.json(), {
    ok: false,
    error: "Dispatch failed",
  });
  assert.equal(githubCalls.length, 1);

  const second = await deliver();
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, deduplicated: true });
  assert.equal(githubCalls.length, 1);
  assert.equal(redisKeys.get(BASE_CLAIM_KEY), "1");
});

test("GitHub timeout returns non-2xx and retains claim without retry", async () => {
  githubHandler = async () => {
    throw new DOMException("synthetic timeout", "TimeoutError");
  };

  const first = await deliver();
  assert.equal(first.status, 504);
  assert.deepEqual(await first.json(), {
    ok: false,
    error: "Dispatch timed out",
  });
  assert.equal(githubCalls.length, 1);
  assert.ok(githubCalls[0]?.init.signal instanceof AbortSignal);

  const second = await deliver();
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, deduplicated: true });
  assert.equal(githubCalls.length, 1);
  assert.equal(redisKeys.get(BASE_CLAIM_KEY), "1");
});

test("auth and validation failures never consult Redis or GitHub", async () => {
  const validBytes = payloadBytes();

  const badSignature = await POST(
    makeRequest(validBytes, {
      signature: sign(validBytes, { key: WRONG_KEY }),
    }),
  );
  assert.equal(badSignature.status, 401);

  const missingSignature = await POST(makeRequest(validBytes));
  assert.equal(missingSignature.status, 401);

  const invalidPayloadBytes = payloadBytes({ gameweek: 99 });
  const invalidPayload = await POST(
    makeRequest(invalidPayloadBytes, {
      signature: sign(invalidPayloadBytes),
    }),
  );
  assert.equal(invalidPayload.status, 400);

  const invalidDateBytes = payloadBytes({ targetIso: "not-a-date" });
  const invalidDate = await POST(
    makeRequest(invalidDateBytes, { signature: sign(invalidDateBytes) }),
  );
  assert.equal(invalidDate.status, 400);
  assert.deepEqual(await invalidDate.json(), {
    ok: false,
    error: "Invalid payload",
  });

  assert.equal(redisCalls.length, 0);
  assert.equal(githubCalls.length, 0);
});

test("claim helper distinguishes claimed, duplicate, config, transport, timeout, HTTP and protocol", async () => {
  const base: DispatchClaimInput = {
    eventKey: BASE_PAYLOAD.eventKey,
    targetIso: CANONICAL_TARGET_ISO,
    redisUrl: REDIS_URL,
    redisToken: REDIS_TOKEN,
    namespace: NAMESPACE,
  };

  let called = 0;
  const unusedFetch = (async () => {
    called += 1;
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  const configFailures: Partial<DispatchClaimInput>[] = [
    { redisUrl: undefined },
    { redisUrl: "" },
    { redisUrl: "not a url" },
    { redisUrl: "ftp://redis.example.test" },
    { redisToken: undefined },
    { redisToken: "  " },
    { namespace: undefined },
    { namespace: "" },
  ];
  for (const change of configFailures) {
    assert.deepEqual(
      await claimDispatchAttempt({ ...base, ...change, fetchImpl: unusedFetch }),
      { outcome: "config-error" },
    );
  }
  assert.equal(called, 0);

  assert.deepEqual(
    await claimDispatchAttempt({
      ...base,
      fetchImpl: (async () => {
        throw new TypeError("network");
      }) as typeof fetch,
    }),
    { outcome: "transport-error" },
  );

  assert.deepEqual(
    await claimDispatchAttempt({
      ...base,
      fetchImpl: (async () => {
        throw new DOMException("timeout", "TimeoutError");
      }) as typeof fetch,
    }),
    { outcome: "timeout" },
  );

  assert.deepEqual(
    await claimDispatchAttempt({
      ...base,
      fetchImpl: (async () =>
        new Response("down", { status: 503 })) as typeof fetch,
    }),
    { outcome: "http-error", httpStatus: 503 },
  );

  const protocolResponses: (() => Response)[] = [
    () => new Response("not json", { status: 200 }),
    () => jsonResponse({}),
    () => jsonResponse([]),
    () => jsonResponse({ result: "QUEUED" }),
    () => jsonResponse({ result: false }),
  ];
  for (const makeResponse of protocolResponses) {
    assert.deepEqual(
      await claimDispatchAttempt({
        ...base,
        fetchImpl: (async () => makeResponse()) as typeof fetch,
      }),
      { outcome: "protocol-error" },
    );
  }

  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  assert.deepEqual(
    await claimDispatchAttempt({
      ...base,
      fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
        capturedUrl = String(input);
        capturedInit = init;
        return jsonResponse({ result: "OK" });
      }) as typeof fetch,
    }),
    { outcome: "claimed" },
  );
  assert.equal(capturedUrl, REDIS_URL);
  assert.equal(capturedInit?.method, "POST");
  assert.equal(
    new Headers(capturedInit?.headers).get("authorization"),
    `Bearer ${REDIS_TOKEN}`,
  );
  assert.deepEqual(JSON.parse(String(capturedInit?.body)), [
    "SET",
    dispatchClaimKey(NAMESPACE, base.eventKey, base.targetIso),
    "1",
    "NX",
    "EX",
    86400,
  ]);
  assert.ok(capturedInit?.signal instanceof AbortSignal);

  assert.deepEqual(
    await claimDispatchAttempt({
      ...base,
      fetchImpl: (async () =>
        jsonResponse({ result: null })) as typeof fetch,
    }),
    { outcome: "duplicate" },
  );
});
