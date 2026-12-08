// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { CORE_VERSION } from '../../packages/core/src/index.ts';

const SCRIPT = fileURLToPath(new URL('../../tools/trace.mjs', import.meta.url));
const START = fileURLToPath(new URL('../trace/irq.start.json', import.meta.url));
const GOLDEN = fileURLToPath(new URL('../trace/irq.golden.txt', import.meta.url));

const dir = mkdtempSync(join(tmpdir(), 'c64-trace-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

function expected(): string {
  const hash = createHash('sha256').update(readFileSync(START)).digest('hex');
  const header = `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"${hash}"}`;
  const lines = readFileSync(GOLDEN, 'utf8').replaceAll('\r\n', '\n').trimEnd();
  return `${header}\n${lines}\n`;
}

describe('tools/trace.mjs', () => {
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

  it('exits 1 when the --out file cannot be opened', () => {
    const result = run(['--start', START, '--out', join(dir, 'no-such-folder', 'trace.txt')]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('trace:');
  });
});
