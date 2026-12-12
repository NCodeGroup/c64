// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { JAM, LOOP, workload as makeWorkload } from './workload.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../tools/bench.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/bench.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: the 30 s that GIT_TIMEOUT gives git in test/tools/oracle-fetch.test.ts.
 */
const NODE_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

const workload = (name: string, code: number[]) => makeWorkload(dir, name, code);

describe('tools/bench.mjs', { timeout: NODE_TIMEOUT }, () => {
  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'measures two frames of each standard on the Open ROMs, prints the result and writes it to --out',
    () => {
      const out = join(dir, 'result.json');

      const result = run(['--frames', '2', '--runs', '1', '--out', out]);

      expect(result.status).toBe(0);
      const printed = JSON.parse(result.stdout);
      expect(printed).toEqual(JSON.parse(readFileSync(out, 'utf8')));
      expect(printed.v).toBe(1);
      expect(printed.workload).toBe('open-roms');
      expect(printed.runs).toBe(1);
      expect(Object.keys(printed)).toEqual(['v', 'workload', 'runs', 'machine', 'pal', 'ntsc']);
      expect(printed.pal.frames).toBe(2);
      expect(printed.pal.cyclesPerFrame).toBe(19656);
      expect(printed.ntsc.frames).toBe(2);
      expect(printed.ntsc.cyclesPerFrame).toBe(17095);
      for (const standard of [printed.pal, printed.ntsc]) {
        expect(standard.avgMsPerFrame).toBeGreaterThan(0);
        expect(standard.worstMsPerFrame).toBeGreaterThan(0);
        expect(Object.keys(standard)).toEqual(['frames', 'cyclesPerFrame', 'avgMsPerFrame', 'worstMsPerFrame']);
        expect(standard.worstMsPerFrame).toBeGreaterThanOrEqual(standard.avgMsPerFrame);
      }
    },
  );

  it('runs three times on the workload --workload names and reports both', () => {
    const folder = workload('loop', LOOP);

    const result = run(['--workload', folder, '--frames', '1', '--runs', '3']);

    expect(result.status).toBe(0);
    const printed = JSON.parse(result.stdout);
    expect(printed.runs).toBe(3);
    expect(printed.workload).toBe(folder);
  });

  it('exits 1 when the workload jams', () => {
    const result = run(['--workload', workload('jam', JAM), '--frames', '1', '--runs', '1']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('the workload jammed');
  });

  it('exits 1 when the workload folder lacks an image', () => {
    const folder = workload('no-chargen', LOOP);
    rmSync(join(folder, 'chargen.bin'));

    const result = run(['--workload', folder, '--frames', '1', '--runs', '1']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('bench: cannot read the workload');
  });

  it('measures the core of the checkout --core names', () => {
    const result = run(['--core', ROOT, '--workload', workload('core', LOOP), '--frames', '2', '--runs', '1']);

    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).pal.avgMsPerFrame).toBeGreaterThan(0);
  });

  it('exits 3 when the folder --core names holds no core', () => {
    mkdirSync(join(dir, 'empty'));

    const result = run(['--core', join(dir, 'empty'), '--frames', '1', '--runs', '1']);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain('cannot load the core at');
  });

  it.each([['--runs', '0'], ['--frames', 'x'], ['--workload'], ['--core'], ['--bogus']])(
    'exits 2 on a usage error: %s',
    (...args) => {
      const result = run(args);

      expect(result.status).toBe(2);
      expect(result.stderr).toContain('bench:');
    },
  );
});
