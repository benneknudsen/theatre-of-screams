import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";

import { verifyQStashSignature } from "./qstash-signature.ts";

/**
 * Service-contract tests for the QStash verifier, against dummy keys and a
 * fixed clock. The contract is Upstash's documented one (signature how-to
 * and claims reference): HS256 JWT, `iss` = "Upstash", `sub` = the exact
 * published destination, `exp`/`nbf`/`iat`/`jti`/`body` claims, and a
 * URL-safe base64 SHA-256 digest of the raw body — whose documented example
 * carries base64 padding. No network, no real credentials.
 */
const CURRENT_KEY = "dummy-current-signing-key-for-tests-0001";
const NEXT_KEY = "dummy-next-signing-key-for-tests-0002";
const WRONG_KEY = "dummy-wrong-signing-key-for-tests-9999";
const URL_UNDER_TEST = "https://example.test/api/dispatch-refresh";

const NOW = 1_700_000_000;
const IAT = NOW - 60;
const EXP = NOW + 240;

const BODY_TEXT =
  '{"eventKey":"gm1-united_end-1700000000","type":"united_end","gameweek":12,"fixtureIds":[101,102],"targetIso":"2023-11-14T22:00:00Z"}';
const BODY_BYTES = new TextEncoder().encode(BODY_TEXT);

/** Provider spelling: standard base64 alphabet swapped to URL-safe, padding kept. */
function digestClaim(bodyBytes: Uint8Array, padded: boolean): string {
  const digest = createHash("sha256").update(bodyBytes).digest();
  const urlSafe = digest
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_");
  return padded ? urlSafe : urlSafe.replace(/=+$/, "");
}

