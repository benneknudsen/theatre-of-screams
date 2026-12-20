/**
 * Fetch a JSON payload with bounded retries on transient feed failures.
 *
 * The Premier League feed intermittently answers 401 to GitHub runners, so a
 * single failed request must not kill the daily refresh schedule. Network
 * errors and HTTP 401/403/408/429/5xx are retried with exponential backoff;
 * other non-OK statuses fail at once. `fetchImpl` and `sleep` are injectable
 * so tests stay offline and never wait in real time.
 */

const DEFAULT_ATTEMPTS = 4;
const BASE_DELAY_MS = 2000;
const TRANSIENT_STATUSES = new Set([401, 403, 408, 429]);

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isTransientStatus(status) {
  return TRANSIENT_STATUSES.has(status) || (status >= 500 && status <= 599);
}

export async function fetchJsonWithRetry(
  url,
  {
    fetchImpl = fetch,
    sleep = defaultSleep,
    attempts = DEFAULT_ATTEMPTS,
    baseDelayMs = BASE_DELAY_MS,
    requestName = "Request",
    init,
    validate,
  } = {},
) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      lastError = error;
    }

    if (response) {
      if (response.ok) {
        const payload = await response.json();
        if (validate) validate(payload);
        return payload;
      }

      const statusError = new Error(
        `${requestName} request failed: ${response.status}`,
      );
      statusError.status = response.status;

      if (!isTransientStatus(response.status)) throw statusError;

      lastError = statusError;
    }

    if (attempt === attempts) break;
    await sleep(baseDelayMs * 2 ** (attempt - 1));
  }

  throw lastError;
}
