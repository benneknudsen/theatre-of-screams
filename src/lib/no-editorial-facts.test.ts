import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * No match-specific literal may live in a component, a copy file or a plain
 * string in the lib: the next finished match would make it false. Names and
 * numbers belong in `copyFacts(status, simulation)` output, reached through
 * `{{placeholders}}`, or in templated sentences built from computed values.
 *
 * Only plain string literals are matched — quoted strings and backtick
 * templates without `${…}` — so a sentence assembled from derived values
 * never trips the guard. Comments are not literals and are skipped. Copy
 * file values containing `{{…}}` are templates, not plain literals.
 *
 * Two files hold single-source constants by design and are exempt from the
 * one pattern that would flag their own source: `copy-facts.ts` carries the
 * audited FY2025 £ figures and the derived outcome tags, and
 * `season-facts.ts` carries the relief fixture's opponent name.
 */
const TEAM_NAMES =
  /(Coventry City|Crystal Palace|Ipswich Town|Sunderland|Arsenal|Newcastle United|Brentford)/;
const MATCH_FACTS =
  /(Matchday 1[0-9]|\b1[0-9]th\b|£[0-9]+M|\b1[0-9] points\b|Drought broken)/;
/**
 * Number words for a rolling match count above twelve ("Thirteen matches…",
 * "Fifteen kampe…"), in English and Danish, capitalised or before a match
 * unit. Small constant counts ("one point", "first three matches") are
 * sentence fragments, not rolling facts, and are not matched.
 */
const NUMBER_WORDS =
  /\b(Thirteen|Fourteen|Fifteen|Sixteen|Seventeen|Eighteen|Nineteen|Twenty(?:-(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine))?|Thirty(?:-(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine))?|Forty(?:-(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine))?|Fifty|Sixty|Seventy|Eighty|Ninety|Tretten|Fjorten|Femten|Seksten|Sytten|Atten|Nitten|Tyve|Tredive|Fyrre|Halvtreds|Tres|Halvfjerds|Firs|Halvfems|(?:En|To|Tre|Fire|Fem|Seks|Syv|Otte|Ni)og(?:Tyve|Tredive|Fyrre|Halvtreds|Tres|Halvfjerds|Firs|Halvfems))\b|\b(thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:-(?:one|two|three|four|five|six|seven|eight|nine))?\s+(games?|matches?|points?|days?)\b|\b(tretten|fjorten|femten|seksten|sytten|atten|nitten|tyve|tredive|fyrre|halvtreds|tres|halvfjerds|firs|halvfems)\s+(kampe|point|spillerunde)\b/i;
/** A count with its unit, allowing the unit's name to intervene ("11 Premier League games"). */
const DIGIT_UNIT =
  /\b\d+(?:[.,]\d+)?\s+(?:[A-Za-z]+\s+){0,2}?(games?|matches?|points?|pts|PPG|days?|år|years?)\b/i;
/** A literal Danish match count ("13. spillerunde", "15 kampe", "40 point"). */
const DANISH_DIGIT_UNIT = /\b\d+(?:,\d+)?\.?\s*(spillerunde|point|kampe)\b/i;
/** A literal named points total ("Last 3 points: …"). */
const LAST_POINTS = /\bLast\s+\d+\s+points\b/i;
/** A decimal point total ("29.9 pts", "39,28 point") is a match fact, not copy. */
const DECIMAL_POINTS = /\d+[.,]\d+\s*(pts|points?|point)\b/i;
/** A literal pound amount ("£350M") outside the audited-figures source. */
const POUND_DIGIT = /£\d/;
/** Danish money amounts ("84 mio. £", "1,1 mia. £"). */
const DANISH_MONEY = /\d+\s*mio\.\s*£|\d+(?:,\d+)?\s*mia\.\s*£/;
/** A literal Danish matchday/placement ("efter 13. spillerunde", "18. pladsen"), never a placeholder. */
const DANISH_MATCHDAY = /\b\d+\.\s*(spillerunde|runde|pladsen)\b|\befter\s+\d+/i;
/** A literal English matchday ("Matchday 15"), never a placeholder. */
const MATCHDAY_DIGIT = /Matchday\s+\d+/;
/** Outcome tags that only the latest result can earn. */
const OUTCOME_TAGS = /(Another defeat|Endnu et nederlag)/;

const POUND_EXEMPT_FILES = new Set(["copy-facts.ts"]);
const OUTCOME_EXEMPT_FILES = new Set(["copy-facts.ts"]);
const TEAM_EXEMPT_FILES = new Set(["season-facts.ts"]);

