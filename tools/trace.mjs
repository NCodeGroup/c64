// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs the machine a start-state file names and writes its trace to standard output or a file
// (docs/designs/emulator-design.md, sections 11.1 to 11.3): scope `cpu` runs the 6510 alone over 64 KB of RAM, scope
// `c64` runs the whole machine on the Open ROMs, or on Commodore's from the folder C64_ROMS names where the start state
// says `"roms": "env"`. The trace's first line is its header, which holds the SHA-256 of the start-state file; the
// machines, the start-state parsers and the trace writers are in
// packages/core/src/headless/. It runs on Node.js, which strips the types of the core's .ts files.
// Usage: node tools/trace.mjs --start <file.start.json> [--out <trace file>] [--frame <frame file>]
// --frame, in scope `c64`, also writes the last whole frame of the run as a frame file (section 11.5).
// Exit code: 0 when the run reaches its stop, 1 when the start state is wrong or a file can't be read or written, 2 on
// a usage error.

import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { traceC64Start, traceC64StartFrame } from '../packages/core/src/headless/c64-headless.ts';
import { parseC64StartState, startScope } from '../packages/core/src/headless/c64-start-state.ts';
import { STOP_PC_LOOP, traceStart } from '../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../packages/core/src/headless/start-state.ts';
import { readEnvRoms, readOpenRoms } from './roms.mjs';

// The milliseconds a write waits before it tries again after a call that wrote nothing.
const RETRY_WAIT_MS = 1;
const retryWait = new Int32Array(new SharedArrayBuffer(4));

// Writes every byte of `text` to `fd`. On a pipe, writeSync can write fewer bytes than it is given, or none, and return
// that count, or fail with EAGAIN, so it writes the rest until none is left, waiting RETRY_WAIT_MS after a call that
// wrote nothing.
function writeAll(fd, text) {
  const bytes = Buffer.from(text, 'utf8');
  let offset = 0;
  while (offset < bytes.length) {
    let written = 0;
    try {
      written = writeSync(fd, bytes, offset, bytes.length - offset);
    } catch (error) {
      if (error?.code !== 'EAGAIN') throw error;
    }
    if (written === 0) Atomics.wait(retryWait, 0, 0, RETRY_WAIT_MS);
    offset += written;
  }
}

const USAGE = 'usage: node tools/trace.mjs --start <file.start.json> [--out <trace file>] [--frame <frame file>]';

function fail(message) {
  console.error(`trace: ${message}`);
  return 2;
}

function describe(error) {
  return error instanceof Error ? error.message : String(error);
}

function main(args) {
  let startArg = '';
  let outArg = '';
  let frameArg = '';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--start') {
      const value = args[++i];
      if (value === undefined) return fail('--start needs a file');
      startArg = value;
    } else if (arg === '--out') {
      const value = args[++i];
      if (value === undefined) return fail('--out needs a file');
      outArg = value;
    } else if (arg === '--frame') {
      const value = args[++i];
      if (value === undefined) return fail('--frame needs a file');
      frameArg = value;
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      return fail(`unexpected argument ${arg}`);
    }
  }
  if (startArg === '') return fail(USAGE);

  const startPath = resolve(process.cwd(), startArg);
  let hash;
  let start;
  let roms = null;
  try {
    const bytes = readFileSync(startPath);
    hash = createHash('sha256').update(bytes).digest('hex');
    const text = bytes.toString('utf8');
    const load = (p) => new Uint8Array(readFileSync(resolve(dirname(startPath), p)));
    if (startScope(text) === 'c64') {
      start = parseC64StartState(text, load);
      roms = start.roms === 'env' ? readEnvRoms() : readOpenRoms();
    } else {
      start = parseStartState(text, load);
    }
  } catch (error) {
    console.error(`trace: ${describe(error)}`);
    return 1;
  }
  if (frameArg !== '' && roms === null) return fail('--frame needs a start state of scope c64');

  let fd = 1;
  let opened = false;
  let stop;
  try {
    if (outArg !== '') {
      fd = openSync(resolve(process.cwd(), outArg), 'w');
      opened = true;
    }
    const sink = {
      write(text) {
        writeAll(fd, text);
      },
    };
    if (frameArg !== '') {
      const run = traceC64StartFrame(start, roms, hash, sink);
      writeFileSync(resolve(process.cwd(), frameArg), run.frame);
      stop = run.stop;
    } else {
      stop = roms === null ? traceStart(start, hash, sink) : traceC64Start(start, roms, hash, sink);
    }
  } catch (error) {
    console.error(`trace: ${describe(error)}`);
    return 1;
  } finally {
    if (opened) closeSync(fd);
  }
  console.error((stop & STOP_PC_LOOP) !== 0 ? 'trace: stopped by pcLoop' : 'trace: stopped after stop.cycles');
  return 0;
}

process.exitCode = main(process.argv.slice(2));
