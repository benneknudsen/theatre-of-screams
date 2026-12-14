import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * No fixture suite may pin today's committed data: after the next finished
 * match the gate would go red for a value, not for a bug. A test file fails
 * here when it value-imports the live `status` or `simulation`
 * binding (with or without a `.ts` extension, relative or through the `@/`
 * alias), any `../data/*.json` file, reads `src/data` through
 * `readFileSync(`, or calls a live-derived helper: `buildSnapshotData`,
 * `transformSnapshotData(`, or `modelProse(` — the empty-args form binds the
 * live simulation and status through its defaults. URL-constructed reads
 * (`readFileSync(new URL(`), any `../data/` path, and a bare `"./status"` /
 * `"./simulation"` specifier outside a `readFileSync` context are likewise
 * pins: they let a committed-data path or a re-export through a helper module
 * slip past the import shapes above.
 *
 * Type-only imports are erased and cannot pin a value, so they are stripped
 * before scanning. The allowlist is the form/arithmetic scans whose whole
 * job is to read the committed files. `manager-record.test.ts`
 * is allowlisted because it imports the live `status` only to compare
 * derived numbers — the manager matches/points/conceded each snapshot
 * derives from the generator's first gameweek in charge and from its own
 * last-five window, and the current snapshot extending the previous one by
 * its latest match — never pinning a specific matchday value; its
 * benchmark cases use explicit records. `model-facts.test.ts` is exempt
 * from the `modelProse(` call check only: it is the unit test for that
 * function and always passes explicit fixture arguments, never the live
 * defaults. Every entry below names why that file, and only that file, may
 * touch the live binding or the committed files.
 */
const ALLOWLIST = new Set([
  // Invariants on the committed status/simulation by design: it imports
  // both live bindings and calls the live-derived helpers, but asserts
  // only relationships (records adding up, copies agreeing, gaps derived
  // from the table) that hold at any matchday.
  "season-invariants.test.ts",
  // Text scan for forbidden legacy mode names across src and both copy
  // files; it reads source text, never a live data value.
  "legacy-mode-names.test.ts",
  // Text scan for editorial match-fact literals in src and both copy
  // files; it reads source and copy text, never a live data value.
  "no-editorial-facts.test.ts",
  // This file: it scans the test sources as text for the very patterns it
  // forbids, so its own source contains them by construction.
  "live-data-pins.test.ts",
  // Imports the live `status` only to compare derived numbers (manager
  // derivation against the generator and each snapshot's last five);
  // benchmark cases use explicit records. See above.
  "manager-record.test.ts",
  // Reads the page source through readFileSync(new URL(...)) to check the
  // colophon mounts; it reads no committed data file.
  "colophon.test.ts",
  // Invariants on the committed history by design (#37): it imports the
  // live status and simulation bindings and the history file, but asserts
  // only stage-invariant relationships — the history stage equals the
  // status gameweek, the current line equals the status line, every
  // aggregate recomputes from the season tables — plus synthetic
  // fixtures for the selection logic, and a single documented REFERENCE
  // PIN on stage-invariant committed facts (the window labels and one
  // completed season's final table) that a finished matchday cannot
  // move and that fails only when the window itself rolls. No assertion
  // pins the stage, a points total at the stage, or a club's position
  // at the stage (F2).
  "history.test.ts",
]);

const ROOT = new URL("../../", import.meta.url);
const SRC = ROOT.pathname + "src";

function collectTests(dir: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTests(path));
    } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      files.push(path);
    }
  }

  return files;
}

/** Import statements with their bindings, type-only statements removed. */
function valueImports(source: string): string[] {
  const withoutTypes = source.replace(
    /import\s+type\s+[\s\S]*?from\s*["'][^"']+["'];?/g,
    "",
  );
  const imports: string[] = [];
  const pattern = /import\s+([\s\S]*?)\s+from\s*["']([^"']+)["']/g;

  for (const match of withoutTypes.matchAll(pattern)) {
    imports.push(`${match[1].trim()} from "${match[2]}"`);
  }

  return imports;
}

function pinViolations(file: string, source: string): string[] {
  const violations: string[] = [];
  const fileName = file.split("/").at(-1) ?? file;

  for (const statement of valueImports(source)) {
    const modulePath = statement.match(/from "([^"]+)"/)?.[1] ?? "";
    const bindings = statement.slice(0, statement.indexOf(" from "));
    const liveBinding = (name: string) =>
      new RegExp(`(?:^|/)${name}(?:\\.test)?(?:\\.ts)?$`).test(modulePath) &&
      (new RegExp(`\\b${name}\\b`).test(bindings) ||
        bindings.startsWith("*") ||
        !bindings.startsWith("{"));

    if (liveBinding("status")) {
      violations.push(`${file}: imports the live status binding (${statement})`);
    }
    if (/(?:^|\/)simulation(?:\.ts)?$/.test(modulePath)) {
      violations.push(`${file}: imports live simulation data (${statement})`);
    }
    if (/data\/[^"]+\.json$/.test(modulePath)) {
      violations.push(`${file}: imports committed data (${statement})`);
    }
  }

  if (/\bbuildSnapshotData\b/.test(source)) {
    violations.push(`${file}: uses buildSnapshotData (live-derived snapshots)`);
  }
  if (/\btransformSnapshotData\s*\(/.test(source)) {
    violations.push(
      `${file}: calls transformSnapshotData (live-derived snapshots)`,
    );
  }
  if (/\bmodelProse\s*\(\s*\)/.test(source)) {
    violations.push(
      `${file}: calls modelProse() with live default arguments`,
    );
  } else if (
    fileName !== "model-facts.test.ts" &&
    /\bmodelProse\s*\(/.test(source)
  ) {
    violations.push(`${file}: calls modelProse (live-derived prose)`);
  }
  if (/readFileSync\s*\([^)]*src\/data/.test(source)) {
    violations.push(`${file}: reads committed data through readFileSync`);
  }
  if (/readFileSync\s*\(\s*new URL\s*\(/.test(source)) {
    violations.push(
      `${file}: reads a file through readFileSync(new URL(...)) (URL-constructed path)`,
    );
  }
  if (source.includes("../data/")) {
    violations.push(`${file}: references a ../data/ path`);
  }
  for (const quoted of [
    '"./status"',
    "'./status'",
    '"./simulation"',
    "'./simulation'",
  ]) {
    for (const line of source.split("\n")) {
      if (line.includes(quoted) && !line.includes("readFileSync")) {
        violations.push(
          `${file}: references ${quoted} outside a readFileSync context`,
        );
      }
    }
  }

  return violations;
}

test("no test file pins live data outside the allowlist", () => {
  const violations: string[] = [];

  for (const file of collectTests(SRC)) {
    const name = file.split("/").at(-1) ?? file;
    if (ALLOWLIST.has(name)) continue;

    violations.push(...pinViolations(file, readFileSync(file, "utf8")));
  }

  assert.deepEqual(
    violations,
    [],
    `${violations.length} live-data pin(s) found:\n${violations.join("\n")}`,
  );
});
