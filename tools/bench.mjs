// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Measures the frame time of the 6510 alone on the committed workload, bench/cpu.start.json, with tracing off: 60
// seconds of PAL and of NTSC, one `runPlain` call per frame; each standard reports the run whose average is the median.
// `--core <folder>` measures the core of another checkout of the repository with this file's workload, frame counts and
// timing loop, which is how tools/bench-compare.mjs measures a commit's base (ADR-1015, docs/decisions/1015-a-benchmark-
// gates-the-average-frame-time.md, item 1, and ADR-1023; docs/designs/emulator-design.md, section 12).
// Usage: node tools/bench.mjs [--out <file>] [--frames <n>] [--runs <n>] [--workload <file>] [--core <folder>]
// Exit code: 0 after the measurement, 1 when the workload jams, 2 on a usage error, 3 when the core at --core can't be
// loaded.

import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VIC_GEOMETRY } from '../packages/core/src/lookups/vic-cycles.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WORKLOAD = 'bench/cpu.start.json';
const DEFAULT_RUNS = 3;
const STANDARDS = [
  { name: 'pal', model: '6569', frames: 3008 },
  { name: 'ntsc', model: '6567R8', frames: 3590 },
];

async function loadCore(root) {
  const at = (file) => pathToFileURL(join(root, 'packages/core/src/headless', file)).href;
  const { CpuMachine } = await import(at('cpu-machine.ts'));
  const { parseStartState } = await import(at('start-state.ts'));
  if (typeof CpuMachine !== 'function' || typeof parseStartState !== 'function') {
    throw new Error('it exports no CpuMachine or no parseStartState');
  }
  return { CpuMachine, parseStartState };
}

function fail(message) {
  console.error(`bench: ${message}`);
  return 2;
}

function round4(x) {
  return Math.round(x * 1e4) / 1e4;
}

function positiveInteger(text) {
  const n = Number(text);
  return text !== '' && Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/** Runs one standard's frames on a fresh machine; returns undefined when the workload jammed. */
function measure(CpuMachine, start, cyclesPerFrame, frames) {
  const machine = new CpuMachine(start);
  machine.powerOn();
  let total = 0;
  let worst = 0;
  for (let i = 0; i < frames; i++) {
    const t0 = performance.now();
    machine.runPlain(cyclesPerFrame);
    const elapsed = performance.now() - t0;
    total += elapsed;
    if (elapsed > worst) worst = elapsed;
  }
  if (machine.cpu.jammed !== 0) return undefined;
  return { avg: total / frames, worst };
}

async function main(args) {
  let outArg = '';
  let workloadArg;
  let coreArg;
  let framesArg;
  let runs = DEFAULT_RUNS;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--out') {
      const value = args[++i];
      if (value === undefined) return fail('--out needs a file');
      outArg = value;
    } else if (arg === '--workload') {
      const value = args[++i];
      if (value === undefined) return fail('--workload needs a file');
      workloadArg = value;
    } else if (arg === '--core') {
      const value = args[++i];
      if (value === undefined) return fail('--core needs a folder');
      coreArg = value;
    } else if (arg === '--frames') {
      const value = args[++i];
      if (value === undefined) return fail('--frames needs a number');
      framesArg = positiveInteger(value);
      if (framesArg === undefined) return fail(`--frames ${value} is not a positive integer`);
    } else if (arg === '--runs') {
      const value = args[++i];
      if (value === undefined) return fail('--runs needs a number');
      const n = positiveInteger(value);
      if (n === undefined) return fail(`--runs ${value} is not a positive integer`);
      runs = n;
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      return fail(`unexpected argument ${arg}`);
    }
  }

  const coreRoot = coreArg === undefined ? ROOT : resolve(process.cwd(), coreArg);
  let core;
  try {
    core = await loadCore(coreRoot);
  } catch (error) {
    console.error(
      `bench: cannot load the core at ${coreRoot}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 3;
  }
  const { CpuMachine, parseStartState } = core;

  const workloadPath = workloadArg === undefined ? join(ROOT, WORKLOAD) : resolve(process.cwd(), workloadArg);
  const start = parseStartState(
    readFileSync(workloadPath, 'utf8'),
    (p) => new Uint8Array(readFileSync(resolve(dirname(workloadPath), p))),
  );

  const samples = { pal: [], ntsc: [] };
  const geometry = {};
  for (let run = 0; run < runs; run++) {
    for (const { name, model, frames } of STANDARDS) {
      const { lines, cyclesPerLine } = VIC_GEOMETRY[model];
      const cyclesPerFrame = lines * cyclesPerLine;
      const framesToRun = framesArg ?? frames;
      geometry[name] = { frames: framesToRun, cyclesPerFrame };
      const measured = measure(CpuMachine, start, cyclesPerFrame, framesToRun);
      if (measured === undefined) {
        console.error('bench: the workload jammed');
        return 1;
      }
      samples[name].push(measured);
    }
  }

  const report = (name) => {
    const sorted = samples[name].toSorted((a, b) => a.avg - b.avg);
    const median = sorted[Math.floor(runs / 2)];
    return {
      frames: geometry[name].frames,
      cyclesPerFrame: geometry[name].cyclesPerFrame,
      avgMsPerFrame: round4(median.avg),
      worstMsPerFrame: round4(median.worst),
    };
  };
  const result = {
    v: 1,
    workload: workloadArg ?? WORKLOAD,
    runs,
    machine: {
      platform: process.platform,
      arch: process.arch,
      imageOS: process.env.ImageOS ?? null,
      cpu: os.cpus()[0]?.model ?? null,
      node: process.version,
    },
    pal: report('pal'),
    ntsc: report('ntsc'),
  };

  const text = `${JSON.stringify(result, null, 2)}\n`;
  process.stdout.write(text);
  if (outArg !== '') writeFileSync(resolve(process.cwd(), outArg), text);
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
