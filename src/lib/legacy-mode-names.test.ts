import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * No snapshot mode may be named after one match. The forbidden spellings
 * are assembled from fragments so this file does not itself contain them.
 */
const FORBIDDEN = new RegExp(
  [
    "post" + "_" + "coventry",
    "post" + "Coventry",
    "POST" + "_" + "COVENTRY",
    "pre" + "_" + "match",
    "pre" + "Match",
    "PRE" + "_" + "MATCH",
  ].join("|"),
);

const ROOT = new URL("../../", import.meta.url);

function collect(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collect(path));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))
    ) {
      files.push(path);
    }
  }

  return files;
}

test("no legacy mode names remain in source or copy", () => {
  const srcDir = ROOT.pathname + "src";
  const files = [
    ...collect(srcDir),
    ROOT.pathname + "docs/design/copy.en.json",
    ROOT.pathname + "docs/design/copy.da.json",
  ];

  const hits: string[] = [];
  for (const file of files) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (FORBIDDEN.test(line)) {
        hits.push(`${file}:${index + 1}: ${line.trim()}`);
      }
    });
  }

  assert.deepEqual(hits, [], `legacy mode names found:\n${hits.join("\n")}`);
});
