#!/usr/bin/env node
/**
 * Deterministic baseline for the ai-writing-checkup skill.
 *
 * It replays the 32 cases in cases.json through gate.mjs and checks that the
 * skill's own examples agree with the gate's machine-checkable rule subset.
 * The gate only covers 14 rule categories; this is a baseline, not a
 * measurement of how human a reply reads.
 *
 *   node de-ai-gate/skills/ai-writing-checkup/evals/run-skill-eval.mjs
 *   node run-skill-eval.mjs [path/to/gate.mjs]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const casesPath = path.join(here, 'cases.json');
const cases = JSON.parse(fs.readFileSync(casesPath, 'utf8'));

const candidates = [
  process.argv[2],
  process.env.DE_AI_GATE_PATH,
  path.join(here, '../../../gate.mjs'),
  path.join(process.cwd(), 'de-ai-gate/gate.mjs'),
  path.join(process.cwd(), 'gate.mjs'),
].filter(Boolean);

let runGate;
let gatePath;
for (const candidate of candidates) {
  if (!fs.existsSync(candidate)) continue;
  try {
    ({ runGate } = await import(pathToFileURL(path.resolve(candidate)).href));
    gatePath = candidate;
    break;
  } catch {
    // Try the next candidate.
  }
}
if (!runGate) {
  console.error('Cannot find gate.mjs. Pass its path: node run-skill-eval.mjs <path-to-gate.mjs>');
  process.exitCode = 2;
} else {
  let passed = 0;
  const failed = [];

  for (const item of cases) {
    const result = runGate(item.text);
    const gotIds = [...new Set((result.violations ?? []).map(v => v.id))].sort();
    const wantIds = [...new Set(item.expectViolations ?? [])].sort();
    const ok = result.ok === item.expectOk
      && gotIds.length === wantIds.length
      && gotIds.every((id, i) => id === wantIds[i]);
    if (ok) passed += 1;
    else failed.push({ id: item.id, expectOk: item.expectOk, expectViolations: wantIds, gotOk: result.ok, gotViolations: gotIds, score: result.score });
  }

  console.log(`ai-writing-checkup skill eval: ${passed}/${cases.length} cases match gate.mjs (${gatePath})`);
  if (failed.length > 0) {
    console.log(JSON.stringify(failed, null, 2));
    process.exitCode = 1;
  }
}
