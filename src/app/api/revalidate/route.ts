import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import {
  getLiveSnapshotInput,
  type DataSource,
} from "@/lib/api/premier-league";
import {
  buildSnapshotData,
  transformSnapshotData,
} from "@/lib/data-transformer";
import type { SnapshotData } from "@/types/snapshot";

const POST_COVENTRY_ANNOUNCEMENT =
  "Post-Coventry present-day scenario displayed. A 3–1 win over Coventry City lifts Manchester United to 17th place with 11 points.";

async function extractSecret(request: NextRequest): Promise<string | null> {
  const querySecret = request.nextUrl.searchParams.get("secret");
  if (querySecret) {
    return querySecret;
  }

  const headerSecret =
    request.headers.get("x-revalidate-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (headerSecret) {
    return headerSecret;
  }

  try {
    const body: unknown = await request.json();
    if (body !== null && typeof body === "object" && "secret" in body) {
      const value = (body as { secret?: unknown }).secret;
      if (typeof value === "string") {
        return value;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function isValidSecret(provided: string | null): boolean {
  const expected = process.env.REVALIDATE_SECRET;
  return (
    typeof expected === "string" &&
    expected.length > 0 &&
    provided === expected
  );
}

export async function POST(request: NextRequest) {
  const secret = await extractSecret(request);

  if (!isValidSecret(secret)) {
    return NextResponse.json(
      { revalidated: false, message: "Invalid or missing secret" },
      { status: 401 },
    );
  }

  let source: DataSource = "snapshot";
  let snapshot: SnapshotData;
  const announcement = POST_COVENTRY_ANNOUNCEMENT;

  try {
    const input = await getLiveSnapshotInput();
    source = input.source;
    snapshot = transformSnapshotData(
      { standings: input.standings, results: input.results },
      source,
    ).post_coventry;
  } catch {
    source = "snapshot";
    snapshot = buildSnapshotData().post_coventry;
  }

  revalidatePath("/");

  return NextResponse.json(
    {
      revalidated: true,
      now: Date.now(),
      source,
      announcement,
      snapshot,
    },
    { status: 200 },
  );
}
