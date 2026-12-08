// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Measures the frame time of the 6510 alone on the committed workload, bench/cpu.start.json, with tracing off: 60
// seconds of PAL and of NTSC, one `runPlain` call per frame. Each run also times a fixed calibration loop, so the
// result can be normalized by the machine's speed (ADR-1015, docs/decisions/1015-a-benchmark-gates-the-average-frame-
// time.md; docs/designs/emulator-design.md, section 12). Each standard reports its median run by avg / calibrationMs.
// Usage: node tools/bench.mjs [--out <file>] [--frames <n>] [--runs <n>] [--workload <file>]
// Exit code: 0 after the measurement, 1 when the workload jams, 2 on a usage error.

import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIC_GEOMETRY } from '../docs/lookups/vic-cycles.ts';
import { CpuMachine } from '../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../packages/core/src/headless/start-state.ts';
import { cpuModel } from './cpu-model.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WORKLOAD = 'bench/cpu.start.json';
const CALIBRATION_ITERATIONS = 50_000_000;
const DEFAULT_RUNS = 3;
const STANDARDS = [
  { name: 'pal', model: '6569', frames: 3008 },
  { name: 'ntsc', model: '6567R8', frames: 3590 },
];

function calibrate(iterations) {
  const ram = new Uint8Array(0x10000);
  let x = 0x2545f491;
  let sum = 0;
  for (let i = 0; i < iterations; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    const a = x & 0xffff;
    ram[a] = (ram[a] + i) & 0xff;
    sum = (sum + ram[(a + 1) & 0xffff]) | 0;
  }
  return sum;
}

function readCpuinfo() {
  try {
    return readFileSync('/proc/cpuinfo', 'utf8');
  } catch {
    return undefined;
  }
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
function measure(start, cyclesPerFrame, frames) {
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

function main(args) {
  let outArg = '';
  let workloadArg;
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

  const workloadPath = workloadArg === undefined ? join(ROOT, WORKLOAD) : resolve(process.cwd(), workloadArg);
  const start = parseStartState(
    readFileSync(workloadPath, 'utf8'),
    (p) => new Uint8Array(readFileSync(resolve(dirname(workloadPath), p))),
  );

  let calibrationChecksum = 0;
  const samples = { pal: [], ntsc: [] };
  const geometry = {};
  for (let run = 0; run < runs; run++) {
    const t0 = performance.now();
    calibrationChecksum = calibrate(CALIBRATION_ITERATIONS);
    const calibrationMs = performance.now() - t0;
    for (const { name, model, frames } of STANDARDS) {
      const { lines, cyclesPerLine } = VIC_GEOMETRY[model];
      const cyclesPerFrame = lines * cyclesPerLine;
      const framesToRun = framesArg ?? frames;
      geometry[name] = { frames: framesToRun, cyclesPerFrame };
      const measured = measure(start, cyclesPerFrame, framesToRun);
      if (measured === undefined) {
        console.error('bench: the workload jammed');
        return 1;
      }
      samples[name].push({ ...measured, calibrationMs, normalized: measured.avg / calibrationMs });
    }
  }

  const report = (name) => {
    const sorted = samples[name].toSorted((a, b) => a.normalized - b.normalized);
    const median = sorted[Math.floor(runs / 2)];
    return {
      frames: geometry[name].frames,
      cyclesPerFrame: geometry[name].cyclesPerFrame,
      avgMsPerFrame: round4(median.avg),
      worstMsPerFrame: round4(median.worst),
      calibrationMs: round4(median.calibrationMs),
      normalized: Number(median.normalized.toPrecision(6)),
    };
  };
  const result = {
    v: 1,
    workload: workloadArg ?? WORKLOAD,
    runs,
    calibrationChecksum,
    machine: {
      platform: process.platform,
      arch: process.arch,
      imageOS: process.env.ImageOS ?? null,
      cpu: cpuModel(os.cpus()[0]?.model, readCpuinfo()),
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

process.exitCode = main(process.argv.slice(2));
