/**
 * Splits an archive fact into prose and numeric tokens so the component can
 * emphasise the numbers without touching the source sentences. Rejoining the
 * token text always reproduces the input byte for byte.
 */
export type FactToken = {
  text: string;
  numeric: boolean;
};

/**
 * Word boundaries on both sides keep numbers inside identifiers (`post_…`)
 * untouched, while the range clause keeps a scoreline such as `3–1` together.
 * Currency, signed, percentage, decimal and English-ordinal forms are
 * recognised as one token, so `finished 3rd` highlights exactly like the
 * Danish `3. pladsen` (F6).
 *
 * A season name (`2019/20`) is one name, not two fact numbers: the season
 * alternative matches first and stays in the prose, so the slash and both
 * parts render as ordinary text. Only the four-digit slash form is a
 * season — a fraction such as `1/2` keeps its numbers highlighted.
 */
// Group 1 is a season name, group 2 a fact number (positional, not named:
// the tsconfig target predates named capturing groups).
const TOKEN =
  /(?<![\p{L}\p{N}])(?:(\d{4}\/(?:\d{2}|\d{4}))|(£\d+(?:[.,]\d+)*M?|−\d+(?:[.,]\d+)*|\d+(?:st|nd|rd|th)|\d+(?:[.,]\d+)*(?:%|M)?(?:–\d+(?:[.,]\d+)*)?))(?![\p{L}\p{N}])/gu;

export function splitFactNumbers(fact: string): FactToken[] {
  const tokens: FactToken[] = [];
  let cursor = 0;

  for (const match of fact.matchAll(TOKEN)) {
    // A season name stays part of the surrounding prose token: neither
    // flush it here nor move the cursor past it.
    if (match[1] !== undefined) continue;

    const index = match.index ?? 0;

    if (index > cursor) {
      tokens.push({ text: fact.slice(cursor, index), numeric: false });
    }

    tokens.push({ text: match[0], numeric: true });
    cursor = index + match[0].length;
  }

  if (cursor < fact.length) {
    tokens.push({ text: fact.slice(cursor), numeric: false });
  }

  return tokens;
}
