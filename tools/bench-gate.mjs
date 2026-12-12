// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads pairs of results of tools/bench.mjs, each a run of the base and a run of the head on one machine, and fails
// when a standard's median ratio of the head's average frame time to the base's is more than 10% above 1; the worst
// frame is reported, never gated (ADR-1015, item 3, and ADR-1023,
// docs/decisions/1023-the-benchmark-gate-compares-a-commit-with-its-base-on-one-machine.md;
// docs/designs/emulator-design.md, section 12). With --exempt, for a change whose pull request carries the label
// benchmark-exempt, it prints every ratio as before, says that the change is exempt, warns in GitHub Actions and passes
// a standard above 10% (ADR-1033, docs/decisions/1033-a-story-that-adds-a-chips-output-may-land-above-the-benchmark-
// gate.md).
// Usage: node tools/bench-gate.mjs [--exempt] --pair <base file> <head file> [--pair <base file> <head file>]...
// Exit code: 0 when no standard regressed or the change is exempt, 1 on a regression above 10% without --exempt, 2 on a
// usage error, an unreadable or malformed file, or a pair whose files measured different frames.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const STANDARDS = ['pal', 'ntsc'];
const FIELDS = ['frames', 'cyclesPerFrame', 'avgMsPerFrame', 'worstMsPerFrame'];
const LIMIT = 1.1;
const EXEMPT = 'exempt from the 10% gate (benchmark-exempt, ADR-1033): a ratio above 1.10 warns instead of failing';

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

/** The median of a list of numbers: the middle one, or the mean of the middle two for an even count. */
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** A ratio as a signed percentage above or below 1, such as `+5.0%`. */
function signed(ratio) {
  const percent = (ratio - 1) * 100;
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`;
}

function main(args) {
  const files = [];
  let exempt = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--exempt') {
      exempt = true;
    } else if (arg === '--pair') {
      const baseArg = args[++i];
      const headArg = args[++i];
      if (baseArg === undefined || headArg === undefined) return fail('--pair needs two files');
      files.push([baseArg, headArg]);
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      return fail(`unexpected argument ${arg}`);
    }
  }
  if (files.length === 0) return fail('at least one --pair is required');

  const pairs = [];
  for (const [baseArg, headArg] of files) {
    const base = load(resolve(process.cwd(), baseArg), baseArg);
    if (base.error !== undefined) return base.error;
    const head = load(resolve(process.cwd(), headArg), headArg);
    if (head.error !== undefined) return head.error;
    for (const standard of STANDARDS) {
      const b = base.value[standard];
      const h = head.value[standard];
      if (b.frames !== h.frames || b.cyclesPerFrame !== h.cyclesPerFrame) {
        return fail(`${baseArg} and ${headArg} measured different frames of ${standard}`);
      }
    }
    pairs.push({ base: base.value, head: head.value });
  }

  if (exempt) {
    console.log(`bench-gate: the change is ${EXEMPT}`);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::warning title=Benchmark::The change is ${EXEMPT}.`);
  }
  let regressed = false;
  for (const standard of STANDARDS) {
    const ratios = pairs.map((p) => p.head[standard].avgMsPerFrame / p.base[standard].avgMsPerFrame);
    const m = median(ratios);
    const n = ratios.length;
    const avg = Math.round(median(pairs.map((p) => p.head[standard].avgMsPerFrame)) * 10000) / 10000;
    const worst = Math.max(...pairs.map((p) => p.head[standard].worstMsPerFrame));
    console.log(
      `${standard}: ${signed(m)} against the base, the median of ${n} pair${n === 1 ? '' : 's'} (${ratios.map(signed).join(', ')}); the head's average ${avg} ms per frame, worst ${worst} ms (reported, not gated)`,
    );
    if (m > LIMIT && exempt) {
      console.log(`${standard}: above 10%, not gated: the change is exempt`);
    } else if (m > LIMIT) {
      console.log(`${standard}: regression above 10%`);
      regressed = true;
    }
  }
  return regressed ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
