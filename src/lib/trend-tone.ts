export type TrendMetric =
  | "relegation-probability"
  | "current-position"
  | "required-pace";

export type TrendDirection = "up" | "down" | "flat";

export type TrendTone = "positive" | "negative" | "neutral";

export function trendTone(
  metric: TrendMetric,
  direction: TrendDirection,
): TrendTone {
  if (direction === "flat") {
    return "neutral";
  }

  switch (metric) {
    case "relegation-probability":
    case "required-pace":
      return direction === "up" ? "negative" : "positive";
    case "current-position":
      return direction === "up" ? "positive" : "negative";
  }
}
