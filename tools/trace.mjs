// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs the 6510 alone over 64 KB of RAM from a start-state file and writes the trace of scope `cpu` to standard output
// or a file (docs/designs/emulator-design.md, sections 11.1 to 11.3). The trace's first line is its header, which holds
// the SHA-256 of the start-state file; the machine, the start-state parser and the trace writer are in
// packages/core/src/headless/. It runs on Node.js, which strips the types of the core's .ts files.
// Usage: node tools/trace.mjs --start <file.start.json> [--out <trace file>]
// Exit code: 0 when the run reaches its stop, 1 when the start state is wrong or a file can't be read or written, 2 on
// a usage error.

import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, writeSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { STOP_PC_LOOP, traceStart } from '../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../packages/core/src/headless/start-state.ts';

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
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      return fail(`unexpected argument ${arg}`);
    }
  }
  if (startArg === '') return fail('usage: node tools/trace.mjs --start <file.start.json> [--out <trace file>]');

  const startPath = resolve(process.cwd(), startArg);
  let hash;
  let start;
  try {
    const bytes = readFileSync(startPath);
    hash = createHash('sha256').update(bytes).digest('hex');
    start = parseStartState(
      bytes.toString('utf8'),
      (p) => new Uint8Array(readFileSync(resolve(dirname(startPath), p))),
    );
  } catch (error) {
    console.error(`trace: ${describe(error)}`);
    return 1;
  }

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
        writeSync(fd, text);
      },
    };
    stop = traceStart(start, hash, sink);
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
