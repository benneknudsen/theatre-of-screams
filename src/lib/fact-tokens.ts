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
 * Currency, signed, percentage and decimal forms are recognised as one token.
 */
const NUMERIC_TOKEN =
  /(?<![\p{L}\p{N}])(?:£\d+(?:[.,]\d+)*M?|−\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*(?:%|M)?(?:–\d+(?:[.,]\d+)*)?)(?![\p{L}\p{N}])/gu;

export function splitFactNumbers(fact: string): FactToken[] {
  const tokens: FactToken[] = [];
  let cursor = 0;

  for (const match of fact.matchAll(NUMERIC_TOKEN)) {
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
