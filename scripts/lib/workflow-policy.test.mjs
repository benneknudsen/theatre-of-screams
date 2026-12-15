import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const WORKFLOW_PATH = resolve(ROOT, ".github/workflows/refresh-data.yml");

const SNAPSHOT_NAMES = [
  "chances.json",
  "history.json",
  "simulation.json",
  "status.json",
];
const SNAPSHOT_PATHS = SNAPSHOT_NAMES.map((name) => `src/data/${name}`);
const QSTASH_ENV_KEYS = [
  "QSTASH_TOKEN",
  "DISPATCH_SECRET",
  "DISPATCH_WEBHOOK_URL",
];
const SUPPORTED_JOB_KEYS = new Set([
  "name",
  "needs",
  "runs-on",
  "permissions",
  "if",
  "env",
  "continue-on-error",
  "steps",
]);
const SUPPORTED_STEP_KEYS = new Set([
  "name",
  "uses",
  "with",
  "run",
  "if",
  "env",
  "continue-on-error",
]);

const EXPECTED_ACTIONS = new Map([
  [
    "actions/checkout",
    {
      sha: "11d5960a326750d5838078e36cf38b85af677262",
      release: "v4.4.0",
    },
  ],
  [
    "actions/setup-node",
    {
      sha: "49933ea5288caeca8642d1e84afbd3f7d6820020",
      release: "v4.4.0",
    },
  ],
  [
    "actions/upload-artifact",
    {
      sha: "cf430e030ddbb5b0abf93d22962f4752f3646cd9",
      release: "v7.0.2",
    },
  ],
  [
    "actions/download-artifact",
    {
      sha: "9000827ccba6bdab643e8b6fd33ac0654aef8333",
      release: "v8.0.2",
    },
  ],
]);

const BASE_SNAPSHOT = {
  "chances.json": '{"chances":[{"team":"United","value":0.12}]}\n',
  "history.json": '{"history":[{"season":"2026/27","played":15}]}\n',
  "simulation.json": '{"simulation":{"runs":10000,"seed":20261206}}\n',
  "status.json": '{"status":{"gameweek":15,"played":15}}\n',
};

const CHANGED_SNAPSHOT = {
  "chances.json": '{"chances":[{"team":"United","value":0.18}]}\n',
  "history.json": '{"history":[{"season":"2026/27","played":16}]}\n',
  "simulation.json": '{"simulation":{"runs":10000,"seed":20261207}}\n',
  "status.json": '{"status":{"gameweek":16,"played":16}}\n',
};

// ---------------------------------------------------------------------------
// Minimal YAML subset parser for this workflow (mappings, sequences, literals).
// It deliberately rejects unexpected indentation instead of silently accepting
// a broken shape; actionlint remains the full YAML syntax gate.
// ---------------------------------------------------------------------------

function findKeyColon(text) {
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (quote === '"' && char === "\\") {
        index += 1;
      } else if (quote === "'" && char === "'" && text[index + 1] === "'") {
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === ":") {
      return index;
    }
  }
  return -1;
}

function splitFlowList(text) {
  const parts = [];
  let current = "";
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      current += char;
      if (quote === '"' && char === "\\") {
        index += 1;
        current += text[index] ?? "";
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === "'" || char === '"') {
      quote = char;
      current += char;
    } else if (char === ",") {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim() !== "") parts.push(current.trim());
  return parts;
}

