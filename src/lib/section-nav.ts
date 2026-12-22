export type SectionNavEntry = {
  readonly id: string;
  readonly index: string;
  readonly label: string;
};

export const SECTION_NAV = [
  { id: "section-collapse", index: "01", label: "The Collapse" },
  { id: "section-radar", index: "02", label: "Crisis Radar" },
  { id: "section-abyss", index: "03", label: "The Abyss" },
  { id: "section-table", index: "04", label: "The Drop Zone" },
  { id: "section-screams", index: "05", label: "Stats & records" },
] as const;

/**
 * Pick the last section whose top has crossed the reading line, or the
 * first section when none has. A missing element (null top) is skipped.
 */
export function resolveActiveSection(
  entries: readonly SectionNavEntry[],
  tops: readonly (number | null)[],
  readingLine: number,
): SectionNavEntry {
  let active = entries[0];

  for (let index = 0; index < entries.length; index += 1) {
    const top = tops[index];

    if (top !== null && top !== undefined && top <= readingLine) {
      active = entries[index];
    }
  }

  return active;
}
