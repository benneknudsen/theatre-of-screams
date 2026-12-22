#!/usr/bin/env node
/**
 * Build the committed offline history archive for every completed 20-club
 * Premier League season from 1995/96 (currently 31 seasons through 2025/26).
 *
 * The script reuses seasons already present in `scripts/lib/history-archive.json`
 * unless `--refresh` is passed, so a normal rebuild only fetches new/rolled
 * seasons from the same PulseLive endpoints the generator uses. Fixtures and
 * official standings are validated before anything is written; the write is
 * atomic, so a source or validation error leaves the previous archive
 * byte-identical.
 *
 *   node scripts/archive-history.mjs
 *   node scripts/archive-history.mjs --refresh
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  archiveSeasons,
  refreshHistoryArchive,
} from "./lib/history-archive.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const ARCHIVE_PATH = resolve(ROOT, "scripts/lib/history-archive.json");
const CACHE_DIR = resolve(ROOT, ".cache");
const args = new Set(process.argv.slice(2));

const seasons = await archiveSeasons({ cacheDir: CACHE_DIR });
console.error(
  `archive: ${seasons.length} completed 20-club seasons (${seasons[0]?.season}–${seasons.at(-1)?.season})`,
);
await refreshHistoryArchive({
  archivePath: ARCHIVE_PATH,
  seasons,
  cacheDir: CACHE_DIR,
  fetchMissingOnly: !args.has("--refresh"),
});
console.error(`written ${ARCHIVE_PATH}`);
