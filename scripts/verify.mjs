#!/usr/bin/env node
/**
 * REA / rea-games Verification Harness (scripts/verify.mjs) — 12 Cases + 6 Mutation Break-Tests.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.resolve(__dirname, '../games/deep-space-pawnshop');
const CASES_DIR = path.join(GAME_DIR, 'cases');
const RUNNER_PATH = path.join(GAME_DIR, 'ports/web/runner.mjs');

function findFirstDiff(expected, actual, prefix = '') {
  if (expected === actual) return null;
  if (typeof expected !== typeof actual || expected === null || actual === null) {
    return `${prefix}: expected ${JSON.stringify(expected)} != actual ${JSON.stringify(actual)}`;
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) {
      return `${prefix}.length: expected ${expected.length} != actual ${actual.length}`;
    }
    for (let i = 0; i < expected.length; i++) {
      const d = findFirstDiff(expected[i], actual[i], `${prefix}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  if (typeof expected === 'object') {
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    for (const k of keys) {
      const d = findFirstDiff(expected[k], actual[k], prefix ? `${prefix}.${k}` : k);
      if (d) return d;
    }
    return null;
  }
  return `${prefix}: expected ${JSON.stringify(expected)} != actual ${JSON.stringify(actual)}`;
}

function runCaseThroughRunner(caseData, mutationOverrides = null) {
  const inputPayload = JSON.stringify({
    config: caseData.config,
    tape: caseData.tape,
    inputs: caseData.inputs,
    mutationOverrides,
  });
  const proc = spawnSync(process.execPath, [RUNNER_PATH], {
    input: inputPayload,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (proc.status !== 0) {
    return { error: `Runner crashed (exit ${proc.status}): ${proc.stderr}` };
  }
  const result = JSON.parse(proc.stdout);
  if (result.tapeUsed !== caseData.tape.length) {
    return {
      diff: `tapeUsed: expected ${caseData.tape.length} != actual ${result.tapeUsed}`,
    };
  }
  const diff = findFirstDiff(caseData.trace, result.trace, 'trace');
  return { diff, tapeUsed: result.tapeUsed };
}

const isBreakTest = process.argv.includes('--break-test');
const caseFiles = fs.readdirSync(CASES_DIR).filter(f => f.endsWith('.json')).sort();

if (caseFiles.length === 0) {
  console.error('No recorded cases found. Run `npm run rea:record` first.');
  process.exit(1);
}

if (!isBreakTest) {
  console.log(`\n=== REA Verify: Checking ${caseFiles.length} golden cases via ports/web/runner.mjs ===`);
  let failed = 0;
  for (const file of caseFiles) {
    const data = JSON.parse(fs.readFileSync(path.join(CASES_DIR, file), 'utf8'));
    const res = runCaseThroughRunner(data);
    if (res.error || res.diff) {
      failed += 1;
      console.error(`  [FAIL] ${data.name}: ${res.error || res.diff}`);
    } else {
      console.log(`  [PASS] ${data.name} (${data.trace.length} trace states, ${res.tapeUsed} tape draws identical)`);
    }
  }
  if (failed > 0) {
    console.error(`\nVerification FAILED (${failed}/${caseFiles.length} cases mismatched).`);
    process.exit(1);
  }
  console.log(`\nALL ${caseFiles.length}/${caseFiles.length} REA CASES IDENTICAL (0 diffs).\n`);
} else {
  console.log('\n=== REA Break-Test (Proving Verification Harness Catches 6 Intentional Mutations) ===');
  const mutations = [
    {
      label: 'Mutation 1: Heat cooling off-by-one (18 -> 17/night)',
      targetCase: 'case_02_contraband_heat_cooling.json',
      overrides: { HEAT_COOLING_PER_NIGHT: 17 },
    },
    {
      label: 'Mutation 2: Normal Rent escalation changed (5% -> 6%)',
      targetCase: 'case_01_week1_rent_survival.json',
      overrides: { RENT_GROWTH: { cozy: 0.02, normal: 0.06, hard: 0.10, redInk: 0.10 } },
    },
    {
      label: 'Mutation 3: Aug Scanner energy cost changed (25 -> 20)',
      targetCase: 'case_04_security_wanted_augs.json',
      overrides: { AUG_SCANNER_ENERGY_COST: 20 },
    },
    {
      label: 'Mutation 4: Makeshift Reactor nightly decay off-by-one (18 -> 19)',
      targetCase: 'case_09_junker_reactor_modules.json',
      overrides: { REACTOR_NIGHTLY_DECAY: 19 },
    },
    {
      label: 'Mutation 5: Efficiency Module step changed (16% -> 30%)',
      targetCase: 'case_09_junker_reactor_modules.json',
      overrides: { MODULE_EFFICIENCY_STEP_PCT: 30 },
    },
    {
      label: 'Mutation 6: Toxic Phanta purity threshold raised (75% -> 99%)',
      targetCase: 'case_08_chemistry_cartel_phanta.json',
      overrides: { PHANTA_TOXIC_PURITY: 99 },
    },
  ];

  let allCaught = true;
  for (const m of mutations) {
    const data = JSON.parse(fs.readFileSync(path.join(CASES_DIR, m.targetCase), 'utf8'));
    const res = runCaseThroughRunner(data, m.overrides);
    if (res.error) {
      allCaught = false;
      console.error(`  [FAIL] ${m.label}: crashed instead of trace diff -> ${res.error}`);
    } else if (!res.diff) {
      allCaught = false;
      console.error(`  [FAIL] ${m.label}: verify erroneously passed!`);
    } else {
      console.log(`  [CAUGHT] ${m.label}\n           -> ${res.diff}`);
    }
  }
  if (!allCaught) {
    console.error('\nBreak-Test FAILED: harness missed one or more mutations.');
    process.exit(1);
  }
  console.log('\nALL 6/6 INTENTIONAL MUTATIONS CAUGHT WITH EXACT TRACE DIFFS.\n');
}
