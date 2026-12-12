// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { JAM, LOOP, workload as makeWorkload } from './workload.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../tools/bench-compare.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/bench-compare.mjs, which measures the checkout and its base,
 * while a full run loads the machine. A conservative bound, not a measurement: twice the 30 s of
 * the other tools tests, since a test can run the benchmark twice (see the test-timeout convention in AGENTS.md).
 */
const BENCH_TIMEOUT = 60_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-compare-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8' });
}

const workload = (name: string, code: number[]) => makeWorkload(dir, name, code);

describe('tools/bench-compare.mjs', { timeout: BENCH_TIMEOUT }, () => {
  it('compares the checkout with a base folder and passes equal code', () => {
    const result = run(['--base-dir', ROOT, '--pairs', '2', '--frames', '2', '--workload', workload('equal', LOOP)]);

    expect([0, 1]).toContain(result.status);
    expect(result.stdout).toMatch(/^pal: .*the median of 2 pairs/m);
    expect(result.stdout).toMatch(/^ntsc: .*the median of 2 pairs/m);
    expect(result.stdout).toContain('reported, not gated');
  });

  it('extracts the revision --base names and compares with it', () => {
    const result = run(['--base', 'HEAD', '--pairs', '1', '--frames', '2', '--workload', workload('head', LOOP)]);

    expect([0, 1]).toContain(result.status);
    expect(result.stdout).toContain('bench-compare: the base is HEAD');
    expect(result.stdout).toContain('the median of 1 pair ');
  });

  it('passes --exempt to the gate, which says that the change is exempt and passes', () => {
    const result = run([
      '--base-dir',
      ROOT,
      '--pairs',
      '1',
      '--frames',
      '2',
      '--workload',
      workload('exempt', LOOP),
      '--exempt',
    ]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('bench-gate: the change is exempt from the 10% gate');
  });

  it("measures the head alone and passes when the base can't run the benchmark", () => {
    mkdirSync(join(dir, 'empty'));

    const result = run([
      '--base-dir',
      join(dir, 'empty'),
      '--pairs',
      '1',
      '--frames',
      '2',
      '--workload',
      workload('alone', LOOP),
    ]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('not comparable');
    expect(result.stdout).toContain('"avgMsPerFrame"');
    expect(result.stdout).not.toContain('the median of');
  });

  it("exits 1 when the head's run fails", () => {
    const result = run(['--base-dir', ROOT, '--pairs', '1', '--frames', '2', '--workload', workload('jam', JAM)]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("the head's run failed");
  });

  it("exits 2 when git doesn't know the base", () => {
    const result = run(['--base', 'no-such-revision', '--frames', '2']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('bench-compare:');
  });

  it.each([
    ['--pairs', '0'],
    ['--frames', 'x'],
    ['--base'],
    ['--base-dir'],
    ['--workload'],
    ['--bogus'],
    ['stray'],
    ['--base', 'HEAD', '--base-dir', '.'],
  ])('exits 2 on a usage error: %s', (...args) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('bench-compare:');
  });
});
