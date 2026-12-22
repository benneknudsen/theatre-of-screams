import type { AbyssScenario, LossCategory } from "./principal-losses.ts";

/**
 * The category with the largest absolute loss in a scenario. Ties keep the
 * first category in the displayed order.
 */
export function largestLossId(
  categories: readonly LossCategory[],
  scenario: AbyssScenario,
): string {
  const first = categories[0];

  if (!first) {
    return "";
  }

  let largest = first;

  for (const category of categories) {
    if (
      Math.abs(category.values[scenario]) >
      Math.abs(largest.values[scenario])
    ) {
      largest = category;
    }
  }

  return largest.id;
}
