/**
 * Audited FY2025 balance-sheet figures, in £M, from Manchester United plc's
 * Form 20-F for the year ended 30 June 2025. The sentence that cites them on
 * the page is `finance.debtBody` in `docs/design/copy.en.json`: "Audited
 * figures from Manchester United plc's Form 20-F for the year ended 30 June
 * 2025: {{grossBorrowingsDecimal}} gross borrowings, {{netDebtDecimal}} net
 * debt, {{transferInstallmentsDecimal}} payable for player registrations and
 * associated acquisition costs and {{contingentDecimal}} of contingent transfer
 * liabilities.", with `finance.sourceNote` naming the same filing. Kept in a
 * leaf module (like `probability-format.ts`) so surfaces and the
 * `node --test` suites can use it without resolving the `@/` alias.
 */
export const AUDITED_FY2025_FIGURES_MILLIONS = {
  /** £637.0M gross borrowings — `{{grossBorrowingsDecimal}}` in `debtBody`. */
  grossBorrowings: 637.0,
  /** £550.9M net debt — `{{netDebtDecimal}}` in `debtBody`. */
  netDebt: 550.9,
  /**
   * £447.1M in transfer fees and associated player-registration acquisition costs —
   * `{{transferInstallmentsDecimal}}` in `debtBody`.
   */
  transferInstalments: 447.1,
  /** £135.8M contingent transfer liabilities — `{{contingentDecimal}}` in `debtBody`. */
  contingentLiabilities: 135.8,
} as const;

/** A £M amount as one-decimal £B: 1084.1 → "£1.1B". */
export function formatMillionsAsBillions(millions: number): string {
  return `£${(millions / 1000).toFixed(1)}B`;
}

/**
 * The gross debt burden headline: gross borrowings plus registration
 * payables — not net debt. 637.0 + 447.1 = 1084.1 → "£1.1B".
 */
export function formatGrossDebtBurden(
  grossBorrowings: number,
  transferInstalments: number,
): string {
  return formatMillionsAsBillions(grossBorrowings + transferInstalments);
}
