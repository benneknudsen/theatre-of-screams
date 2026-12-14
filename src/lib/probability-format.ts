/**
 * The one-decimal formatting every probability surface shares. Kept in a
 * leaf module with no data imports so the `node --test` suites can use it
 * without resolving the `@/` alias `simulation.ts` needs for its JSON.
 */

/** Round to one decimal: 37.75 → 37.8. */
export function roundProbability(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The same one-decimal value without `%`, for copy templates that carry their own. */
export function formatProbabilityValue(value: number): string {
  return roundProbability(value).toFixed(1);
}

/** 37.75 → "37.8%": always one decimal, even for a whole number. */
export function formatProbability(value: number): string {
  return `${formatProbabilityValue(value)}%`;
}

/** A probability change in percentage points, e.g. `0.1 pp`. */
export function formatProbabilityPoints(delta: number): string {
  return `${formatProbabilityValue(Math.abs(delta))} pp`;
}

/**
 * A published reference probability as published: one decimal, with a
 * trailing ".0" dropped (39.4 → "39.4%", 48 → "48%", 39.0 → "39%").
 */
export function formatPublishedProbability(value: number): string {
  const formatted = formatProbabilityValue(value);
  return `${formatted.endsWith(".0") ? formatted.slice(0, -2) : formatted}%`;
}