function parseYamlSubset(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let index = 0;

  const indentOf = (line) => {
    const match = line.match(/^ */);
    if (line[match[0].length] === "\t") {
      throw new Error(`Tabs are not valid indentation at line ${index + 1}`);
    }
    return match[0].length;
  };
  const isSkippable = (line) => {
    const trimmed = line.trim();
    return trimmed === "" || trimmed.startsWith("#");
  };
  const skipIgnorable = () => {
    while (index < lines.length && isSkippable(lines[index])) index += 1;
  };
  const stripInlineComment = (value) => {
    let quote = null;
    for (let cursor = 0; cursor < value.length; cursor += 1) {
      const char = value[cursor];
      if (quote) {
        if (quote === '"' && char === "\\") {
          cursor += 1;
        } else if (quote === "'" && char === "'" && value[cursor + 1] === "'") {
          cursor += 1;
        } else if (char === quote) {
          quote = null;
        }
      } else if (char === "'" || char === '"') {
        quote = char;
      } else if (char === "#" && (cursor === 0 || /\s/.test(value[cursor - 1]))) {
        return value.slice(0, cursor).trimEnd();
      }
    }
    return value;
  };
  const parseScalar = (raw) => {
    const value = stripInlineComment(raw.trim());
    if (value === "") return "";
    if (value.startsWith("[") && value.endsWith("]")) {
      const inner = value.slice(1, -1).trim();
      return inner === "" ? [] : splitFlowList(inner).map(parseScalar);
    }
    if (value === "true") return true;
    if (value === "false") return false;
    if (value === "null" || value === "~") return null;
    if (
      value.length >= 2 &&
      value.startsWith("'") &&
      value.endsWith("'")
    ) {
      return value.slice(1, -1).replace(/''/g, "'");
    }
    if (
      value.length >= 2 &&
      value.startsWith('"') &&
      value.endsWith('"')
    ) {
      return JSON.parse(value);
    }
    return value;
  };
  const parseBlockScalar = (parentIndent) => {
    const collected = [];
    let blockIndent = null;
    while (index < lines.length) {
      const line = lines[index];
      if (line.trim() === "") {
        collected.push("");
        index += 1;
        continue;
      }
      const indent = indentOf(line);
      if (indent <= parentIndent) break;
      if (blockIndent === null) blockIndent = indent;
      if (indent < blockIndent) {
        throw new Error(`Invalid block scalar indentation at line ${index + 1}`);
      }
      collected.push(line.slice(blockIndent));
      index += 1;
    }
    while (collected.length > 0 && collected.at(-1) === "") collected.pop();
    return `${collected.join("\n")}\n`;
  };
  const parseValueAfterKey = (rest, parentIndent) => {
    if (/^[|>][+-]?$/.test(rest)) return parseBlockScalar(parentIndent);
    if (rest === "") {
      const saved = index;
      skipIgnorable();
      if (index < lines.length && indentOf(lines[index]) > parentIndent) {
        return parseNode(indentOf(lines[index]));
      }
      index = saved;
      return null;
    }
    return parseScalar(rest);
  };
  const looksLikeMappingEntry = (text) => /^[A-Za-z0-9_-]+:/.test(text);
  const parseMappingEntry = (target, text, keyIndent) => {
    const colon = findKeyColon(text);
    if (colon === -1) {
      throw new Error(`Expected mapping entry at line ${index}: ${text}`);
    }
    const key = text.slice(0, colon).trim();
    const rest = text.slice(colon + 1).trim();
    index += 1;
    target[key] = parseValueAfterKey(rest, keyIndent);
  };
  const parseMapping = (indent) => {
    const result = {};
    while (true) {
      skipIgnorable();
      if (index >= lines.length) break;
      const line = lines[index];
      const lineIndent = indentOf(line);
      if (lineIndent < indent) break;
      if (lineIndent > indent) {
        throw new Error(`Unexpected indentation at line ${index + 1}: ${line}`);
      }
      const trimmed = line.slice(lineIndent);
      if (trimmed === "-" || trimmed.startsWith("- ")) break;
      parseMappingEntry(result, trimmed, indent);
    }
    return result;
  };
  const parseSequence = (indent) => {
    const result = [];
    while (true) {
      skipIgnorable();
      if (index >= lines.length) break;
      const line = lines[index];
      const lineIndent = indentOf(line);
      if (lineIndent < indent) break;
      if (lineIndent > indent) {
        throw new Error(`Unexpected sequence indentation at line ${index + 1}`);
      }
      const trimmed = line.slice(lineIndent);
      if (!(trimmed === "-" || trimmed.startsWith("- "))) break;
      const afterRaw = trimmed.slice(1);
      const after = afterRaw.trimStart();
      if (after === "") {
        index += 1;
        result.push(parseValueAfterKey("", indent));
        continue;
      }
      const itemIndent = lineIndent + 1 + (afterRaw.length - after.length);
      if (!looksLikeMappingEntry(after)) {
        index += 1;
        result.push(parseScalar(after));
        continue;
      }
      const item = {};
      parseMappingEntry(item, after, itemIndent);
      while (true) {
        let nextIndex = index;
        while (nextIndex < lines.length && isSkippable(lines[nextIndex])) {
          nextIndex += 1;
        }
        if (nextIndex >= lines.length) {
          index = nextIndex;
          break;
        }
        const nextLine = lines[nextIndex];
        const nextIndent = indentOf(nextLine);
        if (nextIndent !== itemIndent) break;
        const nextTrimmed = nextLine.slice(nextIndent);
        if (nextTrimmed === "-" || nextTrimmed.startsWith("- ")) break;
        index = nextIndex;
        parseMappingEntry(item, nextTrimmed, itemIndent);
      }
      result.push(item);
    }
    return result;
  };
  const parseNode = (indent) => {
    skipIgnorable();
    const line = lines[index];
    const trimmed = line.slice(indentOf(line));
    if (trimmed === "-" || trimmed.startsWith("- ")) return parseSequence(indent);
    return parseMapping(indent);
  };

  skipIgnorable();
  const parsed = parseNode(indentOf(lines[index]));
  skipIgnorable();
  assert.equal(index, lines.length, `Unparsed workflow content at line ${index + 1}`);
  return parsed;
}

// ---------------------------------------------------------------------------
// Workflow loading and policy assertions.
// ---------------------------------------------------------------------------

function loadWorkflow(text = readFileSync(WORKFLOW_PATH, "utf8")) {
  return { text, workflow: parseYamlSubset(text) };
}

function jobEntries(workflow) {
  return Object.entries(workflow.jobs ?? {});
}

