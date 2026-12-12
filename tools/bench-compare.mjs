// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Measures this checkout, the head, and its base on one machine, in pairs of one run each whose order alternates, and
// passes the pairs to tools/bench-gate.mjs. The base is HEAD's first parent, the revision --base names or the checkout
// --base-dir names; both sides run this checkout's tools/bench.mjs and workload (ADR-1023, docs/decisions/1023-the-
// benchmark-gate-compares-a-commit-with-its-base-on-one-machine.md; docs/designs/emulator-design.md, section 12).
// Usage: node tools/bench-compare.mjs [--base <rev> | --base-dir <folder>] [--pairs <n>] [--frames <n>]
//        [--workload <folder>] [--exempt]
// --exempt passes on to the gate, for a change whose pull request carries the label benchmark-exempt: the gate prints
// every ratio, says that the change is exempt and passes a standard above 10% (ADR-1033).
// Exit code: the gate's after a comparison, 0 or 1, and 0 with --exempt; 0 after measuring the head alone because HEAD
// has no parent or the base can't run the benchmark; 1 when a run of the head fails; 2 on a usage error or when the
// base can't be found or written.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseBase, extractTree, readHead } from './bench-base.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BENCH = join(ROOT, 'tools/bench.mjs');
const GATE = join(ROOT, 'tools/bench-gate.mjs');
const DEFAULT_PAIRS = 5;

function fail(message) {
  console.error(`bench-compare: ${message}`);
  return 2;
}

function positiveInteger(text) {
  const n = Number(text);
  return text !== '' && Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function main(args) {
  let baseRev;
  let baseDirArg;
  let workload;
  let frames;
  let pairs = DEFAULT_PAIRS;
  let exempt = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--exempt') {
      exempt = true;
    } else if (arg === '--base' || arg === '--base-dir' || arg === '--workload') {
      const value = args[++i];
      if (value === undefined) return fail(`${arg} needs a value`);
      if (arg === '--base') baseRev = value;
      else if (arg === '--base-dir') baseDirArg = value;
      else workload = value;
    } else if (arg === '--pairs' || arg === '--frames') {
      const value = args[++i];
      if (value === undefined) return fail(`${arg} needs a value`);
      const n = positiveInteger(value);
      if (n === undefined) return fail(`${arg} ${value} is not a positive integer`);
      if (arg === '--pairs') pairs = n;
      else frames = n;
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      return fail(`unexpected argument ${arg}`);
    }
  }
  if (baseRev !== undefined && baseDirArg !== undefined) return fail('--base and --base-dir exclude each other');

  const passThrough = [];
  if (frames !== undefined) passThrough.push('--frames', String(frames));
  if (workload !== undefined) passThrough.push('--workload', resolve(process.cwd(), workload));

  const runBench = (extra, stdout) =>
    spawnSync(process.execPath, [BENCH, '--runs', '1', ...passThrough, ...extra], {
      cwd: ROOT,
      stdio: ['ignore', stdout, 'inherit'],
    }).status;

  const headAlone = () => {
    if (runBench([], 'inherit') === 0) return 0;
    console.error("bench-compare: the head's run failed");
    return 1;
  };

  const tmp = mkdtempSync(join(tmpdir(), 'c64-bench-compare-'));
  try {
    let baseDir;
    if (baseDirArg !== undefined) {
      baseDir = resolve(process.cwd(), baseDirArg);
      console.log(`bench-compare: the base is the folder ${baseDir}`);
    } else {
      let rev = baseRev;
      try {
        if (rev === undefined) {
          const choice = chooseBase({ eventName: process.env.GITHUB_EVENT_NAME, ...readHead(ROOT) });
          if (choice.kind === 'error') return fail(choice.message);
          if (choice.kind === 'none') {
            console.log(
              'bench-compare: HEAD has no parent commit, so there is no base to compare with; the head alone:',
            );
            return headAlone();
          }
          rev = choice.rev;
        }
        console.log(`bench-compare: the base is ${rev}`);
        baseDir = join(tmp, 'base');
        extractTree(rev, baseDir, ROOT);
      } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
      }
    }

    const files = [];
    for (let i = 0; i < pairs; i++) {
      const baseFile = join(tmp, `base-${i}.json`);
      const headFile = join(tmp, `head-${i}.json`);
      files.push('--pair', baseFile, headFile);
      const runBase = () => runBench(['--core', baseDir, '--out', baseFile], 'ignore');
      const runHead = () => runBench(['--out', headFile], 'ignore');
      const order = i % 2 === 0 ? ['base', 'head'] : ['head', 'base'];
      for (const side of order) {
        if (side === 'base') {
          if (runBase() !== 0) {
            console.log(
              "bench-compare: the base can't run the head's benchmark, so the two are not comparable and nothing is gated; the head alone:",
            );
            if (process.env.GITHUB_ACTIONS === 'true') {
              console.log("::warning title=Benchmark::The base can't run the head's benchmark, so nothing was gated.");
            }
            return headAlone();
          }
        } else if (runHead() !== 0) {
          console.error("bench-compare: the head's run failed");
          return 1;
        }
      }
    }

    const gateArgs = exempt ? ['--exempt', ...files] : files;
    return spawnSync(process.execPath, [GATE, ...gateArgs], { stdio: 'inherit' }).status ?? 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

process.exitCode = main(process.argv.slice(2));
