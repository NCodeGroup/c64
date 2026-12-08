// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { ASSETS_FOLDER } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../tools/bench.mjs', import.meta.url));
const OPEN_ROMS_FETCHED = existsSync(join(ASSETS_FOLDER, 'roms', 'open-roms', 'kernal_generic.rom'));
const LOOP = [0x4c, 0x00, 0xe0]; // JMP $E000
const JAM = [0x02]; // a JAM opcode (docs/lookups/opcodes.ts)

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

/** A workload folder whose KERNAL starts at $E000 with `code`; BASIC and the character ROM are zeros. */
function workload(name: string, code: number[]): string {
  const folder = join(dir, name);
  mkdirSync(folder);
  const kernal = new Uint8Array(0x2000);
  kernal.set(code);
  kernal[0x1ffc] = 0x00; // the reset vector at $FFFC: $E000
  kernal[0x1ffd] = 0xe0;
  writeFileSync(join(folder, 'kernal.bin'), kernal);
  writeFileSync(join(folder, 'basic.bin'), new Uint8Array(0x2000));
  writeFileSync(join(folder, 'chargen.bin'), new Uint8Array(0x1000));
  return folder;
}

describe('tools/bench.mjs', () => {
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