function stepsOf(job) {
  return Array.isArray(job?.steps) ? job.steps : [];
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertSupportedWorkflowShape(workflow) {
  assert.ok(isPlainObject(workflow), "workflow must be a mapping");
  assert.ok(isPlainObject(workflow.jobs), "workflow.jobs must be a mapping");
  for (const [jobName, job] of Object.entries(workflow.jobs)) {
    assert.ok(isPlainObject(job), `${jobName} must be a mapping`);
    for (const key of Object.keys(job)) {
      assert.ok(
        SUPPORTED_JOB_KEYS.has(key),
        `unsupported job configuration: ${jobName}.${key}`,
      );
    }
    if (job.name !== undefined) {
      assert.equal(typeof job.name, "string", `${jobName}.name must be a string`);
    }
    if (job["runs-on"] !== undefined) {
      assert.equal(
        typeof job["runs-on"],
        "string",
        `${jobName}.runs-on must be a string`,
      );
    }
    if (job.needs !== undefined) {
      assert.ok(
        typeof job.needs === "string" ||
          (Array.isArray(job.needs) &&
            job.needs.every((need) => typeof need === "string")),
        `${jobName}.needs must be a string or string list`,
      );
    }
    if (job.permissions !== undefined) {
      assert.ok(
        isPlainObject(job.permissions),
        `${jobName}.permissions must be a mapping`,
      );
    }
    if (job.if !== undefined) {
      assert.equal(typeof job.if, "string", `${jobName}.if must be a string`);
    }
    if (job.env !== undefined) {
      assert.ok(isPlainObject(job.env), `${jobName}.env must be a mapping`);
    }
    if (job["continue-on-error"] !== undefined) {
      assert.equal(
        typeof job["continue-on-error"],
        "boolean",
        `${jobName}.continue-on-error must be a boolean`,
      );
    }
    assert.ok(
      Array.isArray(job.steps) && job.steps.length > 0,
      `${jobName} must declare non-empty steps`,
    );
    for (const [index, step] of job.steps.entries()) {
      const where = `${jobName}.steps[${index}]`;
      assert.ok(
        isPlainObject(step),
        `${where} must be a mapping step in the supported subset`,
      );
      for (const key of Object.keys(step)) {
        assert.ok(
          SUPPORTED_STEP_KEYS.has(key),
          `${where} uses unsupported step key: ${key}`,
        );
      }
      const hasRun = Object.hasOwn(step, "run");
      const hasUses = Object.hasOwn(step, "uses");
      assert.notEqual(
        hasRun,
        hasUses,
        `${where} must have exactly one of run or uses`,
      );
      if (hasRun) {
        assert.equal(typeof step.run, "string", `${where}.run must be a string`);
        assert.equal(
          step.with,
          undefined,
          `${where} run step may not use with`,
        );
      } else {
        assert.equal(
          typeof step.uses,
          "string",
          `${where}.uses must be a string`,
        );
      }
      if (step.with !== undefined) {
        assert.ok(isPlainObject(step.with), `${where}.with must be a mapping`);
      }
      if (step.env !== undefined) {
        assert.ok(isPlainObject(step.env), `${where}.env must be a mapping`);
      }
      if (step.if !== undefined) {
        assert.equal(typeof step.if, "string", `${where}.if must be a string`);
      }
      if (step.name !== undefined) {
        assert.equal(
          typeof step.name,
          "string",
          `${where}.name must be a string`,
        );
      }
      if (step["continue-on-error"] !== undefined) {
        assert.equal(
          typeof step["continue-on-error"],
          "boolean",
          `${where}.continue-on-error must be a boolean`,
        );
      }
    }
  }
}

function findCheckoutStep(job) {
  return stepsOf(job).find(
    (step) =>
      typeof step.uses === "string" &&
      step.uses.startsWith("actions/checkout@"),
  );
}

function runText(job) {
  return stepsOf(job)
    .map((step) => (typeof step.run === "string" ? step.run : ""))
    .filter(Boolean)
    .join("\n");
}

function allSteps(workflow) {
  return jobEntries(workflow).flatMap(([jobName, job]) =>
    stepsOf(job).map((step) => ({ jobName, step })),
  );
}

function assertPinnedActions(text, workflow) {
  assertSupportedWorkflowShape(workflow);
  const usesLines = text
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*(?:-\s+)?uses:\s*(.+?)\s*$/))
    .filter(Boolean)
    .map((match) => match[1]);
  assert.ok(usesLines.length > 0, "workflow must declare actions");

  const seenActions = new Set();
  for (const entry of usesLines) {
    const match = entry.match(
      /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)@([0-9a-f]{40})\s+#\s+(v\d+\.\d+\.\d+)$/,
    );
    assert.ok(
      match,
      `action must use a full lowercase 40-hex SHA with a release comment: ${entry}`,
    );
    const [, action, sha, release] = match;
    const expected = EXPECTED_ACTIONS.get(action);
    assert.ok(expected, `unexpected action: ${action}`);
    assert.equal(sha, expected.sha, `${action} must use the approved SHA`);
    assert.equal(release, expected.release, `${action} release comment mismatch`);
    seenActions.add(action);
  }
  for (const action of EXPECTED_ACTIONS.keys()) {
    assert.ok(seenActions.has(action), `workflow must use ${action}`);
  }

  const parsedUses = allSteps(workflow)
    .map(({ step }) => step.uses)
    .filter(Boolean);
  assert.equal(
    parsedUses.length,
    usesLines.length,
    "every parsed uses step must have a checked raw uses line",
  );
}

