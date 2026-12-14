import assert from "node:assert/strict";
import test from "node:test";

import {
  AUDITED_FY2025_FIGURES_MILLIONS,
  formatGrossDebtBurden,
  formatMillionsAsBillions,
} from "./finance-audit.ts";

test("the audited FY2025 figures are the Form 20-F amounts in £M", () => {
  assert.deepEqual(AUDITED_FY2025_FIGURES_MILLIONS, {
    grossBorrowings: 637.0,
    netDebt: 550.9,
    transferInstalments: 447.1,
    contingentLiabilities: 135.8,
  });
});

test("formatMillionsAsBillions renders one decimal in £B", () => {
  assert.equal(formatMillionsAsBillions(1084.1), "£1.1B");
  assert.equal(formatMillionsAsBillions(637.0), "£0.6B");
});

test("formatGrossDebtBurden sums gross borrowings and transfer instalments (issue #24)", () => {
  assert.equal(
    formatGrossDebtBurden(
      AUDITED_FY2025_FIGURES_MILLIONS.grossBorrowings,
      AUDITED_FY2025_FIGURES_MILLIONS.transferInstalments,
    ),
    "£1.1B",
  );
  // A different input proves the headline is computed, not pinned:
  // 637.0 + 0 instalments renders £0.6B, not the audited £1.1B.
  assert.equal(formatGrossDebtBurden(637.0, 0), "£0.6B");
});

