// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { C64_AT_THE_LIMITS, C64_REJECTS, c64StartText } from '../headless/c64-start-state-cases.ts';

const EXE = fileURLToPath(
  new URL(`../../.cache/oracle/build/bin/oracle${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url),
);
const START = fileURLToPath(new URL('../trace/irq.start.json', import.meta.url));
const GOLDEN = fileURLToPath(new URL('../trace/irq.golden.txt', import.meta.url));
const DORMANN_START = fileURLToPath(new URL('../trace/dormann.start.json', import.meta.url));
const DORMANN_GOLDEN = fileURLToPath(new URL('../trace/dormann.golden.txt', import.meta.url));
// c64-golden.golden.txt is the oracle's trace of c64-golden.start.json without its header line, as
// .cache/oracle/build/bin/oracle --start test/trace/c64-golden.start.json writes it (the test "writes the golden
// lines of the whole-machine start state"); the core's node tools/trace.mjs writes the same bytes
// (test/tools/trace.test.ts).
const C64_START = fileURLToPath(new URL('../trace/c64-golden.start.json', import.meta.url));
const C64_GOLDEN = fileURLToPath(new URL('../trace/c64-golden.golden.txt', import.meta.url));
const IMAGE = join(TEST_DATA, 'dormann', '6502_functional_test.bin');

const REQUIRED = process.env.ORACLE_REQUIRED === '1';

const dir = mkdtempSync(join(tmpdir(), 'c64-oracle-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(EXE, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
}

function golden(path: string): string {
  return `${readFileSync(path, 'utf8').replaceAll('\r\n', '\n').trimEnd()}\n`;
}

describe.skipIf(!existsSync(EXE) && !REQUIRED)('the oracle runner', () => {
  it('writes a header with the SHA-256 of the start-state file', () => {
    const result = run(['--start', START]);

    expect(result.status).toBe(0);
    const header = result.stdout.split('\n')[0] as string;
    expect(header).toMatch(
      /^#ncode-c64-trace \{"v":1,"scope":"cpu","producer":"virtualc64 [^"]+","columns":\["bus","cpu"\],"start":"[0-9a-f]{64}"\}$/,
    );
    const hash = createHash('sha256').update(readFileSync(START)).digest('hex');
    expect(header).toContain(`"start":"${hash}"`);
  });

  it('writes the golden lines of the interrupt start state', () => {
    const result = run(['--start', START]);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('\r');
    const lines = result.stdout.slice(result.stdout.indexOf('\n') + 1);
    expect(lines).toBe(golden(GOLDEN));
    expect(result.stderr).toContain('oracle: stopped after stop.cycles');
  });

  it('writes the same bytes to the --out file as to standard output', () => {
    const out = join(dir, 'irq.trace.txt');

    const piped = run(['--start', START]);
    const filed = run(['--start', START, '--out', out]);

    expect(filed.status).toBe(0);
    expect(filed.stdout).toBe('');
    expect(readFileSync(out, 'utf8')).toBe(piped.stdout);
  });

  it.skipIf(!existsSync(IMAGE) && !REQUIRE_TEST_DATA)("writes the first lines of Dormann's image", () => {
    expect(existsSync(IMAGE), 'run node tools/fetch-test-data.mjs dormann').toBe(true);
    const file = join(dir, 'dormann.start.json');
    const start = JSON.parse(readFileSync(DORMANN_START, 'utf8'));
    start.ram = { file: IMAGE };
    start.stop = { cycles: 40 };
    writeFileSync(file, JSON.stringify(start));

    const result = run(['--start', file]);

    expect(result.status).toBe(0);
    const lines = result.stdout.slice(result.stdout.indexOf('\n') + 1);
    expect(lines).toBe(golden(DORMANN_GOLDEN));
  });

  it('writes a header of scope c64 with the model and the six columns', () => {
    const result = run(['--start', C64_START]);

    expect(result.status).toBe(0);
    const header = result.stdout.split('\n')[0] as string;
    expect(header).toMatch(
      /^#ncode-c64-trace \{"v":1,"scope":"c64","producer":"virtualc64 [^"]+","model":"6569","columns":\["bus","cpu","vic","cia1","cia2","port"\],"start":"[0-9a-f]{64}"\}$/,
    );
  });

  it('writes the golden lines of the whole-machine start state', () => {
    const result = run(['--start', C64_START]);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('\r');
    const lines = result.stdout.slice(result.stdout.indexOf('\n') + 1);
    expect(lines).toBe(golden(C64_GOLDEN));
  });

  it('exits 1 on a start state of scope c64 whose model is not 6569', () => {
    const file = join(dir, 'model.start.json');
    const start = JSON.parse(readFileSync(C64_START, 'utf8'));
    start.model = '6567';
    writeFileSync(file, JSON.stringify(start));

    const result = run(['--start', file]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('start state: model: must be "6569"');
  });

  it.each(C64_REJECTS)(
    "exits 1 with the core's message on a start state of scope c64: $message",
    ({ overrides, message }) => {
      const file = join(dir, 'reject.start.json');
      writeFileSync(file, c64StartText(overrides));

      const result = run(['--start', file]);

      expect(result.status).toBe(1);
      expect(result.stderr.split('\n')[0]?.trimEnd()).toBe(`oracle: start state: ${message}`);
    },
  );

  it('accepts the start state of scope c64 at the limits', () => {
    const file = join(dir, 'limits.start.json');
    writeFileSync(file, c64StartText(C64_AT_THE_LIMITS));

    const result = run(['--start', file]);

    expect(result.status).toBe(0);
    expect(result.stderr).toContain('oracle: stopped after stop.cycles');
  });

  it('exits 1 on a reset in a cycle where the VIC-II pulls BA', () => {
    const file = join(dir, 'reset-ba.start.json');
    const start = JSON.parse(readFileSync(C64_START, 'utf8'));
    start.events = [{ cycle: 3226, type: 'reset' }];
    start.stop = { cycles: 3300 };
    writeFileSync(file, JSON.stringify(start));

    const result = run(['--start', file]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('falls where the VIC-II');
  });

  it('exits 1 on a start state whose version is wrong', () => {
    const file = join(dir, 'v2.start.json');
    writeFileSync(file, JSON.stringify({ v: 2 }));

    const result = run(['--start', file]);

    expect(result.status).toBe(1);
    expect(result.stderr.startsWith('oracle: start state: v:')).toBe(true);
  });

  it('exits 1 when the start file is missing', () => {
    const result = run(['--start', join(dir, 'absent.start.json')]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('oracle:');
  });

  it.each([
    ['no arguments', []],
    ['an unknown option', ['--bogus']],
    ['--start without a value', ['--start']],
  ] as [string, string[]][])('exits 2 on a usage error: %s', (_label, args) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('oracle:');
  });
});