function assertLeastPrivilegeAndCommands(workflow) {
  assertSupportedWorkflowShape(workflow);
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.deepEqual(Object.keys(workflow.jobs ?? {}), [
    "refresh",
    "publish",
    "schedule",
  ]);
  assert.deepEqual(workflow.jobs.refresh.permissions, { contents: "read" });
  assert.deepEqual(workflow.jobs.publish.permissions, { contents: "write" });
  assert.deepEqual(workflow.jobs.schedule.permissions, { contents: "read" });

  const writeJobs = jobEntries(workflow)
    .filter(([, job]) =>
      Object.values(job.permissions ?? {}).some((value) =>
        String(value).includes("write"),
      ),
    )
    .map(([name]) => name);
  assert.deepEqual(writeJobs, ["publish"], "only publish may receive write");

  const pushJobs = jobEntries(workflow)
    .filter(([, job]) => /\bgit\s+push\b/.test(runText(job)))
    .map(([name]) => name);
  assert.deepEqual(pushJobs, ["publish"], "only publish may run git push");

  const publishRuns = runText(workflow.jobs.publish);
  for (const [pattern, reason] of [
    [/\bnpm\b/, "npm install/build/check commands"],
    [/\bnode\s+scripts\//, "repository scripts"],
    [/schedule-next-refresh/, "scheduling script"],
    [/\bnext\s+build\b/, "build commands"],
    [/scripts\/simulate-season\.mjs/, "simulator script"],
  ]) {
    assert.doesNotMatch(
      publishRuns,
      pattern,
      `publish with contents: write may not run privileged ${reason}`,
    );
  }

  for (const step of stepsOf(workflow.jobs.publish)) {
    if (step.uses) {
      assert.match(
        step.uses,
        /^actions\/(checkout|download-artifact)@/,
        "publish may only use pinned checkout and artifact download actions",
      );
    }
  }

  const pushLines = publishRuns
    .split("\n")
    .filter((line) => /\bgit\s+push\b/.test(line));
  assert.equal(pushLines.length, 1, "publish should have one git push");
  assert.equal(
    pushLines[0].trim(),
    'git push origin "HEAD:${expected_ref}"',
    "publish must use the exact single non-forcing push command",
  );
  assert.doesNotMatch(
    pushLines[0],
    /(?:^|\s)(?:--force|--force-with-lease|-f)(?=\s|$)/,
    "publish must never force-push",
  );

  for (const jobName of ["refresh", "schedule"]) {
    assert.doesNotMatch(
      runText(workflow.jobs[jobName]),
      /\bgit\s+(?:push|commit|config)\b/,
      `${jobName} is read-only and may not run Git writes`,
    );
  }
}

function assertNoIgnoredErrors(where, config) {
  if (Object.hasOwn(config, "continue-on-error")) {
    assert.equal(
      config["continue-on-error"],
      false,
      `${where} must not ignore errors with continue-on-error`,
    );
  }
}

function assertSuccessGated(workflow) {
  assertSupportedWorkflowShape(workflow);
  assert.equal(workflow.jobs.refresh.needs, undefined);
  assert.equal(workflow.jobs.publish.needs, "refresh");
  assert.equal(workflow.jobs.schedule.needs, "publish");

  for (const jobName of ["publish", "schedule"]) {
    const job = workflow.jobs[jobName];
    assert.equal(
      job.if,
      undefined,
      `${jobName} must be success-gated through needs only, without a job condition`,
    );
    assertNoIgnoredErrors(`${jobName} job`, job);
    for (const [index, step] of stepsOf(job).entries()) {
      const where = `${jobName}.steps[${index}]`;
      assert.equal(
        step.if,
        undefined,
        `${where} must remain success-gated without a step condition`,
      );
      assertNoIgnoredErrors(where, step);
    }
  }
}

function assertNoReadOnlyCredentials(workflow) {
  assertSupportedWorkflowShape(workflow);
  for (const jobName of ["refresh", "schedule"]) {
    const checkout = findCheckoutStep(workflow.jobs[jobName]);
    assert.ok(checkout, `${jobName} must check out the repository`);
    assert.equal(
      checkout.with?.["persist-credentials"],
      false,
      `${jobName} must not persist write-capable checkout credentials`,
    );
  }
  const publishCheckout = findCheckoutStep(workflow.jobs.publish);
  assert.ok(publishCheckout, "publish must check out the repository");
  assert.equal(publishCheckout.with?.["persist-credentials"], true);
}

function assertHandoffStructure(workflow) {
  assertSupportedWorkflowShape(workflow);
  const { refresh, publish } = workflow.jobs;
  const refreshCheckout = findCheckoutStep(refresh);
  const publishCheckout = findCheckoutStep(publish);
  const scheduleCheckout = findCheckoutStep(workflow.jobs.schedule);
  assert.equal(refreshCheckout?.with?.ref, "${{ github.sha }}");
  assert.equal(publishCheckout?.with?.ref, "${{ github.sha }}");
  assert.equal(scheduleCheckout?.with?.ref, "${{ github.sha }}");
  assert.equal(
    refreshCheckout?.with?.ref,
    publishCheckout?.with?.ref,
    "refresh and publish must use the same source revision",
  );

  const setupNodeSteps = allSteps(workflow).filter(({ step }) =>
    step.uses?.startsWith("actions/setup-node@"),
  );
  assert.ok(setupNodeSteps.length >= 2);
  for (const { jobName, step } of setupNodeSteps) {
    assert.ok(["refresh", "schedule"].includes(jobName));
    assert.equal(String(step.with?.["node-version"]), "22");
  }

  const refreshSteps = stepsOf(refresh);
  const waitStep = refreshSteps.find(
    (step) =>
      typeof step.run === "string" &&
      step.run.includes("schedule-next-refresh.mjs --wait-for-completion"),
  );
  assert.ok(waitStep, "refresh must keep the completion wait step");
  assert.equal(waitStep.if, "github.event_name == 'repository_dispatch'");
  assert.equal(
    waitStep.env?.DISPATCH_FIXTURE_IDS,
    "${{ join(github.event.client_payload.fixtureIds, ',') }}",
  );
  const allWaitSteps = allSteps(workflow).filter(({ step }) =>
    typeof step.run === "string" &&
    step.run.includes("--wait-for-completion"),
  );
  assert.equal(allWaitSteps.length, 1);
  assert.equal(allWaitSteps[0].jobName, "refresh");

  const refreshRuns = runText(refresh);
  assert.match(refreshRuns, /\bnpm ci\b/);
  assert.match(refreshRuns, /\bnpm run simulate\b/);
  assert.match(refreshRuns, /\bnpm run check\b/);

  const uploadSteps = allSteps(workflow).filter(({ step }) =>
    step.uses?.startsWith("actions/upload-artifact@"),
  );
  assert.equal(uploadSteps.length, 1);
  const upload = uploadSteps[0];
  assert.equal(upload.jobName, "refresh");
  assert.equal(upload.step.with?.name, "refreshed-data");
  const uploadPaths = String(upload.step.with?.path)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  assert.deepEqual(uploadPaths, SNAPSHOT_PATHS);
  assert.equal(upload.step.with?.["if-no-files-found"], "error");

  const downloadSteps = allSteps(workflow).filter(({ step }) =>
    step.uses?.startsWith("actions/download-artifact@"),
  );
  assert.equal(downloadSteps.length, 1);
  const download = downloadSteps[0];
  assert.equal(download.jobName, "publish");
  assert.equal(download.step.with?.name, upload.step.with?.name);
  assert.equal(
    download.step.with?.path,
    "${{ runner.temp }}/refreshed-data",
  );
  assert.ok(
    String(download.step.with?.path).startsWith("${{ runner.temp }}/"),
    "artifact must be downloaded outside the checkout",
  );
  assert.equal(download.step.with?.["run-id"], undefined);
  assert.equal(download.step.with?.repository, undefined);
  assert.equal(download.step.with?.["github-token"], undefined);

  const publishRunSteps = stepsOf(publish).filter(
    (step) => typeof step.run === "string",
  );
  assert.equal(publishRunSteps.length, 1);
  const [publishStep] = publishRunSteps;
  assert.equal(publishStep.env?.STAGING_DIR, download.step.with?.path);
  assert.equal(publishStep.env?.STAGING_DIR.includes("workspace"), false);

  const publishScript = publishStep.run;
  const addLines = publishScript
    .split("\n")
    .filter((line) => /\bgit\s+add\b/.test(line));
  assert.equal(addLines.length, 1, "publish should have one explicit git add");
  const addTokens = addLines[0].trim().split(/\s+/);
  assert.ok(addTokens.includes("add"));
  for (const forbidden of [".", "-A", "--all", "src/data"]) {
    assert.equal(
      addTokens.includes(forbidden),
      false,
      `publish must not use unrestricted git add token ${forbidden}`,
    );
  }
  for (const expectedPath of SNAPSHOT_PATHS) {
    assert.ok(
      publishScript.includes(expectedPath),
      `publish git add/validation must name ${expectedPath}`,
    );
  }
  for (const [name, value] of Object.entries(publishStep.env ?? {})) {
    assert.equal(String(value).includes("secrets."), false, `${name} may not expose secrets`);
  }

  assert.match(
    publishScript,
    /git config user\.name "theatre-of-screams\[bot\]"/,
  );
  assert.match(
    publishScript,
    /git config user\.email "41898282\+github-actions\[bot\]@users\.noreply\.github\.com"/,
  );
  assert.match(
    publishScript,
    /git commit -m "chore\(data\): refresh matchday data from the Premier League feed"/,
  );
  assert.match(
    publishScript,
    /echo "Nothing changed since the last run\."/,
  );
}

function assertQStashScoped(workflow) {
  assertSupportedWorkflowShape(workflow);
  const scheduleJob = workflow.jobs.schedule;
  assert.deepEqual(scheduleJob.permissions, { contents: "read" });
  const scheduleStep = stepsOf(scheduleJob).find(
    (step) =>
      typeof step.run === "string" &&
      step.run.trim() === "node scripts/schedule-next-refresh.mjs",
  );
  assert.ok(scheduleStep, "schedule job must run the scheduler");
  assert.deepEqual(scheduleStep.env, {
    QSTASH_TOKEN: "${{ secrets.QSTASH_TOKEN }}",
    DISPATCH_SECRET: "${{ secrets.DISPATCH_SECRET }}",
    DISPATCH_WEBHOOK_URL:
      "${{ vars.DISPATCH_WEBHOOK_URL || 'https://theatreofscreams.live/api/dispatch-refresh' }}",
  });
  assert.equal(scheduleStep.if, undefined);
  assert.notEqual(scheduleStep["continue-on-error"], true);

  for (const [jobName, job] of jobEntries(workflow)) {
    for (const key of Object.keys(job.env ?? {})) {
      assert.ok(
        !QSTASH_ENV_KEYS.includes(key),
        `QStash environment ${key} on job ${jobName} must only be on the scheduling step`,
      );
    }
  }
  for (const { jobName, step } of allSteps(workflow)) {
    if (jobName === "schedule" && step === scheduleStep) continue;
    for (const key of Object.keys(step.env ?? {})) {
      assert.ok(
        !QSTASH_ENV_KEYS.includes(key),
        `QStash environment ${key} must only be on the scheduling step`,
      );
    }
  }
  assert.equal(workflow.env, undefined);
}

function jobWouldRun(job, results) {
  if (typeof job.if === "string") {
    if (/\b(?:always|cancelled)\s*\(/.test(job.if)) return true;
    if (/\bfailure\s*\(/.test(job.if)) {
      return Object.values(results).includes("failure");
    }
  }
  const needs = Array.isArray(job.needs)
    ? job.needs
    : job.needs
      ? [job.needs]
      : [];
  return needs.every((need) => results[need] === "success");
}

// ---------------------------------------------------------------------------
// Scratch Git/artifact fixture helpers.
// ---------------------------------------------------------------------------

const GIT_ENV = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_TERMINAL_PROMPT: "0",
};

function git(args, cwd, { encoding = "utf8" } = {}) {
  const result = spawnSync("git", args, {
    cwd,
    encoding,
    env: GIT_ENV,
  });
  assert.equal(
    result.status,
    0,
    `git ${args.join(" ")} failed: ${result.stderr?.toString() ?? ""}`,
  );
  return result;
}

function writeSnapshotFiles(directory, contents) {
  mkdirSync(directory, { recursive: true });
  for (const [name, value] of Object.entries(contents)) {
    writeFileSync(join(directory, name), value);
  }
}

function createFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "tos45-workflow-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const checkout = join(root, "checkout");
  const staging = join(root, "staging");

  git(["init", "-q", "--bare", remote], root);
  git(["--git-dir", remote, "symbolic-ref", "HEAD", "refs/heads/main"], root);
  git(["init", "-q", seed], root);
  git(["-C", seed, "symbolic-ref", "HEAD", "refs/heads/main"], root);
  writeSnapshotFiles(join(seed, "src/data"), BASE_SNAPSHOT);
  writeFileSync(join(seed, "README.md"), "base\n");
  writeFileSync(join(seed, "unrelated.txt"), "base-unrelated\n");
  git(["-C", seed, "add", "--", "."], root);
  git(
    [
      "-C",
      seed,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.com",
      "commit",
      "-q",
      "-m",
      "base",
    ],
    root,
  );
  git(["-C", seed, "remote", "add", "origin", remote], root);
  git(["-C", seed, "push", "-q", "-u", "origin", "main"], root);
  git(["clone", "-q", remote, checkout], root);
  git(["-C", checkout, "checkout", "-q", "--detach", "HEAD"], root);
  const baseSha = git(["-C", checkout, "rev-parse", "HEAD"], root).stdout.trim();

  return { root, remote, seed, checkout, staging, baseSha, runCounter: 0 };
}

function writeStaging(fixture, contents) {
  rmSync(fixture.staging, { recursive: true, force: true });
  mkdirSync(fixture.staging, { recursive: true });
  for (const [name, value] of Object.entries(contents)) {
    if (value && typeof value === "object" && value.symlink) {
      symlinkSync(value.symlink, join(fixture.staging, name));
    } else if (value && typeof value === "object" && value.directory) {
      mkdirSync(join(fixture.staging, name), { recursive: true });
    } else {
      writeFileSync(join(fixture.staging, name), value);
    }
  }
}

function getPublishScript(workflow) {
  const publish = workflow.jobs.publish;
  assert.ok(publish, "publish job must exist");
  const runs = stepsOf(publish).filter(
    (step) => typeof step.run === "string",
  );
  assert.equal(runs.length, 1, "publish must have one publish run step");
  return runs[0].run;
}

function runPublish(fixture, script, envOverrides = {}) {
  fixture.runCounter += 1;
  const scriptPath = join(fixture.root, `publish-${fixture.runCounter}.sh`);
  writeFileSync(scriptPath, script);
  return spawnSync("bash", ["-e", scriptPath], {
    cwd: fixture.checkout,
    encoding: "utf8",
    env: {
      ...GIT_ENV,
      GITHUB_SHA: fixture.baseSha,
      GITHUB_REF: "refs/heads/main",
      STAGING_DIR: fixture.staging,
      ...envOverrides,
    },
  });
}

function remoteHead(fixture) {
  return git(
    ["--git-dir", fixture.remote, "rev-parse", "refs/heads/main"],
    fixture.root,
  ).stdout.trim();
}

function remoteCommitCount(fixture) {
  return git(
    ["--git-dir", fixture.remote, "rev-list", "--count", "refs/heads/main"],
    fixture.root,
  ).stdout.trim();
}

function readRemoteFile(fixture, path) {
  const result = git(
    ["--git-dir", fixture.remote, "show", `refs/heads/main:${path}`],
    fixture.root,
    { encoding: null },
  );
  return result.stdout;
}

function checkoutSnapshot(fixture) {
  return Object.fromEntries(
    SNAPSHOT_NAMES.map((name) => [
      name,
      readFileSync(join(fixture.checkout, "src/data", name), "utf8"),
    ]),
  );
}

function commitChangedPaths(fixture) {
  return git(
    [
      "--git-dir",
      fixture.remote,
      "diff-tree",
      "--no-commit-id",
      "--name-only",
      "-r",
      "refs/heads/main",
    ],
    fixture.root,
  )
    .stdout.trim()
    .split("\n")
    .filter(Boolean)
    .sort();
}

function advanceRemote(fixture, path, contents, message) {
  const other = mkdtempSync(join(fixture.root, "remote-update-"));
  git(["clone", "-q", fixture.remote, other], fixture.root);
  writeFileSync(join(other, path), contents);
  git(["-C", other, "add", "--", path], fixture.root);
  git(
    [
      "-C",
      other,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.com",
      "commit",
      "-q",
      "-m",
      message,
    ],
    fixture.root,
  );
  git(["-C", other, "push", "-q", "origin", "main"], fixture.root);
  return git(["-C", other, "rev-parse", "HEAD"], fixture.root).stdout.trim();
}

// ---------------------------------------------------------------------------
// Policy tests against the real workflow.
// ---------------------------------------------------------------------------

test("triggers, concurrency, and Node 22 are preserved", () => {
  const { workflow } = loadWorkflow();
  assert.deepEqual(Object.keys(workflow.on), [
    "repository_dispatch",
    "schedule",
    "workflow_dispatch",
  ]);
  assert.deepEqual(workflow.on.repository_dispatch, {
    types: ["matchday-refresh"],
  });
  assert.deepEqual(workflow.on.schedule, [{ cron: "0 6 * * *" }]);
  assert.equal(workflow.on.workflow_dispatch, null);
  assert.deepEqual(workflow.concurrency, {
    group: "refresh-matchday-data",
    "cancel-in-progress": false,
  });
  for (const jobName of ["refresh", "schedule"]) {
    const setup = stepsOf(workflow.jobs[jobName]).find((step) =>
      step.uses?.startsWith("actions/setup-node@"),
    );
    assert.ok(setup, `${jobName} must use setup-node`);
    assert.equal(String(setup.with?.["node-version"]), "22");
  }
});

test("every action uses an approved lowercase 40-hex SHA with release comment", () => {
  const { text, workflow } = loadWorkflow();
  assertPinnedActions(text, workflow);
});

test("workflow default is read-only and only publish has write permission", () => {
  const { workflow } = loadWorkflow();
  assertLeastPrivilegeAndCommands(workflow);
});

test("negative fixture: privileged command in publish is rejected", () => {
  const { workflow } = loadWorkflow();
  const fixture = structuredClone(workflow);
  fixture.jobs.publish.steps.push({
    name: "Unexpected build",
    run: "npm run build",
  });
  assert.throws(
    () => assertLeastPrivilegeAndCommands(fixture),
    /may not run privileged/,
  );

  const workflowWrite = structuredClone(workflow);
  workflowWrite.permissions.contents = "write";
  assert.throws(
    () => assertLeastPrivilegeAndCommands(workflowWrite),
    /Expected values to be strictly deep-equal|only publish/i,
  );

  const forcePushFixture = structuredClone(workflow);
  const publishStep = forcePushFixture.jobs.publish.steps.find(
    (step) => typeof step.run === "string",
  );
  publishStep.run = publishStep.run.replace(
    'git push origin "HEAD:${expected_ref}"',
    'git push --force origin "HEAD:${expected_ref}"',
  );
  assert.throws(
    () => assertLeastPrivilegeAndCommands(forcePushFixture),
    /exact single non-forcing push command/,
  );
});

test("job chain is success-gated; negative fixture for scheduling after failure is rejected", () => {
  const { workflow } = loadWorkflow();
  assertSuccessGated(workflow);
  assert.equal(
    jobWouldRun(workflow.jobs.schedule, {
      refresh: "success",
      publish: "success",
    }),
    true,
  );
  assert.equal(
    jobWouldRun(workflow.jobs.schedule, {
      refresh: "success",
      publish: "failure",
    }),
    false,
  );

  const alwaysFixture = structuredClone(workflow);
  alwaysFixture.jobs.schedule.if = "always()";
  assert.throws(
    () => assertSuccessGated(alwaysFixture),
    /success-gated/,
  );

  const missingNeedsFixture = structuredClone(workflow);
  delete missingNeedsFixture.jobs.schedule.needs;
  assert.throws(
    () => assertSuccessGated(missingNeedsFixture),
    /strictly equal/,
  );

  const ignoredErrorFixture = structuredClone(workflow);
  ignoredErrorFixture.jobs.publish.steps[0]["continue-on-error"] = true;
  assert.throws(
    () => assertSuccessGated(ignoredErrorFixture),
    /must not ignore errors/,
  );

  const conditionalStepFixture = structuredClone(workflow);
  conditionalStepFixture.jobs.schedule.steps.at(-1).if = "success()";
  assert.throws(
    () => assertSuccessGated(conditionalStepFixture),
    /without a step condition/,
  );
});

test("negative fixture: unsupported step forms fail closed", () => {
  const { workflow } = loadWorkflow();
  const scalarStepFixture = structuredClone(workflow);
  scalarStepFixture.jobs.publish.steps.push("echo unsupported");
  assert.throws(
    () => assertSupportedWorkflowShape(scalarStepFixture),
    /mapping step in the supported subset/,
  );

  const mixedStepFixture = structuredClone(workflow);
  mixedStepFixture.jobs.publish.steps.push({
    run: "echo unsupported",
    uses: "actions/checkout@11d5960a326750d5838078e36cf38b85af677262",
  });
  assert.throws(
    () => assertSupportedWorkflowShape(mixedStepFixture),
    /exactly one of run or uses/,
  );

  const unknownKeyFixture = structuredClone(workflow);
  unknownKeyFixture.jobs.publish.steps[0].shell = "bash";
  assert.throws(
    () => assertSupportedWorkflowShape(unknownKeyFixture),
    /unsupported step key: shell/,
  );
});

test("refresh waits only for dispatch, runs the existing steps, and uploads four snapshots", () => {
  const { workflow } = loadWorkflow();
  assertHandoffStructure(workflow);
});

test("read-only jobs disable persisted checkout credentials", () => {
  const { workflow } = loadWorkflow();
  assertNoReadOnlyCredentials(workflow);
});

test("QStash environment stays on the read-only scheduling step", () => {
  const { workflow } = loadWorkflow();
  assertQStashScoped(workflow);

  const misplacedJobEnv = structuredClone(workflow);
  misplacedJobEnv.jobs.publish.env = {
    QSTASH_TOKEN: "fixture-not-a-secret",
  };
  assert.throws(
    () => assertQStashScoped(misplacedJobEnv),
    /QStash environment QSTASH_TOKEN on job publish/,
  );
});

// ---------------------------------------------------------------------------
// Publish handoff behavior tests executing the real workflow shell script.
// ---------------------------------------------------------------------------

test("publish rejects a missing artifact before copying and blocks scheduling", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  const before = checkoutSnapshot(fixture);
  const partial = { ...CHANGED_SNAPSHOT };
  delete partial["status.json"];
  writeStaging(fixture, partial);

  const result = runPublish(fixture, script);

  assert.notEqual(result.status, 0);
  assert.deepEqual(checkoutSnapshot(fixture), before);
  assert.equal(remoteHead(fixture), fixture.baseSha);
  assert.equal(remoteCommitCount(fixture), "1");
  assert.equal(
    jobWouldRun(workflow.jobs.schedule, {
      refresh: "success",
      publish: "failure",
    }),
    false,
  );
});

