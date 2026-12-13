// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { CORE_VERSION } from '../../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { ROMS_UNSET } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { CYCLES_PER_FRAME } from '../machine-helpers.ts';
import { c64StartText } from '../headless/c64-start-state-cases.ts';
import { OPEN_ROMS_FETCHED, romsEnv, writeNopRoms } from '../roms.ts';

const SCRIPT = fileURLToPath(new URL('../../tools/trace.mjs', import.meta.url));
const START = fileURLToPath(new URL('../trace/irq.start.json', import.meta.url));
const GOLDEN = fileURLToPath(new URL('../trace/irq.golden.txt', import.meta.url));
const C64_START = fileURLToPath(new URL('../trace/c64-golden.start.json', import.meta.url));
const C64_GOLDEN = fileURLToPath(new URL('../trace/c64-golden.golden.txt', import.meta.url));
const SHORT_WRITES = fileURLToPath(new URL('./short-writes.mjs', import.meta.url));
const WRITE_FAILS = fileURLToPath(new URL('./write-fails.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/trace.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-trace-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

// A start state of scope c64 on "env" that runs `cycles` cycles, written to the test's folder.
function envStart(cycles: number): string {
  const file = join(dir, `env-${cycles}.start.json`);
  writeFileSync(file, c64StartText({ roms: 'env', stop: { cycles } }));
  return file;
}

// Runs the script with `args` on a folder of ROMs that hold only NOPs, which needs no fetched file.
function runOnNopRoms(args: string[]) {
  const folder = join(dir, 'nop-roms');
  writeNopRoms(folder);
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', maxBuffer: 1 << 26, env: romsEnv(folder) });
}

function expected(): string {
  const hash = createHash('sha256').update(readFileSync(START)).digest('hex');
  const header = `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"${hash}"}`;
  const lines = readFileSync(GOLDEN, 'utf8').replaceAll('\r\n', '\n').trimEnd();
  return `${header}\n${lines}\n`;
}

function expectedC64(): string {
  const hash = createHash('sha256').update(readFileSync(C64_START)).digest('hex');
  const header = `#ncode-c64-trace {"v":1,"scope":"c64","producer":"ncode-c64 ${CORE_VERSION}","model":"6569","columns":["bus","cpu","vic","cia1","cia2","port"],"start":"${hash}"}`;
  const lines = readFileSync(C64_GOLDEN, 'utf8').replaceAll('\r\n', '\n').trimEnd();
  return `${header}\n${lines}\n`;
}

describe('tools/trace.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('writes the header and the golden lines of the interrupt start state to standard output', () => {
    const result = run(['--start', START]);

    expect(result.status).toBe(0);
    expect(result.stdout.split('\n')[0]).toBe(expected().split('\n')[0]);
    expect(result.stdout).toBe(expected());
    expect(result.stderr).toContain('trace: stopped after stop.cycles');
  });

  it('writes the same text to the --out file and nothing to standard output', () => {
    const out = join(dir, 'irq.trace.txt');

    const result = run(['--start', START, '--out', out]);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(readFileSync(out, 'utf8')).toBe(expected());
  });

  it('writes the whole trace when a write takes only part of the text, none of it, or fails with EAGAIN', () => {
    const out = join(dir, 'short-writes.trace.txt');

    const result = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(SHORT_WRITES).href, SCRIPT, '--start', START, '--out', out],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(0);
    expect(readFileSync(out, 'utf8')).toBe(expected());
  });

  it('exits 1 when a write fails with an error other than EAGAIN', () => {
    const out = join(dir, 'write-fails.trace.txt');

    const result = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(WRITE_FAILS).href, SCRIPT, '--start', START, '--out', out],
      { encoding: 'utf8' },
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('trace: EIO: i/o error, write');
  });

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'writes the header and the golden lines of the whole-machine start state to standard output',
    () => {
      const result = run(['--start', C64_START]);

      expect(result.status).toBe(0);
      expect(result.stdout.split('\n')[0]).toBe(expectedC64().split('\n')[0]);
      expect(result.stdout).toBe(expectedC64());
      expect(result.stderr).toContain('trace: stopped after stop.cycles');
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'writes the whole-machine trace to the --out file and nothing to standard output',
    () => {
      const out = join(dir, 'c64.trace.txt');

      const result = run(['--start', C64_START, '--out', out]);

      expect(result.status).toBe(0);
      expect(result.stdout).toBe('');
      expect(readFileSync(out, 'utf8')).toBe(expectedC64());
    },
  );

  it('exits 1 on a whole-machine start state whose model is not 6569', () => {
    const file = join(dir, 'c64-6567.start.json');
    const state = JSON.parse(readFileSync(C64_START, 'utf8')) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ ...state, model: '6567' }));

    const result = run(['--start', file]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('start state: model: must be "6569"');
  });

  it('exits 1 on a start state on "env" where C64_ROMS is unset', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--start', envStart(10)], { encoding: 'utf8', env: romsEnv() });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`trace: ${ROMS_UNSET}`);
  });

  it('runs a start state on "env" on the images of the folder C64_ROMS names', () => {
    const folder = join(dir, 'nop-roms');
    writeNopRoms(folder);

    const result = spawnSync(process.execPath, [SCRIPT, '--start', envStart(10)], {
      encoding: 'utf8',
      env: romsEnv(folder),
    });

    expect(result.status).toBe(0);
    const lines = result.stdout.split('\n');
    expect(lines[1]!.startsWith('0 b r fffc 00 00 ')).toBe(true);
    expect(lines[2]!.startsWith('1 b r fffd e0 00 ')).toBe(true);
    expect(lines[3]!.startsWith('2 b s e000 ea 00 c e000 00 00 00 fd 34 ')).toBe(true);
  });

  it('reports a stop by pcLoop', () => {
    const file = join(dir, 'loop.start.json');
    writeFileSync(
      file,
      JSON.stringify({
        v: 1,
        scope: 'cpu',
        ram: { pattern: 'blocks', period: 128, first: 0, second: 255 },
        columns: ['bus', 'cpu'],
        inject: [{ cycle: 0, address: 0x0800, bytes: [0x4c, 0x00, 0x08] }],
        vector: 0x0800,
        stop: { cycles: 1000, pcLoop: true },
      }),
    );

    const result = run(['--start', file]);

    expect(result.status).toBe(0);
    expect(result.stderr).toContain('trace: stopped by pcLoop');
  });

  it.each([
    ['no arguments', [], 'usage'],
    ['--start without a value', ['--start'], '--start needs a file'],
    ['--out without a value', ['--start', START, '--out'], '--out needs a file'],
    ['--frame without a value', ['--start', START, '--frame'], '--frame needs a file'],
    ['an unknown option', ['--bogus'], 'unknown option --bogus'],
    ['a positional argument', ['--start', START, 'extra'], 'unexpected argument extra'],
  ] as [string, string[], string][])('exits 2 on a usage error: %s', (_label, args, text) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });

  it('exits 1 on a start state whose version is wrong', () => {
    const file = join(dir, 'v2.start.json');
    writeFileSync(file, JSON.stringify({ v: 2 }));

    const result = run(['--start', file]);

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/v:/);
  });

  it('exits 1 when the start file is missing', () => {
    const result = run(['--start', join(dir, 'absent.start.json')]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('trace:');
  });

  it('exits 1 when the start state names a RAM file that is missing', () => {
    const file = join(dir, 'missing-ram.start.json');
    writeFileSync(
      file,
      JSON.stringify({
        v: 1,
        scope: 'cpu',
        ram: { file: 'no-such-image.bin' },
        columns: ['bus', 'cpu'],
        stop: { cycles: 10 },
      }),
    );

    const result = run(['--start', file]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('no-such-image.bin');
  });

  it('writes the last whole frame of the run to the --frame file', () => {
    const frame = join(dir, 'last.frame.txt');

    const result = runOnNopRoms(['--start', envStart(2 * CYCLES_PER_FRAME + 100), '--frame', frame]);

    expect(result.status).toBe(0);
    expect(readFileSync(frame, 'utf8')).toBe(`#ncode-c64-frame 384 284 16 104\n${'0*384\n'.repeat(284)}`);
  });

  it('exits 1 on --frame for a run that ends before its first frame is complete', () => {
    const frame = join(dir, 'short.frame.txt');

    const result = runOnNopRoms(['--start', envStart(CYCLES_PER_FRAME - 1), '--frame', frame]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('trace: the run ends before its first frame is complete');
  });

  it('exits 2 on --frame with a start state of scope cpu', () => {
    const frame = join(dir, 'cpu.frame.txt');

    const result = run(['--start', START, '--frame', frame]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('trace: --frame needs a start state of scope c64');
  });

  it('exits 1 when the --frame file cannot be written', () => {
    const frame = join(dir, 'no-such-folder', 'frame.txt');

    const result = runOnNopRoms(['--start', envStart(CYCLES_PER_FRAME), '--frame', frame]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('no-such-folder');
  });

  it('exits 1 when the --out file cannot be opened', () => {
    const result = run(['--start', START, '--out', join(dir, 'no-such-folder', 'trace.txt')]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('trace:');
  });
});
