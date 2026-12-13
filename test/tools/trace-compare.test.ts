// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../tools/trace-compare.mjs', import.meta.url));
const START = fileURLToPath(new URL('../trace/irq.start.json', import.meta.url));
const HASH = createHash('sha256').update(readFileSync(START)).digest('hex');

const START64 = fileURLToPath(new URL('../trace/c64-golden.start.json', import.meta.url));
const HASH64 = createHash('sha256').update(readFileSync(START64)).digest('hex');
const COLUMNS64 = ['bus', 'cpu', 'vic', 'cia1', 'cia2', 'port'];

const COMMODORE_BOOT = fileURLToPath(new URL('../trace/commodore-boot.start.json', import.meta.url));
const ORACLE = fileURLToPath(
  new URL(`../../.cache/oracle/build/bin/oracle${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url),
);

/**
 * Room for each test's child process, node running tools/trace-compare.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 30_000;

/**
 * Room for the boot on Commodore's ROMs, 5,000,000 cycles that tools/trace-compare.mjs traces through the core and
 * the oracle. A conservative bound, not a measurement.
 */
const ROM_TIMEOUT = 300_000;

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

// A trace in scope `c64`, whose header carries the model.
function trace64(lines: string[], model = '6569'): string {
  const head = { v: 1, scope: 'c64', producer: 'ncode-c64 test', model, columns: COLUMNS64, start: HASH64 };
  return write('trace64.txt', `#ncode-c64-trace ${JSON.stringify(head)}\n${lines.map((l) => `${l}\n`).join('')}`);
}

// A frame file of four columns from column 104, with `rows` as the lines from line 16.
function frame(rows: string[], head = `#ncode-c64-frame 4 ${rows.length} 16 104`): string {
  return write('frame.txt', `${head}\n${rows.map((row) => `${row}\n`).join('')}`);
}

// Compares two equal traces in scope c64 and the frame files `ours` and `oracle`.
function compareFrames(ours: string, oracle: string) {
  const lines = [`0 b r fffc e2 00 ${tail()}`];
  return compare(trace64(lines), trace64(lines), {
    start: START64,
    extra: ['--ours-frame', ours, '--oracle-frame', oracle],
  });
}

// The `v`, `1`, `2` and `p` groups of a `c64` line, `irqs` and `ta` of the first CIA replaceable.
function tail(irqs = '70', ta = 'ffff'): string {
  return `v 138 01 ${irqs} 1 ${ta} ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17`;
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
    'tools/trace-lines.mjs',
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

describe('tools/trace-compare.mjs', { timeout: NODE_TIMEOUT }, () => {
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

  it('masks the address of a held line that waits for the cycle of a skip with when', () => {
    const ours = trace([S68, '2 b r 0801 ea 00', '3 b h 01fd -- 04', '4 b r 01fd ff 00', '5 b r 01fe 00 00']);
    const oracle = trace([S68, '2 b r 0801 ea 00', '3 b h ---- -- 04', '4 b n ---- -- 00', '5 b r 01fe 00 00']);

    const result = compare(ours, oracle, { skips: skips([entry()]) });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('equal, 5 cycles');
    expect(result.stdout).toContain('trace-compare: skip pla masked 2 lines (6502/v1/68.json)');
  });

  it('does not mask a held line that waits for the cycle before', () => {
    const ours = trace([S68, '2 b h 0801 -- 04', '3 b r 0801 ea 00']);
    const oracle = trace([S68, '2 b h ---- -- 04', '3 b r 0801 ea 00']);

    const result = compare(ours, oracle, { skips: skips([entry()]) });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('first difference at cycle 2');
    expect(result.stdout).toContain('trace-compare:   b.addr: ours 0801, oracle ----');
  });

  it('does not mask a held line that waits for the fetch after the instruction', () => {
    const cycle2 = '2 b r 0801 ea 00';
    const cycle4 = '4 b r 01fe 00 00';
    const ours = trace([S68, cycle2, '3 b r 01fd ff 00', cycle4, '5 b h 0801 -- 04']);
    const oracle = trace([S68, cycle2, '3 b n ---- -- 00', cycle4, '5 b h ---- -- 04']);

    const result = compare(ours, oracle, { skips: skips([entry()]) });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('first difference at cycle 5');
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

  it('exits 2 on a start state of a scope that is not compared', () => {
    const file = write('sid.start.json', JSON.stringify({ v: 1, scope: 'sid' }));
    const lines = plain(2);

    const result = compare(trace(lines), trace(lines), { start: file });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('is not compared');
  });

  it('exits 0 for two equal traces in scope c64', () => {
    const lines = [`0 b r fffc e2 00 ${tail()}`, `1 b r fffd fc 00 ${tail()}`];

    const result = compare(trace64(lines), trace64(lines), { start: START64 });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('equal, 2 cycles');
  });

  it('reports a difference in v.irqs by that name with both values', () => {
    const ours = [`0 b r fffc e2 00 ${tail('70')}`];
    const oracle = [`0 b r fffc e2 00 ${tail('71')}`];

    const result = compare(trace64(ours), trace64(oracle), { start: START64 });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('trace-compare:   v.irqs: ours 70, oracle 71');
    expect(result.stdout).not.toContain('1.ta');
  });

  it('masks 1.ta with a skip that names it', () => {
    const ours = [`0 b r fffc e2 00 ${tail('70', 'ffff')}`];
    const oracle = [`0 b r fffc e2 00 ${tail('70', 'fffe')}`];
    const unmasked = compare(trace64(ours), trace64(oracle), { start: START64 });
    const masked = compare(trace64(ours), trace64(oracle), {
      start: START64,
      skips: skips([entry({ id: 'cia1-ta', columns: ['1.ta'], when: undefined })]),
    });

    expect(unmasked.status).toBe(1);
    expect(unmasked.stdout).toContain('trace-compare:   1.ta: ours ffff, oracle fffe');
    expect(masked.status).toBe(0);
    expect(masked.stdout).toContain('skip cia1-ta masked 1 lines');
  });

  it('exits 2 when the models of the two headers differ', () => {
    const lines = [`0 b r fffc e2 00 ${tail()}`];

    const result = compare(trace64(lines, '6569'), trace64(lines, '6567'), { start: START64 });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('the headers differ in model');
  });

  it('starts the count of an instruction at the s line that follows an x line', () => {
    const lines = (cycle3: string) => [
      `0 b x ---- -- 00 ${tail()}`,
      `1 b s 0800 68 00 c 0800 00 00 00 fd 34 ${tail()}`,
      `2 b r 0801 ea 00 ${tail()}`,
      `${cycle3} ${tail()}`,
    ];
    const pla = skips([entry()]);

    const result = compare(trace64(lines('3 b r 01fd ff 00')), trace64(lines('3 b n ---- -- 00')), {
      start: START64,
      skips: pla,
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('skip pla masked 1 lines');
  });

  it('exits 0 and prints the size of the frame when the frames are equal', () => {
    const rows = ['e*4', 'e*1 6*3'];

    const result = compareFrames(frame(rows), frame(rows));

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('trace-compare: equal, 1 cycles');
    expect(result.stdout).toContain('trace-compare: frame equal, 4 by 2 pixels');
  });

  it("compares a frame's pixels, not how a row's runs are split", () => {
    const result = compareFrames(frame(['e*4']), frame(['e*1 e*3']));

    expect(result.status).toBe(0);
  });

  it('reports the first pixel of the frame that differs', () => {
    const result = compareFrames(frame(['e*4', 'e*1 6*3']), frame(['e*4', 'e*2 6*1 0*1']));

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      'trace-compare: first frame difference at line 17, column 105, X -7: ours 6, oracle e',
    );
  });

  it('counts the pixels of the frame that differ and prints the row of each side', () => {
    const result = compareFrames(frame(['e*4', 'e*1 6*3']), frame(['e*4', 'e*2 6*1 0*1']));

    const out = result.stdout.split('\n');
    const at = out.findIndex((line) => line.startsWith('trace-compare: first frame difference'));
    expect(out.slice(at + 1, at + 4)).toEqual([
      "trace-compare:   2 of the frame's 8 pixels differ",
      'trace-compare: ours:   e*1 6*3',
      'trace-compare: oracle: e*2 6*1 0*1',
    ]);
  });

  it('does not compare the frames when the traces differ', () => {
    const ours = [`0 b r fffc e2 00 ${tail('70')}`];
    const oracle = [`0 b r fffc e2 00 ${tail('71')}`];

    const result = compare(trace64(ours), trace64(oracle), {
      start: START64,
      extra: ['--ours-frame', frame(['e*4']), '--oracle-frame', frame(['6*4'])],
    });

    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain('frame');
  });

  const ABSENT = join(dir, 'absent.frame.txt');
  it.each([
    ['a file that is missing', ABSENT, `the ours frame ${ABSENT}: ENOENT`],
    ['no header', write('frame.txt', 'e*4\n'), 'the ours frame has no header'],
    [
      'fewer rows than its header names',
      frame(['e*4'], '#ncode-c64-frame 4 2 16 104'),
      'the ours frame does not hold 2 rows',
    ],
    ['a row that is too short', frame(['e*3']), 'line 16 of the ours frame is malformed: e*3'],
    ['a row that is too long', frame(['e*5']), 'line 16 of the ours frame is malformed: e*5'],
    ['a run that is no palette index', frame(['?*4']), 'line 16 of the ours frame is malformed: ?*4'],
  ])('exits 2 on a frame file with %s', (_label, file, text) => {
    const result = compareFrames(file, frame(['e*4']));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`trace-compare: ${text}`);
  });

  it('reads a frame file with CRLF line endings as one with LF', () => {
    const crlf = write('frame-crlf.txt', '#ncode-c64-frame 4 1 16 104\r\ne*4\r\n');

    const result = compareFrames(crlf, frame(['e*4']));

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('trace-compare: frame equal, 4 by 1 pixels');
  });

  it('names the oracle when its frame file is the malformed one', () => {
    const result = compareFrames(frame(['e*4']), frame(['e*3']));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('trace-compare: line 16 of the oracle frame is malformed: e*3');
  });

  it('exits 2 when the headers of the two frames differ', () => {
    const result = compareFrames(frame(['e*4']), frame(['e*4'], '#ncode-c64-frame 4 1 17 104'));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(
      'trace-compare: the frame headers differ: ours #ncode-c64-frame 4 1 16 104, oracle #ncode-c64-frame 4 1 17 104',
    );
  });

  it.each([
    ['--ours', '--oracle-frame', '--frame with --ours needs --ours-frame'],
    ['--oracle', '--ours-frame', '--frame with --oracle needs --oracle-frame'],
  ])('exits 2 on a stored trace for %s without its frame', (side, other, text) => {
    const result = spawnSync(process.execPath, [SCRIPT, START, side, trace(plain(2)), other, frame(['e*4'])], {
      encoding: 'utf8',
    });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`trace-compare: ${text}`);
  });

  it.each(['--ours-frame', '--oracle-frame'])('exits 2 on %s without a value', (option) => {
    const result = spawnSync(process.execPath, [SCRIPT, START, option], { encoding: 'utf8' });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`${option} needs a file`);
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

  it(`compares the boot on Commodore's ROMs equal to the oracle ${NEEDS_ROMS}`, { timeout: ROM_TIMEOUT }, (context) => {
    requireRoms(context);
    if (!existsSync(ORACLE)) {
      if (process.env.ORACLE_REQUIRED === '1') throw new Error('the oracle is not built, and ORACLE_REQUIRED is 1');
      context.skip('the oracle is not built: run node tools/oracle/fetch.mjs');
    }

    const result = spawnSync(process.execPath, [SCRIPT, COMMODORE_BOOT, '--require-oracle'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });

    expect(result.stdout).toContain('trace-compare: equal, 5000000 cycles');
    expect(result.status).toBe(0);
  });
});