test("publish rejects extra artifact files before copying", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  const before = checkoutSnapshot(fixture);
  writeStaging(fixture, { ...CHANGED_SNAPSHOT, "extra.json": '{"extra":true}\n' });

  const result = runPublish(fixture, script);

  assert.notEqual(result.status, 0);
  assert.deepEqual(checkoutSnapshot(fixture), before);
  assert.equal(remoteHead(fixture), fixture.baseSha);
  assert.equal(remoteCommitCount(fixture), "1");
});

test("publish rejects non-regular artifact files before copying", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);

  for (const kind of ["symlink", "directory"]) {
    const fixture = createFixture(t);
    const before = checkoutSnapshot(fixture);
    const target = join(fixture.root, "outside.json");
    writeFileSync(target, CHANGED_SNAPSHOT["chances.json"]);
    const nonRegular =
      kind === "symlink"
        ? { symlink: target }
        : { directory: true };
    writeStaging(fixture, {
      ...CHANGED_SNAPSHOT,
      "chances.json": nonRegular,
    });

    const result = runPublish(fixture, script);

    assert.notEqual(result.status, 0, `${kind} artifact must be rejected`);
    assert.deepEqual(checkoutSnapshot(fixture), before);
    assert.equal(remoteHead(fixture), fixture.baseSha);
    assert.equal(remoteCommitCount(fixture), "1");
  }
});

