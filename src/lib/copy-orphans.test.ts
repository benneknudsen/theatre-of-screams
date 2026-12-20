import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import * as ts from "typescript";

import { copyFacts } from "./copy-facts.ts";
import type { Simulation } from "./simulation.ts";
import type { Status } from "./status.ts";

/**
 * No orphan copy (#25): every leaf in the copy files must have a receiver
 * in production code, and every key `copyFacts` returns must be consumed
 * by a template that production actually fills with those facts (or read
 * directly in production). A template filled with a hand-built object
 * instead of the facts does not give its placeholders a facts receiver.
 *
 * A whole-block reference (`copy.snapshots.current` handed to
 * `Object.entries(...).map(fillTemplate)`) feeds a record; only the
 * properties later read off that record count as receivers, as does every
 * item of an array the production code maps over. Reading a key in a test
 * is not a receiver: this scan only looks at non-test sources, and it
 * finds receivers by walking each file's TypeScript AST — comments,
 * strings, JSX text and regex literals are not access-chain nodes, so
 * they can neither count as a receiver nor hide one.
 */

const ROOT = new URL("../../", import.meta.url);

function collectProduction(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectProduction(path));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      files.push(path);
    }
  }
  return files;
}

function readCopy(name: string): unknown {
  return JSON.parse(readFileSync(ROOT.pathname + `docs/design/${name}`, "utf8"));
}

const copyEn = readCopy("copy.en.json") as Record<string, unknown>;
const copyDa = readCopy("copy.da.json") as Record<string, unknown>;

/** Leaf paths (`a.b[0]` for array items) in document order. */
function leafPaths(value: unknown, path = "", out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(path);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => leafPaths(item, `${path}[${index}]`, out));
  } else if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) {
      leafPaths(
        (value as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
        out,
      );
    }
  }
  return out;
}

/** Every key path in document order, including empty containers. */
function keyPaths(value: unknown, path = "", out: string[] = []): string[] {
  if (path) out.push(path);
  if (Array.isArray(value)) {
    value.forEach((item, index) => keyPaths(item, `${path}[${index}]`, out));
  } else if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) {
      keyPaths(
        (value as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
        out,
      );
    }
  }
  return out;
}

function leafValue(copyFile: unknown, path: string): unknown {
  let current: unknown = copyFile;
  for (const segment of path.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    const arrayIndex = segment.match(/^([A-Za-z_]\w*)\[(\d+)\]$/);
    if (arrayIndex) {
      current = (current as Record<string, unknown>)[arrayIndex[1]];
      if (!Array.isArray(current)) return undefined;
      current = current[Number(arrayIndex[2])];
    } else {
      current = (current as Record<string, unknown>)[segment];
    }
  }
  return current;
}

function placeholdersIn(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    for (const match of value.matchAll(/\{\{(\w+)\}\}/g)) out.add(match[1]);
  }
  return out;
}

/**
 * Placeholders production fills by hand, never from `copyFacts`:
 * `{{scenario}}` is filled in `FinancialAbyss` with
 * `{ scenario: scenarioName }` for `copy.finance.modeNoteActive`, and
 * `copyFacts` deliberately has no `scenario` key. It must therefore
 * never count as a facts receiver (nor be demanded of `copyFacts`).
 */
const HAND_FILLED_PLACEHOLDERS = new Set(["scenario"]);

/** Identifiers production code reads fact keys off, by name. */
const FACT_ROOTS = new Set(["COPY_FACTS", "facts", "viewedFacts"]);

/** Calls that return a facts record: reads off their result are fact reads. */
const FACT_CALLS = new Set(["copyFacts", "scenarioFacts"]);

/**
 * Access chain: `copy["finance"].debt` -> root `copy`, path `finance.debt`;
 * `copyFacts(...).probability` -> root `copyFacts()`. Non-chains yield
 * undefined — sub-chains inside them are still visited by `walk`.
 */
function chainPath(node: ts.Node): { root: string; path: string } | undefined {
  if (ts.isIdentifier(node)) return { root: node.text, path: "" };
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
    return chainPath(node.expression);
  if (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    FACT_CALLS.has(node.expression.text)
  )
    return { root: `${node.expression.text}()`, path: "" };
  if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node))
    return undefined;
  const base = chainPath(node.expression);
  if (!base) return undefined;
  const prefix = base.path ? `${base.path}.` : "";
  if (ts.isPropertyAccessExpression(node))
    return { root: base.root, path: `${prefix}${node.name.text}` };
  const arg = node.argumentExpression;
  if (!ts.isNumericLiteral(arg) && !ts.isStringLiteral(arg) && !ts.isNoSubstitutionTemplateLiteral(arg))
    return undefined;
  if (ts.isNumericLiteral(arg) || /^\d+$/.test(arg.text))
    return { root: base.root, path: `${base.path}[${arg.text}]` };
  return { root: base.root, path: `${prefix}${arg.text}` };
}

