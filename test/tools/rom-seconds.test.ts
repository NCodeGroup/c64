// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/rom-seconds.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/rom-seconds.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-rom-seconds-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

let counter = 0;

function write(lines: string[], eol = '\n'): string {
  const path = join(dir, `log-${counter++}.txt`);
  writeFileSync(path, `${lines.join(eol)}${eol}`);
  return path;
}

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

/** A line of a CI log, its time stamp and the reporter's colours included, for a test that took `ms`. */
function line(mark: string, file: string, name: string, ms: number): string {
  const colour = `\u001b[32m${mark}\u001b[39m`;
  return `2026-12-12T03:30:51.8906709Z  ${colour} ${file}\u001b[2m > \u001b[22m${name} (needs C64_ROMS) ${ms}ms`;
}

const CPU = 'test/vice/vice-cpu.test.ts';
const DISK = 'test/lorenz/lorenz-1.test.ts';

describe('tools/rom-seconds.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('prints the median of each program scaled to the first log, and the mean of the short ones', () => {
    const first = write([
      line('✓', CPU, "VICE's CPU programs > CPU/a/slow.prg on the old CIA writes $00 to $D7FF", 4000),
      line('✓', DISK, "Lorenz's suite, disk 1 > start writes $00 to $D7FF", 1000),
      line('✓', DISK, "Lorenz's suite, disk 1 > ldab writes $00 to $D7FF", 500),
      line('↓', DISK, "Lorenz's suite, disk 1 > ldaz runs in another part of ROMS_SHARD", 0),
      ' ✓ test/tools/trace-compare.test.ts > compares the boot (needs C64_ROMS) 12000ms',
    ]);
    const second = write([
      line('×', CPU, "VICE's CPU programs > CPU/a/slow.prg on the old CIA fails as #92 records", 10000),
      line('✓', DISK, "Lorenz's suite, disk 1 > start writes $00 to $D7FF", 2000),
      line('✓', CPU, "VICE's CPU programs > CPU/b/new.prg on the new CIA writes $00 to $D7FF", 6000),
    ]);
    const result = run([first, second]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    // The second log took 12000 ms for the 5000 ms its shared programs took in the first, so it is scaled by 5/12.
    expect(result.stdout).toBe(
      ["  'vice:CPU/a/slow.prg,old': 4.1,", "  'vice:CPU/b/new.prg,new': 2.5,", '// DEFAULT_ROM_SECONDS: 0.7', ''].join(
        '\n',
      ),
    );
  });

  it('lists the programs of at least --min seconds', () => {
    const log = write([line('✓', DISK, "Lorenz's suite, disk 1 > start writes $00 to $D7FF", 1000)]);
    const result = run(['--min', '0.5', log]);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("  'lorenz:start': 1,\n// DEFAULT_ROM_SECONDS: 0\n");
  });

  it('reads a log whose lines end in CRLF as it reads one whose lines end in LF', () => {
    const lines = [line('✓', DISK, "Lorenz's suite, disk 1 > start writes $00 to $D7FF", 1000)];
    const lf = run(['--min', '0.5', write(lines)]);
    const crlf = run(['--min', '0.5', write(lines, '\r\n')]);
    expect(crlf.status).toBe(0);
    expect(crlf.stdout).toBe(lf.stdout);
    expect(crlf.stdout).toBe("  'lorenz:start': 1,\n// DEFAULT_ROM_SECONDS: 0\n");
  });

  it('reads a log that writes each escape character as ^[, as gh run view --log prints one', () => {
    const lines = [line('✓', DISK, "Lorenz's suite, disk 1 > start writes $00 to $D7FF", 1000)];
    const escaped = run(['--min', '0.5', write(lines)]);
    const shown = lines.map((text) => `ROM tests (1/3)\tUNKNOWN STEP\t${text.replaceAll('\u001b', '^[')}`);
    const caret = run(['--min', '0.5', write(shown)]);
    expect(caret.status).toBe(0);
    expect(caret.stdout).toBe(escaped.stdout);
    expect(caret.stdout).toBe("  'lorenz:start': 1,\n// DEFAULT_ROM_SECONDS: 0\n");
  });

  it.each<[string[], string]>([
    [[], 'rom-seconds: usage: node tools/rom-seconds.mjs'],
    [['--min'], 'rom-seconds: --min needs a number of seconds'],
    [['log.txt', '--min'], 'rom-seconds: --min needs a number of seconds'],
    [['--min', 'two', 'log.txt'], 'rom-seconds: --min needs a number of seconds'],
  ])('exits 2 on the arguments %j', (args, message) => {
    const result = run(args);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(message);
  });

  it('exits 1 when a log cannot be read', () => {
    const result = run([join(dir, 'missing.txt')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('rom-seconds: cannot read');
  });

  it('exits 1 when a log holds no time of a program', () => {
    const result = run([write(['nothing here'])]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("holds no time of a program of Lorenz's suite or VICE's");
  });

  it('exits 1 when a log shares no program with the first', () => {
    const first = write([line('✓', DISK, "Lorenz's suite, disk 1 > start writes $00 to $D7FF", 1000)]);
    const other = write([line('✓', DISK, "Lorenz's suite, disk 1 > ldab writes $00 to $D7FF", 1000)]);
    const result = run([first, other]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`shares no program with ${first}`);
  });
});
