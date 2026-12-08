// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../tools/trace-compare.mjs', import.meta.url));
const START = fileURLToPath(new URL('../trace/irq.start.json', import.meta.url));
const HASH = createHash('sha256').update(readFileSync(START)).digest('hex');

const dir = mkdtempSync(join(tmpdir(), 'c64-trace-compare-'));
let counter = 0;

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

interface Header {
  producer?: string;
  start?: string;
}

function header({ producer = 'ncode-c64 test', start = HASH }: Header = {}): string {
  return `#ncode-c64-trace ${JSON.stringify({ v: 1, scope: 'cpu', producer, columns: ['bus', 'cpu'], start })}`;
}

function write(name: string, text: string): string {
  const file = join(dir, `${counter++}-${name}`);
  writeFileSync(file, text);
  return file;
}

function trace(lines: string[], head: Header = {}): string {
  return write('trace.txt', `${header(head)}\n${lines.map((l) => `${l}\n`).join('')}`);
}

function plain(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${i} b r 0800 ea 00`);
}

function skips(entries: object[]): string {
  return write('skips.json', JSON.stringify({ v: 1, skips: entries }));
}

const NONE = skips([]);

// A copy of the files trace-compare.mjs and fetch.mjs read, in a folder of its own, so that fetch.mjs finds no built
// oracle there, whatever .cache/ holds; `lock` replaces the oracle's lock. Returns the copy of trace-compare.mjs.
function tree(lock?: string): string {
  const root = join(dir, `${counter++}-tree`);
  for (const file of [
    'tools/trace-compare.mjs',
    'tools/trace-runner.mjs',
    'tools/oracle/fetch.mjs',
    'tools/oracle/commands.mjs',
    'tools/oracle/oracle.lock.json',
    'test/data.lock.json',
  ]) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(ROOT, file), join(root, file));
  }
  if (lock !== undefined) writeFileSync(join(root, 'tools', 'oracle', 'oracle.lock.json'), lock);
  return join(root, 'tools', 'trace-compare.mjs');
}

// The environment without CI and with an empty PATH, so that fetch.mjs can't start git, and with `extra` added.
function noTools(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (!['PATH', 'CI'].includes(name.toUpperCase())) env[name] = value;
  }
  return { ...env, PATH: '', ...extra };
}

// Runs a copy of trace-compare.mjs with a stored trace for ours and none for the oracle, so that it starts fetch.mjs.
function compareWithoutOracle(script: string, env: NodeJS.ProcessEnv, extra: string[] = []) {
  return spawnSync(process.execPath, [script, START, '--ours', trace(plain(2)), '--skips', NONE, ...extra], {
    encoding: 'utf8',
    env,
  });
}

function compare(ours: string, oracle: string, options: { skips?: string; start?: string; extra?: string[] } = {}) {
  return spawnSync(
    process.execPath,
    [
      SCRIPT,
      options.start ?? START,
      '--ours',
      ours,
      '--oracle',
      oracle,
      '--skips',
      options.skips ?? NONE,
      ...(options.extra ?? []),
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
}

function entry(overrides: object = {}): object {
  return {
    id: 'pla',
    tests: ['*'],
    columns: ['b.k', 'b.addr', 'b.data'],
    when: { opcode: '68', cycle: 3 },
    reason: 'the oracle makes no access in cycle 3 of PLA',
    evidence: '6502/v1/68.json',
    ...overrides,
  };
}

const S68 = '1 b s 0800 68 00 c 0800 00 00 00 fd 34';
const S48 = '1 b s 0800 48 00 c 0800 00 00 00 fd 34';

function plaTraces(
  first: string,
  cycle2 = '2 b r 0801 ea 00',
  oursCycle3 = '3 b r 01fd ff 00',
  oracle3 = '3 b n ---- -- 00',
) {
  return {
    ours: trace([first, cycle2, oursCycle3]),
    oracle: trace([first, cycle2, oracle3]),
  };
}

describe('tools/trace-compare.mjs', () => {
  it('exits 0 and prints the number of cycles when the traces are equal', () => {
    const lines = plain(10);

    const result = compare(trace(lines), trace(lines));

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('trace-compare: equal, 10 cycles');
  });

  it('does not compare the producer', () => {
    const lines = plain(4);

    const result = compare(trace(lines, { producer: 'ncode-c64 1' }), trace(lines, { producer: 'virtualc64 6.2 abc' }));

    expect(result.status).toBe(0);
  });

  it('exits 2 when the start of the two headers differs', () => {
    const lines = plain(4);

    const result = compare(trace(lines), trace(lines, { start: 'f'.repeat(64) }));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('start');
  });

  it('exits 2 when the start is not the hash of the start-state file', () => {
    const lines = plain(4);
    const other = { start: 'f'.repeat(64) };

    const result = compare(trace(lines, other), trace(lines, other));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('SHA-256');
  });

  it('reports a difference in b.data with the cycle, both values and the 16 earlier lines of each side', () => {
    const lines = plain(21);
    const oracle = [...lines];
    oracle[20] = '20 b r 0800 eb 00';

    const result = compare(trace(lines), trace(oracle));

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('trace-compare: first difference at cycle 20');
    expect(result.stdout).toContain('trace-compare:   b.data: ours ea, oracle eb');
    expect(result.stdout).toContain('trace-compare: ours:   20 b r 0800 ea 00');
    expect(result.stdout).toContain('trace-compare: oracle: 20 b r 0800 eb 00');
    const out = result.stdout.split('\n');
    const ours = out.indexOf('trace-compare: ours, the 16 lines before:');
    const oracleAt = out.indexOf('trace-compare: oracle, the 16 lines before:');
    expect(oracleAt - ours - 1).toBe(16);
    expect(out[ours + 1]).toBe('trace-compare:   4 b r 0800 ea 00');
    expect(out[oracleAt - 1]).toBe('trace-compare:   19 b r 0800 ea 00');
  });

  it('prints the three lines before when the trace has only three and never the header', () => {
    const lines = plain(4);
    const oracle = [...lines];
    oracle[3] = '3 b r 0800 eb 00';

    const result = compare(trace(lines), trace(oracle));

    expect(result.status).toBe(1);
    const out = result.stdout.split('\n');
    const ours = out.indexOf('trace-compare: ours, the 16 lines before:');
    const oracleAt = out.indexOf('trace-compare: oracle, the 16 lines before:');
    expect(oracleAt - ours - 1).toBe(3);
    expect(result.stdout).not.toContain('#ncode-c64-trace   ');
    expect(out[ours + 1]).toBe('trace-compare:   0 b r 0800 ea 00');
  });

  it('names c.a when only the c group differs', () => {
    const ours = ['0 b s 0800 ea 00 c 0800 01 00 00 fd 34'];
    const oracle = ['0 b s 0800 ea 00 c 0800 02 00 00 fd 34'];

    const result = compare(trace(ours), trace(oracle));

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('trace-compare:   c.a: ours 01, oracle 02');
    expect(result.stdout).not.toContain('c.x');
  });

  it('reports b.k and every c field as (none) when an s line meets an r line', () => {
    const result = compare(trace(['0 b s 0800 ea 00 c 0800 01 02 03 fd 34']), trace(['0 b r 0800 ea 00']));

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('trace-compare:   b.k: ours s, oracle r');
    for (const [name, value] of [
      ['pc', '0800'],
      ['a', '01'],
      ['x', '02'],
      ['y', '03'],
      ['s', 'fd'],
      ['p', '34'],
    ]) {
      expect(result.stdout).toContain(`trace-compare:   c.${name}: ours ${value}, oracle (none)`);
    }
  });

  it('reports (end) when ours ends first', () => {
    const result = compare(trace(plain(3)), trace(plain(4)));

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('first difference at cycle 3');
    expect(result.stdout).toContain('(end)');
  });

  it('reports (end) when the oracle ends first', () => {
    const result = compare(trace(plain(4)), trace(plain(3)));

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('first difference at cycle 3');
    expect(result.stdout).toContain('(end)');
  });

  it('masks the columns of a skip with when, exits 0 and prints the skip with its count', () => {
    const { ours, oracle } = plaTraces(S68);

    const result = compare(ours, oracle, { skips: skips([entry()]) });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('equal, 3 cycles');
    expect(result.stdout).toContain(
      'trace-compare: skip pla masked 1 lines (6502/v1/68.json): the oracle makes no access in cycle 3 of PLA',
    );
  });

  it('does not mask the same line in cycle 2', () => {
    const a = trace([S68, '2 b r 01fd ff 00']);
    const b = trace([S68, '2 b n ---- -- 00']);

    const result = compare(a, b, { skips: skips([entry()]) });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('first difference at cycle 2');
  });

  it('does not mask the line after an s line with another opcode', () => {
    const { ours, oracle } = plaTraces(S48);

    const result = compare(ours, oracle, { skips: skips([entry()]) });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('first difference at cycle 3');
  });

  it('does not mask a line whose other columns differ too', () => {
    const { ours, oracle } = plaTraces(S68, '2 b r 0801 ea 00', '3 b r 01fd ff 00', '3 b n ---- -- 01');

    const result = compare(ours, oracle, { skips: skips([entry()]) });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('trace-compare:   b.lines: ours 00, oracle 01');
  });

  it('bounds a mask with from and to', () => {
    const { ours, oracle } = plaTraces(S68);

    const inside = compare(ours, oracle, { skips: skips([entry({ from: 3, to: 3 })]) });
    const before = compare(ours, oracle, { skips: skips([entry({ from: 4 })]) });
    const after = compare(ours, oracle, { skips: skips([entry({ to: 2 })]) });

    expect(inside.status).toBe(0);
    expect(before.status).toBe(1);
    expect(after.status).toBe(1);
  });

  it('does not mask when tests names another start state', () => {
    const { ours, oracle } = plaTraces(S68);

    const result = compare(ours, oracle, { skips: skips([entry({ tests: ['test/trace/other.start.json'] })]) });

    expect(result.status).toBe(1);
  });

  it.each([
    ['without evidence', { evidence: undefined }, 'evidence'],
    ['with an unknown column', { columns: ['b.zz'] }, 'unknown column'],
    ['with evidence that is not a file of the harte set', { evidence: '6502/v1/zz.json' }, 'harte'],
  ] as [string, object, string][])('exits 2 on a skips file %s', (_label, overrides, text) => {
    const lines = plain(2);

    const result = compare(trace(lines), trace(lines), { skips: skips([entry(overrides)]) });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });

  it('exits 2 on a duplicate id', () => {
    const lines = plain(2);

    const result = compare(trace(lines), trace(lines), { skips: skips([entry(), entry()]) });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('duplicate id');
  });

  it('exits 2 on a start state of another scope', () => {
    const file = write('c64.start.json', JSON.stringify({ v: 1, scope: 'c64' }));
    const lines = plain(2);

    const result = compare(trace(lines), trace(lines), { start: file });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('is not compared');
  });

  it('exits 2 without an argument', () => {
    const result = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('usage');
  });

  it('exits 2 on an unknown option', () => {
    const result = spawnSync(process.execPath, [SCRIPT, START, '--bogus'], { encoding: 'utf8' });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('unknown option --bogus');
  });

  it('finds the right cycle and the right lines in a trace of more than one chunk', () => {
    const lines = plain(20_001);
    const oracle = [...lines];
    oracle[20_000] = '20000 b r 0800 eb 00';

    const result = compare(trace(lines), trace(oracle));

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('first difference at cycle 20000');
    const out = result.stdout.split('\n');
    const ours = out.indexOf('trace-compare: ours, the 16 lines before:');
    expect(out[ours + 1]).toBe('trace-compare:   19984 b r 0800 ea 00');
    expect(out[ours + 16]).toBe('trace-compare:   19999 b r 0800 ea 00');
    expect(out[ours + 17]).toBe('trace-compare: oracle, the 16 lines before:');
  });

  it("skips the comparison with exit 0 when the oracle's tools are missing", () => {
    const result = compareWithoutOracle(tree(), noTools());

    expect(result.status).toBe(0);
    expect(result.stderr).toContain('oracle: git is missing');
    expect(result.stderr).toContain('trace-compare: skipped');
  });

  it("exits 2 when the oracle's tools are missing and --require-oracle is given", () => {
    const result = compareWithoutOracle(tree(), noTools(), ['--require-oracle']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('the oracle is required and its tools are missing');
  });

  it("exits 2 when the oracle's tools are missing and CI is true", () => {
    const result = compareWithoutOracle(tree(), noTools({ CI: 'true' }));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('the oracle is required and its tools are missing');
  });

  it('exits 2 when building the oracle fails', () => {
    const result = compareWithoutOracle(tree('{'), noTools());

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('trace-compare: building the oracle failed');
  });
});
