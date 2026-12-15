/**
 * Bounded at-most-once attempt claim for scheduled refresh dispatches.
 *
 * Upstash Redis REST contract:
 * - SET ... NX EX: https://upstash.com/docs/redis/commands/string/set
 * - REST transport: https://upstash.com/docs/redis/features/restapi
 *
 * Only the schedule identity (eventKey + canonical targetIso) and a fixed
 * marker are stored. Request bodies, signatures and bearer tokens never
 * enter the stored key or value. The destination URL and deployment
 * namespace are supplied by trusted configuration, never request data.
 */
export const CLAIM_TTL_SECONDS = 86_400;
export const CLAIM_TIMEOUT_MS = 10_000;

export type DispatchClaimResult =
  | { outcome: "claimed" }
  | { outcome: "duplicate" }
  | { outcome: "config-error" }
  | { outcome: "transport-error" }
  | { outcome: "timeout" }
  | { outcome: "http-error"; httpStatus: number }
  | { outcome: "protocol-error" };

export type DispatchClaimInput = {
  eventKey: string;
  targetIso: string;
  redisUrl?: string | null;
  redisToken?: string | null;
  namespace?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export function canonicalTargetIso(value: string): string | null {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function dispatchClaimKey(
  namespace: string,
  eventKey: string,
  canonicalIso: string,
): string {
  return `tos:dispatch-refresh:v1:${encodeURIComponent(namespace)}:${encodeURIComponent(eventKey)}:${encodeURIComponent(canonicalIso)}`;
}

function errorName(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const name = (error as { name?: unknown }).name;
  return typeof name === "string" ? name : null;
}

function validConfig(input: DispatchClaimInput): {
  url: string;
  token: string;
  namespace: string;
} | null {
  const url = input.redisUrl;
  const token = input.redisToken;
  const namespace = input.namespace;
  if (
    typeof url !== "string" ||
    typeof token !== "string" ||
    typeof namespace !== "string" ||
    url.trim().length === 0 ||
    token.trim().length === 0 ||
    namespace.trim().length === 0
  ) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  return {
    url: url.replace(/\/+$/, ""),
    token,
    namespace,
  };
}

export async function claimDispatchAttempt(
  input: DispatchClaimInput,
): Promise<DispatchClaimResult> {
  const config = validConfig(input);
  if (!config) return { outcome: "config-error" };

  const fetchImpl = input.fetchImpl ?? fetch;
  const key = dispatchClaimKey(config.namespace, input.eventKey, input.targetIso);
  const timeoutMs = input.timeoutMs ?? CLAIM_TIMEOUT_MS;

  let response: Response;
  try {
    response = await fetchImpl(config.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        "SET",
        key,
        "1",
        "NX",
        "EX",
        CLAIM_TTL_SECONDS,
      ]),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const name = errorName(error);
    if (name === "TimeoutError" || name === "AbortError") {
      return { outcome: "timeout" };
    }
    return { outcome: "transport-error" };
  }

  if (!response.ok) {
    return { outcome: "http-error", httpStatus: response.status };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { outcome: "protocol-error" };
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    !("result" in payload)
  ) {
    return { outcome: "protocol-error" };
  }

  const result = (payload as { result: unknown }).result;
  if (result === "OK") return { outcome: "claimed" };
  if (result === null) return { outcome: "duplicate" };
  return { outcome: "protocol-error" };
}
