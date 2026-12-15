import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { register } from "node:module";
import test, { afterEach, beforeEach } from "node:test";

/**
 * POST-wiring tests for the real `/api/dispatch-refresh` handler.
 *
 * The handler is loaded under Node's test runner (not a duplicate route):
 * the only wiring is a test-only module-resolution hook that maps the
 * bundler-style `next/server` specifier to the `next/server.js` file Node
 * ESM can load. Requests are synthetic `NextRequest`s built in-process,
 * the outbound GitHub call is a stubbed `fetch`, the clock is fixed by
 * stubbing `Date.now`, and every credential is a dummy. No network, no
 * environment files, no production values.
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
const CLAIM_NAMESPACE = "dummy-test";

const NOW = 1_700_000_000;
const IAT = NOW - 60;
const EXP = NOW + 240;

const PAYLOAD = {
  eventKey: "gm12-united_end-1700000000",
  type: "united_end",
  gameweek: 12,
  fixtureIds: [101, 102],
  targetIso: "2023-11-14T22:00:00Z",
};
const BODY_BYTES = new TextEncoder().encode(JSON.stringify(PAYLOAD));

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
  DISPATCH_CLAIM_NAMESPACE: CLAIM_NAMESPACE,
};

let savedEnv = new Map<string, string | undefined>();
let savedFetch: typeof fetch;
let savedNow: typeof Date.now;
let dispatchCalls: { input: unknown; init: unknown }[] = [];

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

  dispatchCalls = [];
  savedFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: unknown) => {
    if (String(input) === REDIS_URL) {
      return new Response(JSON.stringify({ result: "OK" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    dispatchCalls.push({ input, init });
    return new Response(null, { status: 202 });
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

/** Mint a provider-shaped token over the given raw bytes (dummy keys only). */
function sign(
  bodyBytes: Uint8Array,
  options: { key?: string; sub?: string } = {},
): string {
  const headerPart = base64Url(
    new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })),
  );
  const digest = createHash("sha256").update(bodyBytes).digest();
  // Provider spelling: URL-safe base64 with padding retained.
  const bodyClaim = digest
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_");
  const payloadPart = base64Url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: "Upstash",
        sub: options.sub ?? WEBHOOK_URL,
        exp: EXP,
        nbf: IAT,
        iat: IAT,
        jti: "jwt_dummy46handler",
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

function makeRequest(
  bodyBytes: Uint8Array,
  options: { bearer?: string | null; signature?: string | null } = {},
): InstanceType<typeof NextRequest> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  const bearer = options.bearer === undefined ? BEARER_SECRET : options.bearer;
  if (bearer !== null) {
    headers.authorization = `Bearer ${bearer}`;
  }
  if (options.signature) {
    headers["upstash-signature"] = options.signature;
  }
  return new NextRequest(WEBHOOK_URL, {
    method: "POST",
    headers,
    // A fresh Uint8Array<ArrayBuffer> so the exact signed bytes are the body.
    body: new Uint8Array(bodyBytes),
  });
}

type OutboundCall = {
  method: string;
  headers: Record<string, string>;
  body: string;
};

function outboundCalls(): OutboundCall[] {
  return dispatchCalls.map(({ init }) => init as OutboundCall);
}

test("valid bearer + valid signature + valid payload dispatches exactly once (202)", async () => {
  const response = await POST(
    makeRequest(BODY_BYTES, { signature: sign(BODY_BYTES) }),
  );

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    ok: true,
    dispatched: PAYLOAD.eventKey,
  });

  assert.equal(dispatchCalls.length, 1);
  assert.equal(
    String(dispatchCalls[0]?.input),
    "https://api.github.com/repos/benneknudsen/theatre-of-screams/dispatches",
  );
  const [call] = outboundCalls();
  assert.ok(call);
  assert.equal(call.method, "POST");
  assert.deepEqual(call.headers, {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "theatre-of-screams-dispatcher/1.0",
    "Content-Type": "application/json",
  });
  assert.deepEqual(JSON.parse(call.body), {
    event_type: "matchday-refresh",
    client_payload: PAYLOAD,
  });
});

test("a signature under the next signing key also dispatches (rotation)", async () => {
  const response = await POST(
    makeRequest(BODY_BYTES, { signature: sign(BODY_BYTES, { key: NEXT_KEY }) }),
  );

  assert.equal(response.status, 202);
  assert.equal(dispatchCalls.length, 1);
});

