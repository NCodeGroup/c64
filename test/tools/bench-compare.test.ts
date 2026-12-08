// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = fileURLToPath(new URL('../../tools/bench-compare.mjs', import.meta.url));

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-compare-'));
const LOOP = [0x4c, 0x00, 0xe0]; // JMP $E000
const JAM = [0x02]; // a JAM opcode (docs/lookups/opcodes.ts)

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8' });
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

describe('tools/bench-compare.mjs', () => {
  it('compares the checkout with a base folder and passes equal code', { timeout: 60000 }, () => {
    const result = run(['--base-dir', ROOT, '--pairs', '2', '--frames', '2', '--workload', workload('equal', LOOP)]);

    expect([0, 1]).toContain(result.status);
    expect(result.stdout).toMatch(/^pal: .*the median of 2 pairs/m);
    expect(result.stdout).toMatch(/^ntsc: .*the median of 2 pairs/m);
    expect(result.stdout).toContain('reported, not gated');
  });

  it('extracts the revision --base names and compares with it', { timeout: 60000 }, () => {
    const result = run(['--base', 'HEAD', '--pairs', '1', '--frames', '2', '--workload', workload('head', LOOP)]);

    expect([0, 1]).toContain(result.status);
    expect(result.stdout).toContain('bench-compare: the base is HEAD');
    expect(result.stdout).toContain('the median of 1 pair ');
  });

  it("measures the head alone and passes when the base can't run the benchmark", { timeout: 60000 }, () => {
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

  it("exits 1 when the head's run fails", { timeout: 60000 }, () => {
    const result = run(['--base-dir', ROOT, '--pairs', '1', '--frames', '2', '--workload', workload('jam', JAM)]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("the head's run failed");
  });

  it("exits 2 when git doesn't know the base", { timeout: 60000 }, () => {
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
