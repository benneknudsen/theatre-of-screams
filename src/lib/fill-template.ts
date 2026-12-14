/**
 * Replace every `{{key}}` in a template with its fact value. Throws on an
 * unknown key, and on a placeholder that is left unfilled (malformed or
 * empty), so a template can never reach the page half-resolved.
 *
 * Lives in its own leaf module (no imports) so `principal-losses.ts` can
 * fill its category copy without importing `copy-facts.ts`, keeping the
 * scenario-totals module a leaf that `season-facts.ts` may import (#23).
 * `copy-facts.ts` re-exports it for existing callers.
 */
export function fillTemplate(
  template: string,
  facts: Record<string, string>,
): string {
  const result = template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    if (!(key in facts) || facts[key] === undefined) {
      throw new Error(`Unknown template placeholder: {{${key}}}`);
    }
    return facts[key];
  });

  if (result.includes("{{") || result.includes("}}")) {
    throw new Error(`Unfilled template placeholder in: ${template}`);
  }

  return result;
}