const PATTERNS: { name: string; pattern: RegExp; exempt?: Set<string> }[] = [
  { name: "team name", pattern: TEAM_NAMES, exempt: TEAM_EXEMPT_FILES },
  { name: "match fact", pattern: MATCH_FACTS, exempt: POUND_EXEMPT_FILES },
  { name: "number word", pattern: NUMBER_WORDS },
  { name: "digit and unit", pattern: DIGIT_UNIT },
  { name: "Danish digit and unit", pattern: DANISH_DIGIT_UNIT },
  { name: "named points total", pattern: LAST_POINTS },
  { name: "decimal points", pattern: DECIMAL_POINTS },
  { name: "pound amount", pattern: POUND_DIGIT, exempt: POUND_EXEMPT_FILES },
  { name: "Danish money amount", pattern: DANISH_MONEY },
  { name: "Danish matchday", pattern: DANISH_MATCHDAY },
  { name: "matchday number", pattern: MATCHDAY_DIGIT },
  { name: "outcome tag", pattern: OUTCOME_TAGS, exempt: OUTCOME_EXEMPT_FILES },
];

const ROOT = new URL("../../", import.meta.url);

function collectSources(dir: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSources(path));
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

/**
 * Plain string literals in one source file: quoted strings and backtick
 * templates without interpolation. Comments and interpolated templates are
 * skipped, as are regex literals in expression position.
 */
