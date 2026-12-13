// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { ROMS_UNSET } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { C64_AT_THE_LIMITS, C64_REJECTS, c64StartText } from '../headless/c64-start-state-cases.ts';
import { CYCLES_PER_FRAME } from '../machine-helpers.ts';
import { romsEnv, writeNopRoms } from '../roms.ts';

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
const PLA_HELD_START = fileURLToPath(new URL('../trace/c64-pla-held.start.json', import.meta.url));
const IMAGE = join(TEST_DATA, 'dormann', '6502_functional_test.bin');
const TRACE = fileURLToPath(new URL('../../tools/trace.mjs', import.meta.url));

const REQUIRED = process.env.ORACLE_REQUIRED === '1';

/**
 * Room for each test's child process, the oracle runner or node running tools/trace.mjs, while a full run loads the
 * machine. A conservative bound, not a measurement: see the test-timeout convention in
 * AGENTS.md.
 */
const RUNNER_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-oracle-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(EXE, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
}

// Writes a start state of scope c64 on "env" that runs `cycles` cycles; returns its path.
function envStart(cycles: number): string {
  const file = join(dir, `env-${cycles}.start.json`);
  writeFileSync(file, c64StartText({ roms: 'env', stop: { cycles } }));
  return file;
}

// Runs `command` with `args` where C64_ROMS names `folder`, or is unset when `folder` is undefined.
function runWithRoms(command: string, args: string[], folder?: string) {
  return spawnSync(command, args, { encoding: 'utf8', maxBuffer: 1 << 26, env: romsEnv(folder) });
}

// The CIAs' columns of a line while neither chip has been written to.
const C64_CHIPS = '1 ffff ffff 00 00 00 2 ffff ffff 00 00 00';

// Runs c64-golden.start.json with a reset event at `cycle` for `cycles` cycles; returns the lines after the header.
function resetLines(cycle: number, cycles: number): string[] {
  const file = join(dir, `reset-${cycle}.start.json`);
  const start = JSON.parse(readFileSync(C64_START, 'utf8'));
  start.events = [{ cycle, type: 'reset' }];
  start.stop = { cycles };
  writeFileSync(file, JSON.stringify(start));
  const result = run(['--start', file]);
  expect(result.status).toBe(0);
  return result.stdout.split('\n').slice(1);
}

// Writes a start state on the Open ROMs whose program holds `color` in the border colour, $D020, for `cycles` cycles:
// LDA #color; STA $D020; JMP *, behind the cartridge header that starts it. Returns its path.
function borderStart(color: number, cycles: number): string {
  const file = join(dir, `border-${color}-${cycles}.start.json`);
  const header = [0x09, 0x80, 0x09, 0x80, 0xc3, 0xc2, 0xcd, 0x38, 0x30];
  const program = [0xa9, color, 0x8d, 0x20, 0xd0, 0x4c, 0x0e, 0x80];
  writeFileSync(
    file,
    c64StartText({ inject: [{ cycle: 0, address: 0x8000, bytes: [...header, ...program] }], stop: { cycles } }),
  );
  return file;
}

function golden(path: string): string {
  return `${readFileSync(path, 'utf8').replaceAll('\r\n', '\n').trimEnd()}\n`;
}

