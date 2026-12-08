// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Measures the frame time of the whole machine, with tracing off, on its workload: the Open ROMs from power-on, which
// boot to their start screen and blink its cursor, with the VIC-II's bad lines and CIA 1's interrupts. 60 seconds of
// PAL and of NTSC, each frame that standard's cycles; each standard reports the run whose average is the median.
// `--workload <folder>` runs the images kernal.bin, basic.bin and chargen.bin of a folder instead. `--core <folder>`
// measures the core of another checkout of the repository with this file's workload, frame counts and timing loop,
// which is how tools/bench-compare.mjs measures a commit's base (ADR-1015, docs/decisions/1015-a-benchmark-gates-the-
// average-frame-time.md, item 1, and ADR-1023; docs/designs/emulator-design.md, section 12).
// Usage: node tools/bench.mjs [--out <file>] [--frames <n>] [--runs <n>] [--workload <folder>] [--core <folder>]
// Exit code: 0 after the measurement, 1 when the workload jams or its images can't be read, 2 on a usage error, 3 when
// the core at --core can't be loaded.

import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VIC_GEOMETRY } from '../packages/core/src/lookups/vic-cycles.ts';
import { readOpenRoms } from './roms.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WORKLOAD = 'open-roms';
const DEFAULT_RUNS = 3;
const STANDARDS = [
  { name: 'pal', model: '6569', frames: 3008 },
  { name: 'ntsc', model: '6567R8', frames: 3590 },
];

async function loadCore(root) {
  const { C64Machine, STOP_JAM } = await import(pathToFileURL(join(root, 'packages/core/src/machine.ts')).href);
  if (
    typeof C64Machine !== 'function' ||
    typeof C64Machine.prototype.setRoms !== 'function' ||
    typeof C64Machine.prototype.runPlain !== 'function' ||
    typeof STOP_JAM !== 'number'
  ) {
    throw new Error('it exports no C64Machine with setRoms and runPlain, or no STOP_JAM');
  }
  return { C64Machine, STOP_JAM };
}

/** The three images of a folder, kernal.bin, basic.bin and chargen.bin. */
function readWorkload(folder) {
  const image = (name) => new Uint8Array(readFileSync(join(folder, name)));
  return { kernal: image('kernal.bin'), basic: image('basic.bin'), chargen: image('chargen.bin') };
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

/** Runs `cycles` cycles through the frame stops; returns false once the CPU jams. */
function runCycles(machine, STOP_JAM, cycles) {
  const end = machine.cycle + cycles;
  while (machine.cycle < end) {
    if ((machine.runPlain(end - machine.cycle) & STOP_JAM) !== 0) return false;
  }
  return true;
}

/** Runs one standard's frames on a machine powered on with `roms`; returns undefined when the workload jammed. */
function measure(core, roms, cyclesPerFrame, frames) {
  const machine = new core.C64Machine();
  machine.setRoms(roms);
  machine.powerOn();
  let total = 0;
  let worst = 0;
  for (let i = 0; i < frames; i++) {
    const t0 = performance.now();
    const ran = runCycles(machine, core.STOP_JAM, cyclesPerFrame);
    const elapsed = performance.now() - t0;
    if (!ran) return undefined;
    total += elapsed;
    if (elapsed > worst) worst = elapsed;
  }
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
      if (value === undefined) return fail('--workload needs a folder');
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
  let roms;
  try {
    roms = workloadArg === undefined ? readOpenRoms() : readWorkload(resolve(process.cwd(), workloadArg));
  } catch (error) {
    console.error(`bench: cannot read the workload: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  const samples = { pal: [], ntsc: [] };
  const geometry = {};
  for (let run = 0; run < runs; run++) {
    for (const { name, model, frames } of STANDARDS) {
      const { lines, cyclesPerLine } = VIC_GEOMETRY[model];
      const cyclesPerFrame = lines * cyclesPerLine;
      const framesToRun = framesArg ?? frames;
      geometry[name] = { frames: framesToRun, cyclesPerFrame };
      const measured = measure(core, roms, cyclesPerFrame, framesToRun);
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