test("publish rejects invalid JSON before copying", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  const before = checkoutSnapshot(fixture);
  const invalid = {
    ...CHANGED_SNAPSHOT,
    "status.json": '{"status": invalid}\n',
  };
  writeStaging(fixture, invalid);

  const result = runPublish(fixture, script);

  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /invalid JSON/i);
  assert.deepEqual(checkoutSnapshot(fixture), before);
  assert.equal(remoteHead(fixture), fixture.baseSha);
  assert.equal(remoteCommitCount(fixture), "1");
  assert.equal(
    jobWouldRun(workflow.jobs.schedule, {
      refresh: "success",
      publish: "failure",
    }),
    false,
  );
});

test("publish rejects empty, whitespace-only, and multiple-document JSON before copying", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const cases = [
    ["empty", ""],
    ["whitespace-only", " \n\t\r\n"],
    [
      "multiple-document",
      '{"status":{"gameweek":16}}\n{"status":{"gameweek":17}}\n',
    ],
  ];

  for (const [label, stagedValue] of cases) {
    const fixture = createFixture(t);
    const before = checkoutSnapshot(fixture);
    writeStaging(fixture, {
      ...CHANGED_SNAPSHOT,
      "status.json": stagedValue,
    });

    const result = runPublish(fixture, script);

    assert.notEqual(result.status, 0, `${label} JSON must be rejected`);
    assert.match(`${result.stdout}${result.stderr}`, /invalid JSON/i);
    assert.deepEqual(checkoutSnapshot(fixture), before);
    assert.equal(readFileSync(join(fixture.staging, "status.json"), "utf8"), stagedValue);
    assert.equal(remoteHead(fixture), fixture.baseSha);
    assert.equal(remoteCommitCount(fixture), "1");
    assert.deepEqual(
      readRemoteFile(fixture, "src/data/status.json"),
      Buffer.from(BASE_SNAPSHOT["status.json"]),
    );
  }
});

