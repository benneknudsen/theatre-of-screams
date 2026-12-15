import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import {
  canonicalTargetIso,
  claimDispatchAttempt,
} from "../../../lib/dispatch-claim.ts";
import { verifyQStashSignature } from "../../../lib/qstash-signature.ts";

const REPOSITORY = "benneknudsen/theatre-of-screams";
const DISPATCH_EVENT = "matchday-refresh";
const OUTBOUND_TIMEOUT_MS = 10_000;

const PayloadSchema = z.object({
  eventKey: z.string().min(1).max(64),
  type: z.enum(["united_end", "round_end", "united_and_round_end"]),
  gameweek: z.number().int().min(1).max(38),
  fixtureIds: z.array(z.number().int().positive()).max(10),
  targetIso: z.string().min(1).max(40),
});

/**
 * Constant-time comparison. `timingSafeEqual` throws when the buffers differ
 * in length, so a mismatched token still does the work before failing.
 */
function safeEqual(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");

  if (providedBuffer.length !== expectedBuffer.length) {
    timingSafeEqual(providedBuffer, providedBuffer);
    return false;
  }

  return timingSafeEqual(providedBuffer, expectedBuffer);
}

function bearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;

  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

function errorResponse(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = (error as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

export async function POST(request: NextRequest) {
  const secret = process.env.DISPATCH_SECRET;
  const githubToken = process.env.GITHUB_DISPATCH_TOKEN;
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  // The exact published destination, from configuration only — never from
  // the request Host or forwarding headers.
  const webhookUrl = process.env.DISPATCH_WEBHOOK_URL;

  if (
    !secret ||
    !githubToken ||
    !currentSigningKey ||
    !nextSigningKey ||
    !webhookUrl
  ) {
    return errorResponse("Server misconfigured", 500);
  }

  const provided = bearerToken(request);
  if (provided === null || !safeEqual(provided, secret)) {
    return errorResponse("Unauthorized", 401);
  }

  let rawBody: Uint8Array;
  try {
    rawBody = new Uint8Array(await request.arrayBuffer());
  } catch {
    return errorResponse("Invalid payload", 400);
  }

  // Authenticate the delivery against the unmodified raw bytes before any
  // decoding: re-serialising a parsed body could change the signed bytes.
  const signatureValid = verifyQStashSignature({
    signature: request.headers.get("upstash-signature"),
    body: rawBody,
    url: webhookUrl,
    currentSigningKey,
    nextSigningKey,
  });
  if (!signatureValid) {
    return errorResponse("Unauthorized", 401);
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    return errorResponse("Invalid payload", 400);
  }

  const parsed = PayloadSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid payload", 400);
  }

  const targetIso = canonicalTargetIso(parsed.data.targetIso);
  if (targetIso === null) {
    return errorResponse("Invalid payload", 400);
  }

  const claim = await claimDispatchAttempt({
    eventKey: parsed.data.eventKey,
    targetIso,
    redisUrl: process.env.UPSTASH_REDIS_REST_URL,
    redisToken: process.env.UPSTASH_REDIS_REST_TOKEN,
    namespace: process.env.DISPATCH_CLAIM_NAMESPACE,
  });

  switch (claim.outcome) {
    case "claimed":
      break;
    case "duplicate":
      return NextResponse.json(
        { ok: true, deduplicated: true },
        { status: 200 },
      );
    case "config-error":
      return errorResponse("Server misconfigured", 500);
    case "timeout":
      return errorResponse("Claim timed out", 504);
    case "transport-error":
    case "http-error":
    case "protocol-error":
      return errorResponse("Claim unavailable", 502);
  }

  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${REPOSITORY}/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${githubToken}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "theatre-of-screams-dispatcher/1.0",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          event_type: DISPATCH_EVENT,
          client_payload: parsed.data,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
      },
    );
  } catch (error) {
    if (isTimeoutError(error)) {
      return errorResponse("Dispatch timed out", 504);
    }
    return errorResponse("Dispatch failed", 502);
  }

  if (!response.ok) {
    // Status only: the GitHub body and our headers carry the token.
    return NextResponse.json(
      { ok: false, status: response.status },
      { status: 502 },
    );
  }

  return NextResponse.json(
    { ok: true, dispatched: parsed.data.eventKey },
    { status: 202 },
  );
}
