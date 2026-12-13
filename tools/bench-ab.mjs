// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Compares this checkout's core, the head, with the core of another checkout, the base, in one Node.js process: it
// loads `packages/core/src/machine.ts` from both, powers a machine of each on one workload and alternates rounds of
// frames between them, base first in even rounds and head first in odd ones, after one round of each that it doesn't
// count. Each standard prints the median of the rounds' ratios of the head's time to the base's, with its quartiles.
// Separate processes, as tools/bench-compare.mjs runs, spread by several points per pair on a shared machine; rounds in
// one process spread less, so a change of a few points shows. It gates nothing (docs/designs/emulator-design.md,
// section 12).
// Usage: node tools/bench-ab.mjs --base-dir <folder> [--rounds <n>] [--frames <n>] [--workload <folder>]
// Exit code: 0 after the comparison, 1 when the workload jams or its images can't be read, 2 on a usage error, 3 when a
// core can't be loaded.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VIC_GEOMETRY } from '../packages/core/src/lookups/vic-cycles.ts';
import { readOpenRoms } from './roms.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_ROUNDS = 40;
const DEFAULT_FRAMES = 100;
const STANDARDS = [
  { name: 'pal', model: '6569' },
  { name: 'ntsc', model: '6567R8' },
];

function fail(message) {
  console.error(`bench-ab: ${message}`);
  return 2;
}

function positiveInteger(text) {
  const n = Number(text);
  return text !== '' && Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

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

/** A machine of `core` powered on with `roms`. */
function powerOn(core, roms) {
  const machine = new core.C64Machine();
  machine.setRoms(roms);
  machine.powerOn();
  return machine;
}

/** Runs `frames` frames of `cyclesPerFrame` cycles; returns the milliseconds, or undefined once the CPU jams. */
function timeRound(machine, STOP_JAM, cyclesPerFrame, frames) {
  const end = machine.cycle + cyclesPerFrame * frames;
  const t0 = performance.now();
  while (machine.cycle < end) {
    if ((machine.runPlain(end - machine.cycle) & STOP_JAM) !== 0) return undefined;
  }
  return performance.now() - t0;
}

/** The value at fraction `p` of the sorted list, interpolated linearly between its two neighbours. */
function quantile(sorted, p) {
  const at = p * (sorted.length - 1);
  const below = Math.floor(at);
  const above = Math.min(below + 1, sorted.length - 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (at - below);
}

async function main(args) {
  let baseDirArg;
  let workloadArg;
  let rounds = DEFAULT_ROUNDS;
  let frames = DEFAULT_FRAMES;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--base-dir' || arg === '--workload') {
      const value = args[++i];
      if (value === undefined) return fail(`${arg} needs a folder`);
      if (arg === '--base-dir') baseDirArg = value;
      else workloadArg = value;
    } else if (arg === '--rounds' || arg === '--frames') {
      const value = args[++i];
      if (value === undefined) return fail(`${arg} needs a number`);
      const n = positiveInteger(value);
      if (n === undefined) return fail(`${arg} ${value} is not a positive integer`);
      if (arg === '--rounds') rounds = n;
      else frames = n;
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      return fail(`unexpected argument ${arg}`);
    }
  }
  if (baseDirArg === undefined) return fail('--base-dir is required');

  const cores = {};
  for (const [side, root] of [
    ['base', resolve(process.cwd(), baseDirArg)],
    ['head', ROOT],
  ]) {
    try {
      cores[side] = await loadCore(root);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`bench-ab: cannot load the ${side}'s core at ${root}: ${reason}`);
      return 3;
    }
  }
  let roms;
  try {
    roms = workloadArg === undefined ? readOpenRoms() : readWorkload(resolve(process.cwd(), workloadArg));
  } catch (error) {
    console.error(`bench-ab: cannot read the workload: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  for (const { name, model } of STANDARDS) {
    const { lines, cyclesPerLine } = VIC_GEOMETRY[model];
    const cyclesPerFrame = lines * cyclesPerLine;
    const machines = { base: powerOn(cores.base, roms), head: powerOn(cores.head, roms) };
    const ratios = [];
    for (let round = -1; round < rounds; round++) {
      const ms = {};
      for (const side of round % 2 === 0 ? ['base', 'head'] : ['head', 'base']) {
        ms[side] = timeRound(machines[side], cores[side].STOP_JAM, cyclesPerFrame, frames);
        if (ms[side] === undefined) {
          console.error(`bench-ab: the workload jammed on the ${side}'s core`);
          return 1;
        }
      }
      if (round >= 0) ratios.push(ms.head / ms.base);
    }
    const sorted = ratios.toSorted((a, b) => a - b);
    const [q1, median, q3] = [0.25, 0.5, 0.75].map((p) => quantile(sorted, p).toFixed(3));
    const spread = `quartiles ${q1} to ${q3}`;
    const counted = `${rounds} round${rounds === 1 ? '' : 's'} of ${frames} frame${frames === 1 ? '' : 's'}`;
    console.log(`${name}: head/base ${median} (${spread}), the median of ${counted} (reported, not gated)`);
  }
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