function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

/** Maximal `copy.<path>` chains inside an expression (prefixes dropped). */
function copyPathsIn(node: ts.Node, copyRoots: Set<string>): string[] {
  const found = new Set<string>();
  walk(node, (child) => {
    if (ts.isPropertyAccessExpression(child) || ts.isElementAccessExpression(child)) {
      const chain = chainPath(child);
      if (chain?.path && copyRoots.has(chain.root)) found.add(chain.path);
    }
  });
  const paths = [...found];
  return paths.filter(
    (path) => !paths.some((other) => other !== path && (other.startsWith(`${path}.`) || other.startsWith(`${path}[`))),
  );
}

/** Whether an expression is (or spreads/branches from) a facts record. */
function isFactsExpression(node: ts.Node | undefined, factRoots: Set<string>): boolean {
  if (!node) return false;
  if (ts.isIdentifier(node)) return factRoots.has(node.text);
  if (ts.isCallExpression(node))
    return ts.isIdentifier(node.expression) && FACT_CALLS.has(node.expression.text);
  if (ts.isConditionalExpression(node))
    return isFactsExpression(node.whenTrue, factRoots) || isFactsExpression(node.whenFalse, factRoots);
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
    return isFactsExpression(node.expression, factRoots);
  if (ts.isObjectLiteralExpression(node))
    return node.properties.some((p) => ts.isSpreadAssignment(p) && isFactsExpression(p.expression, factRoots));
  return false;
}

const liveLeaves = new Set<string>();
const directFactReads = new Set<string>();
const filledWithFacts = new Set<string>();
const filledByHand = new Set<string>();

/** A direct `copy.<path>` read: a leaf, or every leaf of a referenced array. */
function markCopyPath(path: string): void {
  const resolved = leafValue(copyEn, path);
  if (typeof resolved === "string" || Array.isArray(resolved)) {
    for (const leaf of leafPaths(resolved, path)) liveLeaves.add(leaf);
  }
}

function scanFile(file: string): void {
  const source = ts.createSourceFile(
    file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

  // The imported copy binding for this file, plus the conventional names.
  const copyRoots = new Set(["copy", "copyEn", "copyDa"]);
  const declarations: ts.VariableDeclaration[] = [];
  walk(source, (node) => {
    if (ts.isVariableDeclaration(node)) declarations.push(node);
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      /copy\.\w+\.json$/.test(node.moduleSpecifier.text)
    ) {
      if (node.importClause?.name) copyRoots.add(node.importClause.name.text);
      const bindings = node.importClause?.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) copyRoots.add(bindings.name.text);
    }
  });

  // Block vars (`const block = …copy.snapshots.current…`) and records built
  // from one (`Object.fromEntries(Object.entries(block)…)`): reads off
  // either count per block key (blocks register before records use them).
  const blocks = new Map<string, string[]>();
  const factRoots = new Set(FACT_ROOTS);
  for (const declaration of declarations) {
    const name = declaration.name;
    const initializer = declaration.initializer;
    if (!ts.isIdentifier(name) || !initializer) continue;
    const varName = name.text;
    const blockPaths = copyPathsIn(initializer, copyRoots).filter((path) => {
      const resolved = leafValue(copyEn, path);
      return resolved !== null && typeof resolved === "object" && !Array.isArray(resolved);
    });
    if (blockPaths.length > 0) blocks.set(varName, blockPaths);
    walk(initializer, (node) => {
      if (!ts.isCallExpression(node)) return;
      const callee = chainPath(node.expression);
      const arg = node.arguments[0] && chainPath(node.arguments[0]);
      if (callee && callee.root === "Object" && callee.path === "entries" && arg && !arg.path) {
        const found = blocks.get(arg.root);
        if (found) blocks.set(varName, found);
      }
    });
    if (isFactsExpression(initializer, factRoots)) factRoots.add(varName);
  }

  walk(source, (node) => {
    // `fillTemplate(copy.…, values)`: a plain object-literal `values`
    // that does not spread the facts is hand-built (no facts receiver).
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "fillTemplate") {
      const [template, values] = node.arguments;
      const handBuilt =
        values && ts.isObjectLiteralExpression(values) && !isFactsExpression(values, factRoots);
      for (const path of template ? copyPathsIn(template, copyRoots) : []) {
        (handBuilt ? filledByHand : filledWithFacts).add(path);
      }
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const chain = chainPath(node);
      if (!chain?.path) return;
      if (copyRoots.has(chain.root)) {
        markCopyPath(chain.path);
      } else if (chain.root.endsWith("()") || factRoots.has(chain.root)) {
        directFactReads.add(chain.path.split(/[.[]/)[0]);
      } else {
        for (const blockPath of blocks.get(chain.root) ?? [])
          liveLeaves.add(`${blockPath}.${chain.path}`);
      }
    }
  });
}