test("exact raw bytes are signed: pretty-printed whitespace and non-ASCII pass", async () => {
  const payload = { ...PAYLOAD, eventKey: "nøkkel-æ-1" };
  const bodyBytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));

  const response = await POST(
    makeRequest(bodyBytes, { signature: sign(bodyBytes) }),
  );

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    ok: true,
    dispatched: "nøkkel-æ-1",
  });
  const [call] = outboundCalls();
  assert.ok(call);
  assert.equal(
    (JSON.parse(call.body) as { client_payload: { eventKey: string } })
      .client_payload.eventKey,
    "nøkkel-æ-1",
  );
});

test("valid bearer alone (no signature) is 401 with zero dispatches", async () => {
  const response = await POST(makeRequest(BODY_BYTES));

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Unauthorized",
  });
  assert.equal(dispatchCalls.length, 0);
});

test("valid bearer + invalid signature is 401 with zero dispatches", async () => {
  const response = await POST(
    makeRequest(BODY_BYTES, { signature: sign(BODY_BYTES, { key: WRONG_KEY }) }),
  );

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Unauthorized",
  });
  assert.equal(dispatchCalls.length, 0);
});

test("invalid bearer + valid signature is 401 with zero dispatches", async () => {
  const response = await POST(
    makeRequest(BODY_BYTES, {
      bearer: "not-the-dispatch-secret",
      signature: sign(BODY_BYTES),
    }),
  );

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Unauthorized",
  });
  assert.equal(dispatchCalls.length, 0);
});

test("missing bearer + valid signature is 401 with zero dispatches", async () => {
  const response = await POST(
    makeRequest(BODY_BYTES, {
      bearer: null,
      signature: sign(BODY_BYTES),
    }),
  );

  assert.equal(response.status, 401);
  assert.equal(dispatchCalls.length, 0);
});

test("bytes changed after signing are 401, even though the payload still parses", async () => {
  const changedBytes = new TextEncoder().encode(
    JSON.stringify(PAYLOAD).replace('"gameweek":12', '"gameweek":13'),
  );

  const response = await POST(
    makeRequest(changedBytes, { signature: sign(BODY_BYTES) }),
  );

  assert.equal(response.status, 401);
  assert.equal(dispatchCalls.length, 0);
});

test("a signature for a different destination is 401 with zero dispatches", async () => {
  const response = await POST(
    makeRequest(BODY_BYTES, {
      signature: sign(BODY_BYTES, {
        sub: "https://example.test/api/some-other-route",
      }),
    }),
  );

  assert.equal(response.status, 401);
  assert.equal(dispatchCalls.length, 0);
});

test("authenticated invalid JSON is 400 with zero dispatches", async () => {
  const bodyBytes = new TextEncoder().encode("{not json");

  const response = await POST(
    makeRequest(bodyBytes, { signature: sign(bodyBytes) }),
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Invalid payload",
  });
  assert.equal(dispatchCalls.length, 0);
});

test("unauthenticated invalid JSON is 401, proving auth runs before parsing", async () => {
  const bodyBytes = new TextEncoder().encode("{not json");

  const response = await POST(makeRequest(bodyBytes));

  assert.equal(response.status, 401);
  assert.equal(dispatchCalls.length, 0);
});

test("authenticated schema-invalid payload is 400 with zero dispatches", async () => {
  const bodyBytes = new TextEncoder().encode(
    JSON.stringify({ ...PAYLOAD, gameweek: 99 }),
  );

  const response = await POST(
    makeRequest(bodyBytes, { signature: sign(bodyBytes) }),
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "Invalid payload",
  });
  assert.equal(dispatchCalls.length, 0);
});

test("unauthenticated schema-invalid payload is 401 with zero dispatches", async () => {
  const bodyBytes = new TextEncoder().encode(
    JSON.stringify({ ...PAYLOAD, gameweek: 99 }),
  );

  const response = await POST(makeRequest(bodyBytes));

  assert.equal(response.status, 401);
  assert.equal(dispatchCalls.length, 0);
});

test("missing receiver configuration is the existing 500 shape, zero dispatches", async () => {
  for (const key of ENV_KEYS) {
    setEnv(key, undefined);
    dispatchCalls = [];

    const response = await POST(
      makeRequest(BODY_BYTES, { signature: sign(BODY_BYTES) }),
    );

    assert.equal(response.status, 500, `missing ${key}`);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: "Server misconfigured",
    });
    assert.equal(dispatchCalls.length, 0, `missing ${key}: no dispatch`);

    setEnv(key, DUMMY_ENV[key]);
  }
});
