<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## This project (agent rules)

Projektrod: `/Users/macmini/code/theatre-of-screams`. Arbejd herfra, ingen andre steder.

## Porten

`npm run check` er hele gaten og kører i denne rækkefølge: `next typegen` → `tsc --noEmit` → `eslint` → alle `test:*`-scripts i `package.json` (hver en `node --test`-suite; listen i `package.json` er den gældende) → `next build`. Test-suiterne er deterministiske: ingen netværk, ingen browser, ingen hemmeligheder.

Merges gennem `~/.hermes/bin/pr_merge.sh` verificerer det samme i en ren worktree (`npm ci` + `npm run check`), plus en rute-smoke (`next start` på port 3231; `/` og `/robots.txt` skal være 200).

## Data og design (kontrakter)

- `src/data/` er COMMITTED fixtures — testene læser dem med vilje (fx `src/lib/history.test.ts` importer `../data/simulation.json`). Ingen redigering af data uden at køre `npm run simulate` og bagefter `npm run check`. `npm run simulate` = `node scripts/simulate-season.mjs`; refresh-workflowet (QStash → `/api/dispatch-refresh` → `repository_dispatch`) committer også `src/data`.
- `docs/design/` er det frosne design-håndslag: `vision.html` er den kanoniske reference, `tokens.css` og `copy.da.json`/`copy.en.json` er kontrakten. Ændringer er bevidste designbeslutninger, ikke refaktorering.
- `.oc-review/` må ALDRIG committes (ignoreret i .gitignore).

## Git

- Commit med GitHub-noreply-identiteten. Aldrig push til `main`; ét issue = en branch = en PR.
- `npm`, ikke pnpm/yarn — lockfilen er `package-lock.json`.
- Ingen secrets eller persondata i repoet (offentligt).

## Verifikation

Skriv krav i issues som kørbare kommandoer med forventet output. En test, der ikke kan falde uden fix, er ikke en test — svækk pr. testen først og vis FAIL, før du viser PASS.