for (const file of collectProduction(ROOT.pathname + "src")) scanFile(file);

/**
 * Whether a live leaf's placeholders are filled from the facts: filled
 * with facts anywhere counts, filled only by hand opts out, and leaves
 * never named in `fillTemplate` keep the default (filled where consumed).
 */
function isFactsFilledLeaf(path: string): boolean {
  const basePath = path.replace(/\[\d+\]$/, "");
  if (filledWithFacts.has(basePath) || filledWithFacts.has(path)) return true;
  return !filledByHand.has(basePath) && !filledByHand.has(path);
}

/** Placeholder keys a live template gets from `copyFacts`. */
function livePlaceholders(): Set<string> {
  const keys = new Set<string>();
  for (const copyFile of [copyEn, copyDa])
    for (const path of liveLeaves)
      if (isFactsFilledLeaf(path)) placeholdersIn(leafValue(copyFile, path), keys);
  for (const key of HAND_FILLED_PLACEHOLDERS) keys.delete(key);
  return keys;
}

/** Minimal explicit fixtures: only the key set of the result matters here. */
function stubFacts(): Record<string, string> {
  const formEntry = (played: number) => ({
    position: 19,
    points: 11,
    played,
    won: 2,
    drawn: 5,
    lost: played - 7,
    goalsFor: 18,
    goalsAgainst: 30,
    lastFive: [
      {
        gameweek: played,
        opponent: "Crystal Palace",
        atHome: false,
        score: "1-2",
        goalsFor: 1,
        goalsAgainst: 2,
        outcome: "L",
      },
    ],
    lastWin: null,
    winlessRun: 1,
    concededLastThree: 5,
    concededSeasonFirstThree: 6,
    manager: {
      firstGameweek: 11,
      matches: 4,
      points: 3,
      conceded: 10,
      firstThree: { points: 0, conceded: 10 },
    },
  });
  const table = (pointsAt17: number) =>
    Array.from({ length: 20 }, (_, index) => {
      const position = index + 1;
      const points =
        position === 17
          ? pointsAt17
          : position < 17
            ? pointsAt17 + (17 - position)
            : pointsAt17 - (position - 17) * 2;
      return {
        position,
        club: position === 19 ? "Manchester United" : `Club ${position}`,
        played: 15,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points,
      };
    });
  const status = {
    updatedAt: "2026-12-13T21:19:36.863Z",
    gameweek: 15,
    previousGameweek: 14,
    played: 15,
    won: 2,
    drawn: 5,
    lost: 8,
    points: 11,
    goalsFor: 19,
    goalsAgainst: 32,
    goalDifference: -13,
    position: 19,
    pointsFromSafety: 2,
    safety: { position: 17, team: "Sunderland", points: 13, gap: 2 },
    table: { previous: table(12), current: table(13) },
    form: { previous: formEntry(14), current: formEntry(15) },
    manager: formEntry(15).manager,
    lastMatch: {
      gameweek: 15,
      opponent: "Crystal Palace",
      atHome: false,
      score: "1-2",
      goalsFor: 1,
      goalsAgainst: 2,
      kickoff: 1797188400000,
    },
    nextMatch: null,
  } as unknown as Status;
  const simulation = {
    model: { runs: 10000 },
    references: { asOf: "2026-12-04" },
    snapshots: {
      previous: { relegationProbability: 37.8 },
      current: { relegationProbability: 37.7 },
    },
    delta: -0.1,
  } as unknown as Simulation;
  return copyFacts(status, simulation);
}

test("no copy leaf is orphaned: every copy key has a production receiver (#25)", () => {
  const orphans: string[] = [];
  for (const [name, copyFile] of [
    ["copy.en.json", copyEn],
    ["copy.da.json", copyDa],
  ] as const) {
    for (const path of leafPaths(copyFile)) {
      if (!liveLeaves.has(path)) orphans.push(`${name}: ${path}`);
    }
  }
  assert.deepEqual(
    orphans,
    [],
    `${orphans.length} orphan copy leaf/leaves (no receiver in src/**):\n${orphans.join("\n")}`,
  );
});

test("no copyFacts key is orphaned: every fact reaches a live template (#25)", () => {
  const placeholders = livePlaceholders();
  const orphans = Object.keys(stubFacts()).filter(
    (key) => !placeholders.has(key) && !directFactReads.has(key),
  );
  assert.deepEqual(
    orphans,
    [],
    `${orphans.length} orphan copyFacts key(s) (no live {{placeholder}} and no production read):\n${orphans.join("\n")}`,
  );
});

test("the two copy files carry the same key paths in the same order (#25)", () => {
  assert.deepEqual(keyPaths(copyDa), keyPaths(copyEn));
});
