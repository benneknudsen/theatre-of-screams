import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

const REPOSITORY = "benneknudsen/theatre-of-screams";
const DISPATCH_EVENT = "matchday-refresh";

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

export async function POST(request: NextRequest) {
  const secret = process.env.DISPATCH_SECRET;
  const githubToken = process.env.GITHUB_DISPATCH_TOKEN;

  if (!secret || !githubToken) {
    return NextResponse.json(
      { ok: false, error: "Server misconfigured" },
      { status: 500 },
    );
  }

  const provided = bearerToken(request);
  if (provided === null || !safeEqual(provided, secret)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid payload" },
      { status: 400 },
    );
  }

  const parsed = PayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid payload" },
      { status: 400 },
    );
  }

  const response = await fetch(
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
    },
  );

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
