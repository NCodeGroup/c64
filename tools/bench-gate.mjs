// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Compares a benchmark result of tools/bench.mjs with the recorded baseline and fails when a standard's normalized
// average frame time is more than 10% above it; the worst frame is reported, never gated (ADR-1015, items 2 to 4,
// docs/decisions/1015-a-benchmark-gates-the-average-frame-time.md). It compares figures measured on one CPU model
// alone, the machine.arch and machine.cpu of both files, because the calibration loop doesn't cancel the difference
// between CPU models (docs/designs/emulator-design.md, section 12).
// Usage: node tools/bench-gate.mjs --baseline <file> --result <file>
// Exit code: 0 when no standard regressed, 1 on a regression above 10%, a missing baseline, a baseline from another
// CPU model or a file that doesn't name its CPU model, 2 on a usage error or a malformed file.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const STANDARDS = ['pal', 'ntsc'];
const FIELDS = ['normalized', 'avgMsPerFrame', 'worstMsPerFrame', 'calibrationMs'];
const LIMIT = 1.1;

function fail(message) {
  console.error(`bench-gate: ${message}`);
  return 2;
}

/** Reads a benchmark file; returns `{ value }`, or `{ error }` with the message already printed. */
function load(path, label) {
  let value;
  try {
    value = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    return { error: fail(`cannot read ${label}: ${error instanceof Error ? error.message : String(error)}`) };
  }
  for (const standard of STANDARDS) {
    for (const field of FIELDS) {
      const x = value?.[standard]?.[field];
      if (typeof x !== 'number' || !Number.isFinite(x) || x <= 0) {
        return { error: fail(`${label}: ${standard}.${field} is not a positive number`) };
      }
    }
  }
  return { value };
}

/** The hardware a benchmark file was measured on, `<arch> <cpu>` from its `machine`, each `unknown` when missing. */
function hardware(value) {
  return `${value.machine?.arch ?? 'unknown'} ${value.machine?.cpu ?? 'unknown'}`;
}

/** Whether a benchmark file names its CPU model: a `machine.cpu` that is a non-empty string other than `unknown`. */
function knownModel(value) {
  const cpu = value.machine?.cpu;
  return typeof cpu === 'string' && cpu !== '' && cpu !== 'unknown';
}

/** Prints a result between the markers that design section 12 says to commit unchanged as the baseline. */
function printToRecord(value) {
  console.log('--- baseline begin ---');
  console.log(JSON.stringify(value, null, 2));
  console.log('--- baseline end ---');
}

function main(args) {
  let baselineArg;
  let resultArg;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--baseline') {
      baselineArg = args[++i];
      if (baselineArg === undefined) return fail('--baseline needs a file');
    } else if (arg === '--result') {
      resultArg = args[++i];
      if (resultArg === undefined) return fail('--result needs a file');
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      return fail(`unexpected argument ${arg}`);
    }
  }
  if (baselineArg === undefined) return fail('--baseline is required');
  if (resultArg === undefined) return fail('--result is required');

  const baselinePath = resolve(process.cwd(), baselineArg);
  const resultPath = resolve(process.cwd(), resultArg);

  const result = load(resultPath, resultArg);
  if (result.error !== undefined) return result.error;

  if (!existsSync(baselinePath)) {
    console.log(
      `${baselineArg} is missing. Record this run as the baseline: commit the JSON between the markers as ${baselineArg}.`,
    );
    printToRecord(result.value);
    return 1;
  }

  const baseline = load(baselinePath, baselineArg);
  if (baseline.error !== undefined) return baseline.error;

  if (!knownModel(result.value)) {
    console.log(`${resultArg} doesn't name its CPU model, so no figures are compared.`);
    return 1;
  }
  if (!knownModel(baseline.value)) {
    console.log(
      `${baselineArg} doesn't name its CPU model, so no figures are compared. Record this run as the baseline: commit the JSON between the markers as ${baselineArg}.`,
    );
    printToRecord(result.value);
    return 1;
  }

  const measuredOn = hardware(result.value);
  const recordedOn = hardware(baseline.value);
  if (measuredOn !== recordedOn) {
    console.log(
      `${resultArg} was measured on ${measuredOn}, and the baseline on ${recordedOn}: the calibration loop doesn't cancel the difference between CPU models, so no figures are compared. Once the Benchmark job's runner type has changed its hardware, record this run as the baseline: commit the JSON between the markers as ${baselineArg}.`,
    );
    printToRecord(result.value);
    return 1;
  }

  let regressed = false;
  for (const standard of STANDARDS) {
    const r = result.value[standard];
    const b = baseline.value[standard];
    const percent = (r.normalized / b.normalized - 1) * 100;
    const signed = `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}`;
    console.log(
      `${standard}: normalized ${r.normalized} against the baseline's ${b.normalized} (${signed}%); average ${r.avgMsPerFrame} ms per frame, worst ${r.worstMsPerFrame} ms (reported, not gated)`,
    );
    if (r.normalized / b.normalized > LIMIT) {
      console.log(`${standard}: regression above 10%`);
      regressed = true;
    }
  }
  return regressed ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