function segment(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function jsonSegment(value: unknown): string {
  return segment(new TextEncoder().encode(JSON.stringify(value)));
}

function signRaw(
  headerBytes: Uint8Array,
  payloadBytes: Uint8Array,
  key: string = CURRENT_KEY,
): string {
  const signingInput = `${segment(headerBytes)}.${segment(payloadBytes)}`;
  const signature = createHmac("sha256", Buffer.from(key, "utf8"))
    .update(signingInput, "ascii")
    .digest();
  return `${signingInput}.${segment(signature)}`;
}

type MintOptions = {
  key?: string;
  header?: Record<string, unknown>;
  claims?: Record<string, unknown>;
  omitClaims?: string[];
  bodyBytes?: Uint8Array;
  digestPadding?: boolean;
  digestClaimOverride?: string;
};

function mintToken(options: MintOptions = {}): string {
  const bodyBytes = options.bodyBytes ?? BODY_BYTES;
  const claims: Record<string, unknown> = {
    iss: "Upstash",
    sub: URL_UNDER_TEST,
    exp: EXP,
    nbf: IAT,
    iat: IAT,
    jti: "jwt_dummy46unittest",
    body: digestClaim(bodyBytes, options.digestPadding ?? true),
    ...options.claims,
  };
  for (const name of options.omitClaims ?? []) {
    delete claims[name];
  }
  if (options.digestClaimOverride !== undefined) {
    claims.body = options.digestClaimOverride;
  }
  const header = options.header ?? { alg: "HS256", typ: "JWT" };
  return signRaw(
    new TextEncoder().encode(JSON.stringify(header)),
    new TextEncoder().encode(JSON.stringify(claims)),
    options.key ?? CURRENT_KEY,
  );
}

function verify(
  signature: string | null | undefined,
  bodyBytes: Uint8Array = BODY_BYTES,
  overrides: {
    url?: string;
    currentSigningKey?: string | null;
    nextSigningKey?: string | null;
    nowSeconds?: number;
  } = {},
): boolean {
  return verifyQStashSignature({
    signature,
    body: bodyBytes,
    url: URL_UNDER_TEST,
    currentSigningKey: CURRENT_KEY,
    nextSigningKey: NEXT_KEY,
    nowSeconds: NOW,
    ...overrides,
  });
}

test("accepts a token signed with the current key (padded provider digest)", () => {
  assert.equal(verify(mintToken()), true);
});

test("accepts a token signed with the next key (rotation window)", () => {
  assert.equal(verify(mintToken({ key: NEXT_KEY })), true);
});

test("accepts the unpadded digest spelling the provider SDK compares", () => {
  assert.equal(verify(mintToken({ digestPadding: false })), true);
});

/**
 * Hardcoded fixture in exact provider format: HS256 header, full claim set,
 * and a `body` claim that is URL-safe base64 WITH the trailing `=`
 * padding from Upstash's documented example. Minted once with the dummy
 * current key above over BODY_BYTES at the fixed clock; if the verifier's
 * encoding assumptions drift from the provider's, this literal fails even
 * though the runtime-minted tokens above would still agree with it.
 */
const PROVIDER_FORMAT_FIXTURE =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJVcHN0YXNoIiwic3ViIjoiaHR0cHM6Ly9leGFtcGxlLnRlc3QvYXBpL2Rpc3BhdGNoLXJlZnJlc2giLCJleHAiOjE3MDAwMDAyNDAsIm5iZiI6MTY5OTk5OTk0MCwiaWF0IjoxNjk5OTk5OTQwLCJqdGkiOiJqd3RfZml4dHVyZTQ2ZHVtbXkiLCJib2R5IjoiR1FWRndYQ3VVQW8zbTNNSjZwbnB4Z0ZsZ0tPZVhnTlhyWU83SmUxZ0laVT0ifQ.yqC7T_NaD4Rf7nihzhCNOgFPn3tr1HPCNVBTJdrBeL8";

test("accepts the hardcoded provider-format fixture with padded digest", () => {
  const payloadSegment = PROVIDER_FORMAT_FIXTURE.split(".")[1];
  assert.ok(payloadSegment);
  const claims = JSON.parse(
    Buffer.from(payloadSegment, "base64url").toString("utf8"),
  ) as { body: string };
  // The point of the fixture: the documented digest encoding keeps padding.
  assert.equal(claims.body.length, 44);
  assert.ok(claims.body.endsWith("="));

  assert.equal(verify(PROVIDER_FORMAT_FIXTURE), true);
  // ...but only under the key it was signed with, not the rotation peer.
  assert.equal(
    verify(PROVIDER_FORMAT_FIXTURE, BODY_BYTES, {
      currentSigningKey: NEXT_KEY,
      nextSigningKey: null,
    }),
    false,
  );
});

test("rejects missing and malformed signature credentials", () => {
  const valid = mintToken();
  const [headerPart, payloadPart, signaturePart] = valid.split(".");
  assert.ok(headerPart && payloadPart && signaturePart);

  for (const bad of [
    null,
    undefined,
    "",
    "   ",
    "not-a-jwt",
    "a.b",
    "a.b.c.d",
    `${headerPart}.${payloadPart}`,
    `${headerPart}.${payloadPart}.${signaturePart}=`,
    `${headerPart}.${payloadPart}.${signaturePart.slice(0, -1)}+`,
    `${headerPart}.${payloadPart}. ${signaturePart}`,
    `${headerPart}..${signaturePart}`,
  ] as const) {
    assert.equal(verify(bad), false, `should reject: ${String(bad)}`);
  }
});

test("rejects non-JSON or non-object header and payload segments", () => {
  const claimsBytes = new TextEncoder().encode(JSON.stringify({
    iss: "Upstash",
    sub: URL_UNDER_TEST,
    exp: EXP,
    nbf: IAT,
    iat: IAT,
    jti: "jwt_dummy46unittest",
    body: digestClaim(BODY_BYTES, true),
  }));
  const headerBytes = new TextEncoder().encode(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  );

  // Correctly signed, but the segments are not the promised JSON objects.
  assert.equal(
    verify(signRaw(new TextEncoder().encode("not json"), claimsBytes)),
    false,
  );
  assert.equal(
    verify(signRaw(headerBytes, new TextEncoder().encode("not json"))),
    false,
  );
  assert.equal(
    verify(signRaw(new TextEncoder().encode("[1,2]"), claimsBytes)),
    false,
  );
  assert.equal(
    verify(signRaw(headerBytes, new TextEncoder().encode("[1,2]"))),
    false,
  );
});

test("rejects wrong algorithms and a wrong typ, accepts a missing typ", () => {
  for (const alg of ["none", "HS384", "HS512", "RS256", "hs256", ""]) {
    assert.equal(
      verify(mintToken({ header: { alg, typ: "JWT" } })),
      false,
      `alg=${alg}`,
    );
  }
  assert.equal(
    verify(mintToken({ header: { typ: "JWT" } })),
    false,
    "missing alg",
  );
  assert.equal(
    verify(mintToken({ header: { alg: "HS256", typ: "jwt" } })),
    false,
    "wrong typ",
  );
  assert.equal(
    verify(mintToken({ header: { alg: "HS256" } })),
    true,
    "typ is optional",
  );
});

test("rejects a token signed with the wrong key or a tampered signature", () => {
  assert.equal(verify(mintToken({ key: WRONG_KEY })), false);

  const valid = mintToken();
  const parts = valid.split(".");
  const signaturePart = parts[2];
  assert.ok(signaturePart);
  const at = signaturePart.length - 5;
  const replacement = signaturePart[at] === "A" ? "B" : "A";
  const tampered =
    `${parts[0]}.${parts[1]}.` +
    signaturePart.slice(0, at) +
    replacement +
    signaturePart.slice(at + 1);
  assert.equal(verify(tampered), false);
});

test("rejects when no signing key is configured", () => {
  const token = mintToken();
  assert.equal(
    verify(token, BODY_BYTES, {
      currentSigningKey: null,
      nextSigningKey: null,
    }),
    false,
  );
  assert.equal(
    verify(token, BODY_BYTES, { currentSigningKey: "", nextSigningKey: "" }),
    false,
  );
  // A lone configured key still verifies its own tokens (rotation config
  // completeness is the route's gate, not the verifier's).
  assert.equal(
    verify(mintToken({ key: NEXT_KEY }), BODY_BYTES, {
      currentSigningKey: null,
    }),
    true,
  );
});

test("rejects wrong issuer and wrong destination", () => {
  assert.equal(verify(mintToken({ claims: { iss: "upstash" } })), false);
  assert.equal(verify(mintToken({ claims: { iss: "NotUpstash" } })), false);
  assert.equal(
    verify(
      mintToken({
        claims: { sub: "https://example.test/api/dispatch-refresh-other" },
      }),
    ),
    false,
  );
  assert.equal(
    verify(
      mintToken({
        claims: { sub: "https://example.test/api/dispatch-refresh/" },
      }),
    ),
    false,
    "destination comparison is exact, trailing slash included",
  );
  // The configured destination itself is the trust anchor: the same token
  // is valid only against the URL it was published to.
  assert.equal(
    verify(mintToken(), BODY_BYTES, {
      url: "https://example.test/api/dispatch-refresh-other",
    }),
    false,
  );
});

test("rejects expired and not-yet-valid tokens, accepts the boundaries", () => {
  // One second before expiry: valid. At `exp`: expired (now >= exp).
  assert.equal(verify(mintToken(), BODY_BYTES, { nowSeconds: EXP - 1 }), true);
  assert.equal(verify(mintToken(), BODY_BYTES, { nowSeconds: EXP }), false);
  assert.equal(verify(mintToken(), BODY_BYTES, { nowSeconds: EXP + 1 }), false);

  // At `nbf`: already valid. Before `nbf`: not yet.
  assert.equal(verify(mintToken(), BODY_BYTES, { nowSeconds: IAT }), true);
  assert.equal(verify(mintToken(), BODY_BYTES, { nowSeconds: IAT - 1 }), false);
});

test("rejects an invalid validity interval", () => {
  // nbf after exp: no instant can satisfy the window.
  assert.equal(
    verify(mintToken({ claims: { nbf: EXP + 10, iat: IAT } })),
    false,
  );
  // iat after exp: issued after it expired.
  assert.equal(verify(mintToken({ claims: { iat: EXP + 10 } })), false);
});

test("rejects malformed or missing contract claims", () => {
  for (const omitted of ["iss", "sub", "exp", "nbf", "iat", "jti", "body"]) {
    assert.equal(
      verify(mintToken({ omitClaims: [omitted] })),
      false,
      `missing ${omitted}`,
    );
  }
  for (const claims of [
    { exp: String(EXP) },
    { exp: EXP + 0.5 },
    { nbf: String(IAT) },
    { iat: null },
    { jti: "" },
    { jti: 42 },
    { body: 42 },
    { iss: 42 },
    { sub: 42 },
  ] as const) {
    assert.equal(
      verify(mintToken({ claims })),
      false,
      `malformed claims: ${JSON.stringify(claims)}`,
    );
  }
});

test("rejects malformed body-digest claims", () => {
  const shortDigest = Buffer.from("0123456789").toString("base64url"); // 10 bytes
  for (const digestClaimOverride of [
    "",
    "not base64url at all!",
    "abc+/def==", // standard (non-URL-safe) alphabet
    shortDigest,
    // 43-char digest with a double padding suffix is not a canonical form.
    `${digestClaim(BODY_BYTES, false)}==`,
    // Digest of a different body.
    digestClaim(new TextEncoder().encode("{}"), true),
  ] as const) {
    assert.equal(
      verify(mintToken({ digestClaimOverride })),
      false,
      `digest claim: ${digestClaimOverride}`,
    );
  }
});

test("binds the signature to the exact raw bytes", () => {
  const token = mintToken();

  // One changed byte (gameweek 12 -> 13) breaks the digest.
  const changed = new TextEncoder().encode(
    BODY_TEXT.replace('"gameweek":12', '"gameweek":13'),
  );
  assert.equal(verify(token, changed), false);

  // Whitespace-only changes break it too: the signed bytes are the raw bytes.
  const respaced = new TextEncoder().encode(` ${BODY_TEXT} `);
  assert.equal(verify(token, respaced), false);
});

test("accepts non-ASCII and whitespace-bearing bodies byte-for-byte", () => {
  const bodyBytes = new TextEncoder().encode(
    '{\n  "note": "Manchester United — æøå",\n  "gameweek": 12\n}',
  );
  const token = mintToken({ bodyBytes });

  assert.equal(verify(token, bodyBytes), true);
  // The same JSON re-serialised (no indentation, no non-ASCII as-is) fails.
  const reserialised = new TextEncoder().encode(
    JSON.stringify(JSON.parse(new TextDecoder().decode(bodyBytes))),
  );
  assert.equal(verify(token, reserialised), false);
});

test("defaults to the wall clock when no fixed clock is supplied", () => {
  const token = mintToken();
  const originalNow = Date.now;
  try {
    Date.now = () => NOW * 1000;
    assert.equal(
      verifyQStashSignature({
        signature: token,
        body: BODY_BYTES,
        url: URL_UNDER_TEST,
        currentSigningKey: CURRENT_KEY,
        nextSigningKey: NEXT_KEY,
      }),
      true,
    );
    Date.now = () => (EXP + 60) * 1000;
    assert.equal(
      verifyQStashSignature({
        signature: token,
        body: BODY_BYTES,
        url: URL_UNDER_TEST,
        currentSigningKey: CURRENT_KEY,
        nextSigningKey: NEXT_KEY,
      }),
      false,
    );
  } finally {
    Date.now = originalNow;
  }
});

test("accepts a token built segment by segment without the mint helper", () => {
  // Guard against helper drift: a token assembled without the mint helper
  // (raw segments + HMAC over the joined signing input) verifies.
  const headerPart = jsonSegment({ alg: "HS256", typ: "JWT" });
  const payloadPart = jsonSegment({
    iss: "Upstash",
    sub: URL_UNDER_TEST,
    exp: EXP,
    nbf: IAT,
    iat: IAT,
    jti: "jwt_manual00000001",
    body: digestClaim(BODY_BYTES, true),
  });
  const signingInput = `${headerPart}.${payloadPart}`;
  const signaturePart = segment(
    createHmac("sha256", Buffer.from(NEXT_KEY, "utf8"))
      .update(signingInput, "ascii")
      .digest(),
  );
  assert.equal(verify(`${signingInput}.${signaturePart}`), true);
});