test("moved remote still succeeds as a no-op when staged snapshots are byte-identical", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  const newerStatus = '{"status":{"gameweek":16,"source":"newer-remote"}}\n';
  const movedHead = advanceRemote(
    fixture,
    "src/data/status.json",
    newerStatus,
    "newer remote commit",
  );
  writeStaging(fixture, BASE_SNAPSHOT);

  const result = runPublish(fixture, script);

  assert.equal(result.status, 0, result.stderr);
  assert.match(`${result.stdout}${result.stderr}`, /Nothing changed since the last run\./);
  assert.deepEqual(checkoutSnapshot(fixture), BASE_SNAPSHOT);
  assert.equal(remoteHead(fixture), movedHead);
  assert.equal(remoteCommitCount(fixture), "2");
  assert.deepEqual(
    readRemoteFile(fixture, "src/data/status.json"),
    Buffer.from(newerStatus),
  );
  assert.equal(
    jobWouldRun(workflow.jobs.schedule, {
      refresh: "success",
      publish: "success",
    }),
    true,
  );
});

test("publish rejects a moved remote without force-pushing or overwriting newer data", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  const before = checkoutSnapshot(fixture);
  const newerStatus = '{"status":{"gameweek":16,"source":"newer-remote"}}\n';
  const movedHead = advanceRemote(
    fixture,
    "src/data/status.json",
    newerStatus,
    "newer remote commit",
  );
  writeStaging(fixture, CHANGED_SNAPSHOT);

  const result = runPublish(fixture, script);

  assert.notEqual(result.status, 0);
  assert.deepEqual(checkoutSnapshot(fixture), before);
  assert.equal(remoteHead(fixture), movedHead);
  assert.equal(remoteCommitCount(fixture), "2");
  assert.deepEqual(
    readRemoteFile(fixture, "src/data/status.json"),
    Buffer.from(newerStatus),
  );
  assert.notDeepEqual(
    readRemoteFile(fixture, "src/data/status.json"),
    Buffer.from(CHANGED_SNAPSHOT["status.json"]),
  );
});

