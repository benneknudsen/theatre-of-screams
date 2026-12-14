import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Minimal Upstash QStash signature verification (HS256 JWT), implemented
 * from the provider contract instead of adding the SDK as a dependency:
 *
 * - Verification contract: https://upstash.com/docs/qstash/howto/signature
 * - Claims: https://upstash.com/docs/qstash/features/security
 *
 * The verifier is a pure function of the raw request bytes, the configured
 * published destination and the signing keys. It returns only a boolean and
 * never logs credential material. The destination is supplied by the caller
 * from configuration; it is never derived from request headers.
 */
export type QStashVerificationInput = {
  /** Value of the `Upstash-Signature` header, or null/undefined if absent. */
  signature: string | null | undefined;
  /** Exact raw request body bytes, before any decoding or parsing. */
  body: Uint8Array;
  /** Configured URL the message was published to; must equal `sub`. */
  url: string;
  currentSigningKey?: string | null;
  nextSigningKey?: string | null;
  /** Seconds since the epoch; defaults to the wall clock. Tests pin this. */
  nowSeconds?: number;
};

const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+$/;
const BASE64URL_BODY_DIGEST = /^[A-Za-z0-9_-]+=?$/;

/** SHA-256 digests are 32 bytes: 43 base64url chars, one `=` when padded. */
const SHA256_DIGEST_BYTES = 32;
const SHA256_DIGEST_BASE64URL_CHARS = 43;

/**
 * Constant-time comparison for fixed-size cryptographic values. A length
 * mismatch still runs `timingSafeEqual` (on the buffer against itself)
 * before failing, so rejection timing does not reveal the expected length.
 */
function safeEqualBytes(provided: Uint8Array, expected: Uint8Array): boolean {
  if (provided.length !== expected.length) {
    timingSafeEqual(provided, provided);
    return false;
  }
  return timingSafeEqual(provided, expected);
}

function decodeBase64UrlSegment(segment: string): Buffer | null {
  if (!BASE64URL_SEGMENT.test(segment) || segment.length % 4 === 1) {
    return null;
  }
  return Buffer.from(segment, "base64url");
}

/**
 * Decode the `body` claim: a URL-safe base64 SHA-256 digest. The provider
 * example carries base64 padding, while its SDK compares unpadded forms,
 * so both the padded (44 chars, one `=`) and unpadded (43 chars) spellings
 * of a 32-byte digest are accepted — anything else is rejected.
 */
function decodeBodyDigest(claim: string): Buffer | null {
  if (!BASE64URL_BODY_DIGEST.test(claim)) {
    return null;
  }
  const unpadded = claim.replace(/=+$/, "");
  if (unpadded.length !== SHA256_DIGEST_BASE64URL_CHARS) {
    return null;
  }
  const decoded = Buffer.from(unpadded, "base64url");
  return decoded.length === SHA256_DIGEST_BYTES ? decoded : null;
}

function parseJsonObject(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null;
    }
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isIntegerNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

/**
 * Verify an `Upstash-Signature` JWT against the raw body bytes.
 *
 * Order matters: the HMAC is verified before any claim is trusted; only
 * then are issuer, destination, validity window and the body digest
 * checked. Both the current and next signing keys are tried without
 * short-circuiting, and every cryptographic comparison is constant-time.
 */
export function verifyQStashSignature(input: QStashVerificationInput): boolean {
  const signature = input.signature?.trim();
  if (!signature || !input.url) {
    return false;
  }

  const parts = signature.split(".");
  if (parts.length !== 3) {
    return false;
  }
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) {
    return false;
  }

  const headerBytes = decodeBase64UrlSegment(headerPart);
  const payloadBytes = decodeBase64UrlSegment(payloadPart);
  const signatureBytes = decodeBase64UrlSegment(signaturePart);
  if (!headerBytes || !payloadBytes || !signatureBytes) {
    return false;
  }

  const header = parseJsonObject(headerBytes);
  if (!header || header.alg !== "HS256") {
    return false;
  }
  if (header.typ !== undefined && header.typ !== "JWT") {
    return false;
  }

  const keys = [input.currentSigningKey, input.nextSigningKey].filter(
    (key): key is string => typeof key === "string" && key.length > 0,
  );
  if (keys.length === 0) {
    return false;
  }

  const signingInput = `${headerPart}.${payloadPart}`;
  let signatureValid = false;
  for (const key of keys) {
    const expected = createHmac("sha256", Buffer.from(key, "utf8"))
      .update(signingInput, "ascii")
      .digest();
    if (safeEqualBytes(signatureBytes, expected)) {
      signatureValid = true;
    }
  }
  if (!signatureValid) {
    return false;
  }

  const claims = parseJsonObject(payloadBytes);
  if (!claims) {
    return false;
  }

  const { iss, sub, exp, nbf, iat, jti, body } = claims;
  if (iss !== "Upstash" || sub !== input.url) {
    return false;
  }
  if (
    !isIntegerNumber(exp) ||
    !isIntegerNumber(nbf) ||
    !isIntegerNumber(iat) ||
    typeof jti !== "string" ||
    jti.length === 0 ||
    typeof body !== "string"
  ) {
    return false;
  }
  // The validity interval itself must be sane before the clock is consulted.
  if (nbf > exp || iat > exp) {
    return false;
  }

  const now = input.nowSeconds ?? Date.now() / 1000;
  if (!Number.isFinite(now) || now < nbf || now >= exp) {
    return false;
  }

  const claimedDigest = decodeBodyDigest(body);
  if (!claimedDigest) {
    return false;
  }
  const actualDigest = createHash("sha256").update(input.body).digest();
  return safeEqualBytes(claimedDigest, actualDigest);
}