function plainLiterals(source: string): string[] {
  const literals: string[] = [];
  const length = source.length;
  let index = 0;
  let previousSignificant = "";

  function skipLineComment(): void {
    while (index < length && source[index] !== "\n") index += 1;
  }

  function skipBlockComment(): void {
    index += 2;
    while (
      index < length &&
      !(source[index] === "*" && source[index + 1] === "/")
    ) {
      index += 1;
    }
    index += 2;
  }

  function readQuoted(quote: string): string {
    index += 1;
    let value = "";
    while (index < length) {
      const char = source[index];
      if (char === "\\") {
        value += source.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (char === quote) {
        index += 1;
        break;
      }
      if (char === "\n") break;
      value += char;
      index += 1;
    }
    return value;
  }

  function readTemplate(): string | null {
    index += 1;
    let value = "";
    let interpolated = false;
    while (index < length) {
      const char = source[index];
      if (char === "\\") {
        value += source.slice(index, index + 2);
        index += 2;
        continue;
      }
      if (char === "`") {
        index += 1;
        break;
      }
      if (char === "$" && source[index + 1] === "{") {
        interpolated = true;
        index += 2;
        let depth = 1;
        while (index < length && depth > 0) {
          const inner = source[index];
          if (inner === "/" && source[index + 1] === "/") {
            skipLineComment();
            continue;
          }
          if (inner === "/" && source[index + 1] === "*") {
            skipBlockComment();
            continue;
          }
          if (inner === '"' || inner === "'") {
            readQuoted(inner);
            continue;
          }
          if (inner === "`") {
            readTemplate();
            continue;
          }
          if (inner === "{") depth += 1;
          else if (inner === "}") depth -= 1;
          index += 1;
        }
        continue;
      }
      value += char;
      index += 1;
    }
    return interpolated ? null : value;
  }

  function skipRegex(): void {
    index += 1;
    let inClass = false;
    while (index < length) {
      const char = source[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === "[") inClass = true;
      else if (char === "]") inClass = false;
      else if (char === "/" && !inClass) {
        index += 1;
        break;
      } else if (char === "\n") break;
      index += 1;
    }
    while (index < length && /[a-z]/i.test(source[index])) index += 1;
  }

  while (index < length) {
    const char = source[index];

    if (char === "/" && source[index + 1] === "/") {
      skipLineComment();
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      skipBlockComment();
      continue;
    }
    if (char === '"') {
      literals.push(readQuoted('"'));
      previousSignificant = '"';
      continue;
    }
    if (char === "'") {
      // An apostrophe inside JSX text or a word is not a string opener.
      if (/[A-Za-z0-9_]/.test(source[index - 1] ?? "")) {
        index += 1;
        continue;
      }
      literals.push(readQuoted("'"));
      previousSignificant = "'";
      continue;
    }
    if (char === "`") {
      const template = readTemplate();
      if (template !== null) literals.push(template);
      previousSignificant = "`";
      continue;
    }
    if (
      char === "/" &&
      (previousSignificant === "" ||
        "=(:,[!&|?;{}+-*%<>~^".includes(previousSignificant))
    ) {
      skipRegex();
      previousSignificant = "/";
      continue;
    }
    if (!/\s/.test(char)) previousSignificant = char;
    index += 1;
  }

  return literals;
}

function copyLiterals(file: string): string[] {
  const values: string[] = [];
  (function collect(value: unknown): void {
    if (typeof value === "string") {
      if (!value.includes("{{")) values.push(value);
    } else if (Array.isArray(value)) {
      value.forEach(collect);
    } else if (value !== null && typeof value === "object") {
      Object.values(value).forEach(collect);
    }
  })(JSON.parse(readFileSync(file, "utf8")));
  return values;
}

test("no editorial match facts remain in code or copy files", () => {
  const sourceFiles = collectSources(ROOT.pathname + "src");
  const copyFiles = [
    ROOT.pathname + "docs/design/copy.en.json",
    ROOT.pathname + "docs/design/copy.da.json",
  ];

  const hits: string[] = [];

  for (const file of [...sourceFiles, ...copyFiles]) {
    const fileName = file.split("/").at(-1) ?? file;
    const literals = copyFiles.includes(file)
      ? copyLiterals(file)
      : plainLiterals(readFileSync(file, "utf8"));

    for (const literal of literals) {
      for (const { name, pattern, exempt } of PATTERNS) {
        if (exempt?.has(fileName)) continue;
        if (pattern.test(literal)) {
          hits.push(
            `${file}: "${literal.slice(0, 120)}" matches ${name} ${pattern}`,
          );
        }
      }
    }
  }

  assert.deepEqual(
    hits,
    [],
    `${hits.length} editorial fact(s) found:\n${hits.join("\n")}`,
  );
});

/**
 * Raw-template guard (AC33): a `copy.<path>` reference whose JSON value still
 * contains `{{placeholders}}` must be wrapped in `fillTemplate(` on that line,
 * or the page renders the raw template. The longest prefix of the reference
 * that resolves in the copy file is used, so a trailing method call such as
 * `.replace(...)` does not hide the leaf it operates on. Container values
 * (the ribbon arrays, a whole snapshot block) are filled by the mapper that
 * consumes them, so they only need a `fillTemplate(` within the next four
 * lines; a string leaf needs it on its own line.
 */
function resolveCopyPath(copyFile: unknown, segments: string[]): unknown {
  let current: unknown = copyFile;
  let resolved: unknown;

  for (const segment of segments) {
    if (
      current === null ||
      typeof current !== "object" ||
      !(segment in current)
    ) {
      break;
    }
    current = (current as Record<string, unknown>)[segment];
    resolved = current;
  }

  return resolved;
}

function containsTemplate(value: unknown): boolean {
  if (typeof value === "string") return value.includes("{{");
  if (Array.isArray(value)) return value.some(containsTemplate);
  if (value !== null && typeof value === "object") {
    return Object.values(value).some(containsTemplate);
  }
  return false;
}

test("no raw copy template reaches a component unfilled (AC33)", () => {
  const copies = [
    JSON.parse(
      readFileSync(ROOT.pathname + "docs/design/copy.en.json", "utf8"),
    ),
    JSON.parse(
      readFileSync(ROOT.pathname + "docs/design/copy.da.json", "utf8"),
    ),
  ];

  const hits: string[] = [];

  for (const file of collectSources(ROOT.pathname + "src")) {
    const lines = readFileSync(file, "utf8").split("\n");

    lines.forEach((line, index) => {
      for (const match of line.matchAll(/\bcopy\.([A-Za-z0-9_.]+)/g)) {
        const segments = match[1].split(".").filter(Boolean);
        const resolved = copies
          .map((copyFile) => resolveCopyPath(copyFile, segments))
          .find((value) => value !== undefined);
        if (resolved === undefined || !containsTemplate(resolved)) continue;

        const filledNearby =
          line.includes("fillTemplate(") ||
          lines
            .slice(index + 1, index + 5)
            .some((nearby) => nearby.includes("fillTemplate("));

        if (typeof resolved === "string" && !line.includes("fillTemplate(")) {
          hits.push(
            `${file}:${index + 1}: copy.${segments.join(".")} is an unfilled template: ${line.trim().slice(0, 120)}`,
          );
        } else if (typeof resolved !== "string" && !filledNearby) {
          hits.push(
            `${file}:${index + 1}: copy.${segments.join(".")} holds templates with no fillTemplate nearby: ${line.trim().slice(0, 120)}`,
          );
        }
      }
    });
  }

  assert.deepEqual(
    hits,
    [],
    `${hits.length} raw copy template(s) found:\n${hits.join("\n")}`,
  );
});