test("publish refuses to run when checkout revision differs from the triggering SHA", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  const before = checkoutSnapshot(fixture);
  writeStaging(fixture, CHANGED_SNAPSHOT);

  const result = runPublish(fixture, script, {
    GITHUB_SHA: "0".repeat(40),
  });

  assert.notEqual(result.status, 0);
  assert.deepEqual(checkoutSnapshot(fixture), before);
  assert.equal(remoteHead(fixture), fixture.baseSha);
  assert.equal(remoteCommitCount(fixture), "1");
});

test("no-change publish makes no commit and still permits scheduling", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  writeStaging(fixture, BASE_SNAPSHOT);

  const result = runPublish(fixture, script);

  assert.equal(result.status, 0, result.stderr);
  assert.match(`${result.stdout}${result.stderr}`, /Nothing changed since the last run\./);
  assert.equal(remoteHead(fixture), fixture.baseSha);
  assert.equal(remoteCommitCount(fixture), "1");
  assert.equal(
    jobWouldRun(workflow.jobs.schedule, {
      refresh: "success",
      publish: "success",
    }),
    true,
  );
});

test("changed valid data publishes one allowlisted commit whose remote bytes match", (t) => {
  const { workflow } = loadWorkflow();
  const script = getPublishScript(workflow);
  const fixture = createFixture(t);
  writeStaging(fixture, CHANGED_SNAPSHOT);
  const unrelatedPath = join(fixture.checkout, "unrelated.txt");
  writeFileSync(unrelatedPath, "local-only-change\n");

  const result = runPublish(fixture, script);

  assert.equal(result.status, 0, result.stderr);
  const head = remoteHead(fixture);
  assert.notEqual(head, fixture.baseSha);
  assert.equal(remoteCommitCount(fixture), "2");
  assert.equal(
    git(
      ["--git-dir", fixture.remote, "rev-parse", `${head}^`],
      fixture.root,
    ).stdout.trim(),
    fixture.baseSha,
  );
  assert.deepEqual(
    commitChangedPaths(fixture),
    [...SNAPSHOT_PATHS].sort(),
    "commit must contain only the four allowlisted paths",
  );
  for (const name of SNAPSHOT_NAMES) {
    assert.deepEqual(
      readRemoteFile(fixture, `src/data/${name}`),
      Buffer.from(CHANGED_SNAPSHOT[name]),
      `remote bytes for ${name} must match the gated artifact`,
    );
  }
  assert.equal(
    git(
      ["--git-dir", fixture.remote, "log", "-1", "--format=%s", head],
      fixture.root,
    ).stdout.trim(),
    "chore(data): refresh matchday data from the Premier League feed",
  );
  assert.equal(
    git(
      ["--git-dir", fixture.remote, "log", "-1", "--format=%an", head],
      fixture.root,
    ).stdout.trim(),
    "theatre-of-screams[bot]",
  );
  assert.equal(
    git(
      ["--git-dir", fixture.remote, "log", "-1", "--format=%ae", head],
      fixture.root,
    ).stdout.trim(),
    "41898282+github-actions[bot]@users.noreply.github.com",
  );
  assert.equal(readFileSync(unrelatedPath, "utf8"), "local-only-change\n");
  assert.match(
    git(["-C", fixture.checkout, "status", "--porcelain"], fixture.root).stdout,
    /unrelated\.txt/,
  );
});