describe.skipIf(!existsSync(EXE) && !REQUIRED)('the oracle runner', { timeout: RUNNER_TIMEOUT }, () => {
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

  it('exits 1 when it cannot write the trace', () => {
    const file = join(dir, 'read-only.trace.txt');
    writeFileSync(file, '');
    // A standard output opened for reading only, so every write to it fails, on Linux and Windows alike.
    const fd = openSync(file, 'r');
    try {
      const result = spawnSync(EXE, ['--start', START], { encoding: 'utf8', stdio: ['ignore', fd, 'pipe'] });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('oracle: cannot write the trace');
    } finally {
      closeSync(fd);
    }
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

  it('holds the CPU from a PLA whose third cycle falls under BA low until the cycle of its dummy read', () => {
    const result = run(['--start', PLA_HELD_START]);

    expect(result.status).toBe(0);
    const lines = result.stdout.split('\n').slice(1);
    const chips = '1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17';
    expect(lines[6246]).toBe(`6246 b s 800f 68 00 c 800f 00 00 00 ff 37 v 063 0a 71 ${chips}`);
    expect(lines[6247]).toBe(`6247 b r 8010 48 00 v 063 0b 71 ${chips}`);
    expect(lines[6248]).toBe(`6248 b h ---- -- 04 v 063 0c 71 ${chips}`);
    expect(lines[6290]).toBe(`6290 b h ---- -- 0c v 063 36 71 ${chips}`);
    expect(lines[6291]).toBe(`6291 b n ---- -- 00 v 063 37 71 ${chips}`);
    expect(lines[6292]).toBe(`6292 b r 0100 00 00 v 063 38 71 ${chips}`);
    expect(lines[6293]).toBe(`6293 b s 8010 48 00 c 8010 00 00 00 00 37 v 063 39 71 ${chips}`);
    // 15 PLAs meet BA's fall in their third cycle, each held for 43 cycles.
    expect(lines.filter((line) => line.includes(' b h ---- ')).length).toBe(645);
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

  it('exits 1 on a start state on "env" where C64_ROMS is unset', () => {
    const result = runWithRoms(EXE, ['--start', envStart(10)]);

    expect(result.status).toBe(1);
    expect(result.stderr.split('\n')[0]?.trimEnd()).toBe(`oracle: ${ROMS_UNSET}`);
  });

  it('exits 1 on a start state on "env" where C64_ROMS is blank', () => {
    const result = runWithRoms(EXE, ['--start', envStart(10)], '  ');

    expect(result.status).toBe(1);
    expect(result.stderr.split('\n')[0]?.trimEnd()).toBe(`oracle: ${ROMS_UNSET}`);
  });

  it('reads the folder C64_ROMS names with blanks around it', () => {
    const folder = join(dir, 'padded-roms');
    writeNopRoms(folder);

    const result = runWithRoms(EXE, ['--start', envStart(10)], ` ${folder} `);

    expect(result.status).toBe(0);
  });

  it('exits 1 on a start state on "env" whose folder has no chargen.bin', () => {
    const folder = join(dir, 'no-chargen');
    writeNopRoms(folder);
    rmSync(join(folder, 'chargen.bin'));

    const result = runWithRoms(EXE, ['--start', envStart(10)], folder);

    expect(result.status).toBe(1);
    expect(result.stderr.split('\n')[0]?.trimEnd()).toBe(`oracle: C64_ROMS: ${folder} has no chargen.bin`);
  });

  it('exits 1 on a start state on "env" whose basic.bin is not 8,192 bytes', () => {
    const folder = join(dir, 'short-basic');
    writeNopRoms(folder);
    writeFileSync(join(folder, 'basic.bin'), new Uint8Array(100));

    const result = runWithRoms(EXE, ['--start', envStart(10)], folder);

    expect(result.status).toBe(1);
    expect(result.stderr.split('\n')[0]?.trimEnd()).toBe(
      'oracle: C64_ROMS: basic.bin holds 100 bytes; a basic image holds 8192',
    );
  });

  it('writes the lines of tools/trace.mjs for a start state on "env" on the images of the folder C64_ROMS names', () => {
    const folder = join(dir, 'nop-roms');
    writeNopRoms(folder);
    const start = envStart(2000);

    const oracle = runWithRoms(EXE, ['--start', start], folder);
    const ours = runWithRoms(process.execPath, [TRACE, '--start', start], folder);

    expect(oracle.status).toBe(0);
    expect(ours.status).toBe(0);
    const lines = oracle.stdout.slice(oracle.stdout.indexOf('\n') + 1);
    expect(lines.split('\n')[2]!.startsWith('2 b s e000 ea 00 c e000 00 00 00 fd 34 ')).toBe(true);
    expect(lines).toBe(ours.stdout.slice(ours.stdout.indexOf('\n') + 1));
  });

  it("writes the frame file's header and one row for each of the 284 lines", () => {
    const frame = join(dir, 'frame-header.txt');

    const result = run(['--start', borderStart(0, 2 * CYCLES_PER_FRAME), '--frame', frame]);

    expect(result.status).toBe(0);
    const pieces = readFileSync(frame, 'utf8').split('\n');
    expect(pieces[0]).toBe('#ncode-c64-frame 384 284 16 104');
    expect(pieces).toHaveLength(286);
    expect(pieces[285]).toBe('');
  });

  it.each(Array.from({ length: 16 }, (_, color) => color))('writes border colour %i as its palette index', (color) => {
    const frame = join(dir, `frame-color-${color}.txt`);

    const result = run(['--start', borderStart(color, 2 * CYCLES_PER_FRAME), '--frame', frame]);

    expect(result.status).toBe(0);
    expect(readFileSync(frame, 'utf8').split('\n')[1]).toBe(`${color.toString(16)}*384`);
  });

  it('writes the trace it writes without --frame', () => {
    const start = borderStart(1, CYCLES_PER_FRAME + 100);

    const plain = run(['--start', start]);
    const framed = run(['--start', start, '--frame', join(dir, 'frame-trace.txt')]);

    expect(plain.status).toBe(0);
    expect(framed.stdout).toBe(plain.stdout);
  });

  it('exits 1 on --frame for a run that ends before its first frame is complete', () => {
    const result = run(['--start', borderStart(0, CYCLES_PER_FRAME - 1), '--frame', join(dir, 'frame-short.txt')]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('oracle: the run ends before its first frame is complete');
  });

  it('exits 2 on --frame with a start state of scope cpu', () => {
    const result = run(['--start', START, '--frame', join(dir, 'frame-cpu.txt')]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('oracle: --frame needs a start state of scope c64');
  });

  it('exits 1 when the --frame file cannot be opened', () => {
    const frame = join(dir, 'no-such-folder', 'frame.txt');

    const result = run(['--start', borderStart(0, CYCLES_PER_FRAME), '--frame', frame]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`oracle: cannot write ${frame}`);
  });

  // The soft reset zeroes the CPU's line masks, and the runner pulls the VIC-II's bits again
  // (docs/designs/emulator-design.md, section 11.3). The core's lines of the same cycles are held in
  // test/headless/c64-start-states.test.ts.
  it('holds the reset sequence of a reset in a cycle where the VIC-II pulls BA', () => {
    const lines = resetLines(3226, 3275);

    expect(lines[3225]).toBe(`3225 b h ---- -- 04 v 033 0d 70 ${C64_CHIPS} p 2f 35`);
    expect(lines[3226]).toBe(`3226 b x ---- -- 04 v 033 0e 70 ${C64_CHIPS} p 00 17`);
    expect(lines[3266]).toBe(`3266 b x ---- -- 0c v 033 36 70 ${C64_CHIPS} p 00 17`);
    expect(lines[3267]).toBe(`3267 b x ---- -- 00 v 033 37 70 ${C64_CHIPS} p 00 17`);
    expect(lines[3271]).toBe(`3271 b x ---- -- 00 v 033 3b 70 ${C64_CHIPS} p 00 17`);
    expect(lines[3272]).toBe(`3272 b r fffc e2 00 v 033 3c 70 ${C64_CHIPS} p 00 17`);
    expect(lines[3273]).toBe(`3273 b r fffd fc 00 v 033 3d 70 ${C64_CHIPS} p 00 17`);
    expect(lines[3274]).toBe(`3274 b s fce2 78 00 c fce2 35 00 00 fc b5 v 033 3e 70 ${C64_CHIPS} p 00 17`);
  });

  it('holds the vector read of a reset in a cycle where BA falls at the read of $FFFC', () => {
    const lines = resetLines(4227, 4278);

    expect(lines[4231]).toBe(`4231 b x ---- -- 00 v 043 0b 70 ${C64_CHIPS} p 00 17`);
    expect(lines[4232]).toBe(`4232 b h fffc -- 04 v 043 0c 70 ${C64_CHIPS} p 00 17`);
    expect(lines[4274]).toBe(`4274 b h fffc -- 0c v 043 36 70 ${C64_CHIPS} p 00 17`);
    expect(lines[4275]).toBe(`4275 b r fffc e2 00 v 043 37 70 ${C64_CHIPS} p 00 17`);
    expect(lines[4276]).toBe(`4276 b r fffd fc 00 v 043 38 70 ${C64_CHIPS} p 00 17`);
    expect(lines[4277]).toBe(`4277 b s fce2 78 00 c fce2 45 00 00 fc b5 v 043 39 70 ${C64_CHIPS} p 00 17`);
  });

  it('keeps the interrupt line low across a reset in a cycle where the VIC-II asserts its interrupt', () => {
    const lines = resetLines(145, 153);

    expect(lines[144]).toBe(`144 b r 0400 00 01 v 002 13 f1 ${C64_CHIPS} p 2f 35`);
    expect(lines[145]).toBe(`145 b x ---- -- 01 v 002 14 f1 ${C64_CHIPS} p 00 17`);
    expect(lines[149]).toBe(`149 b x ---- -- 01 v 002 18 f1 ${C64_CHIPS} p 00 17`);
    expect(lines[150]).toBe(`150 b r fffc e2 01 v 002 19 f1 ${C64_CHIPS} p 00 17`);
    expect(lines[151]).toBe(`151 b r fffd fc 01 v 002 1a f1 ${C64_CHIPS} p 00 17`);
    expect(lines[152]).toBe(`152 b s fce2 78 01 c fce2 01 00 00 fc 35 v 002 1b f1 ${C64_CHIPS} p 00 17`);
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
    ['--frame without a value', ['--start', START, '--frame']],
  ] as [string, string[]][])('exits 2 on a usage error: %s', (_label, args) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('oracle:');
  });
});
