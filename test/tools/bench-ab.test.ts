// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { JAM, LOOP, workload as makeWorkload } from './workload.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../tools/bench-ab.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/bench-ab.mjs, which loads two cores, while a full run loads
 * the machine. A conservative bound, not a measurement: the 30 s of the other tools tests (see the test-timeout
 * convention in AGENTS.md).
 */
const NODE_TIMEOUT = 30_000;

/** The start of a line of the comparison: the standard, its median ratio and quartiles, three rounds of two frames. */
const LINE =
  /^(pal|ntsc): head\/base \d+\.\d{3} \(quartiles \d+\.\d{3} to \d+\.\d{3}\), the median of 3 rounds of 2 frames /;

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-ab-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8' });
}

const workload = (name: string, code: number[]) => makeWorkload(dir, name, code);

describe('tools/bench-ab.mjs', { timeout: NODE_TIMEOUT }, () => {
  it("prints each standard's median ratio and quartiles over the rounds", () => {
    const result = run(['--base-dir', ROOT, '--rounds', '3', '--frames', '2', '--workload', workload('equal', LOOP)]);

    expect(result.status).toBe(0);
    expect(
      result.stdout
        .trimEnd()
        .split('\n')
        .map((line) => LINE.exec(line)?.[1]),
    ).toEqual(['pal', 'ntsc']);
  });

  it('names one round and one frame in the singular', () => {
    const result = run(['--base-dir', ROOT, '--rounds', '1', '--frames', '1', '--workload', workload('one', LOOP)]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('the median of 1 round of 1 frame (reported, not gated)');
  });

  it('exits 1 when the workload jams', () => {
    const result = run(['--base-dir', ROOT, '--rounds', '1', '--frames', '1', '--workload', workload('jam', JAM)]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('bench-ab: the workload jammed');
  });

  it('exits 1 when the workload folder lacks an image', () => {
    const folder = workload('no-chargen', LOOP);
    rmSync(join(folder, 'chargen.bin'));

    const result = run(['--base-dir', ROOT, '--rounds', '1', '--frames', '1', '--workload', folder]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('bench-ab: cannot read the workload');
  });

  it('exits 3 when the folder --base-dir names holds no core', () => {
    mkdirSync(join(dir, 'empty'));

    const result = run(['--base-dir', join(dir, 'empty'), '--rounds', '1', '--frames', '1']);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain("bench-ab: cannot load the base's core at");
  });

  it('exits 3 when the core --base-dir names exports no C64Machine or STOP_JAM', () => {
    const folder = join(dir, 'shapeless');
    mkdirSync(join(folder, 'packages/core/src'), { recursive: true });
    writeFileSync(join(folder, 'packages/core/src/machine.ts'), 'export const NOTHING = 0;\n');
    const reason = 'it exports no C64Machine with setRoms and runPlain, or no STOP_JAM';

    const result = run(['--base-dir', folder, '--rounds', '1', '--frames', '1']);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain(`bench-ab: cannot load the base's core at ${folder}: ${reason}\n`);
  });

  it.each([
    { args: [], message: '--base-dir is required' },
    { args: ['--base-dir'], message: '--base-dir needs a folder' },
    { args: ['--workload'], message: '--workload needs a folder' },
    { args: ['--base-dir', '.', '--rounds', '0'], message: '--rounds 0 is not a positive integer' },
    { args: ['--base-dir', '.', '--frames', 'x'], message: '--frames x is not a positive integer' },
    { args: ['--base-dir', '.', '--rounds'], message: '--rounds needs a number' },
    { args: ['--base-dir', '.', '--bogus'], message: 'unknown option --bogus' },
    { args: ['--base-dir', '.', 'stray'], message: 'unexpected argument stray' },
  ])('exits 2 with "$message" on $args', ({ args, message }) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`bench-ab: ${message}\n`);
  });
});
