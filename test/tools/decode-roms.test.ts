// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { ROM_SIZES } from '../../docs/lookups/roms.ts';

const SCRIPT = fileURLToPath(new URL('../../tools/decode-roms.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/decode-roms.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: the 30 s that GIT_TIMEOUT gives git in test/tools/oracle-fetch.test.ts.
 */
const NODE_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-decode-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const IMAGES = {
  kernal: Buffer.alloc(ROM_SIZES.kernal, 0x4b),
  basic: Buffer.alloc(ROM_SIZES.basic, 0x42),
  chargen: Buffer.alloc(ROM_SIZES.chargen, 0x43),
  drive: Buffer.alloc(ROM_SIZES.drive, 0x44),
};

function secrets(): Record<string, string> {
  return {
    C64_ROM_KERNAL: IMAGES.kernal.toString('base64'),
    C64_ROM_BASIC: IMAGES.basic.toString('base64'),
    C64_ROM_CHARGEN: IMAGES.chargen.toString('base64'),
    C64_ROM_1541: IMAGES.drive.toString('base64'),
  };
}

// Runs the script with this process's environment, less every C64_ROM_ variable, plus `extra`.
let caseCount = 0;
function run(extra: Record<string, string | undefined>, args?: string[]) {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (!name.startsWith('C64_ROM_') && value !== undefined) env[name] = value;
  }
  for (const [name, value] of Object.entries(extra)) {
    if (value !== undefined) env[name] = value;
  }
  const out = join(dir, `out-${++caseCount}`);
  const result = spawnSync(process.execPath, [SCRIPT, ...(args ?? ['--out', out])], { encoding: 'utf8', env });
  return { ...result, out };
}

describe('tools/decode-roms.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('writes the four images from their secrets', () => {
    const result = run(secrets());

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`wrote kernal.bin, basic.bin, chargen.bin and dos1541.bin to ${result.out}`);
    expect(readFileSync(join(result.out, 'kernal.bin'))).toEqual(IMAGES.kernal);
    expect(readFileSync(join(result.out, 'basic.bin'))).toEqual(IMAGES.basic);
    expect(readFileSync(join(result.out, 'chargen.bin'))).toEqual(IMAGES.chargen);
    expect(readFileSync(join(result.out, 'dos1541.bin'))).toEqual(IMAGES.drive);
  });

  it('decodes base64 broken over lines', () => {
    const text = IMAGES.basic.toString('base64');
    const result = run({ ...secrets(), C64_ROM_BASIC: `${text.slice(0, 76)}\n${text.slice(76)}\n` });

    expect(result.status).toBe(0);
    expect(readFileSync(join(result.out, 'basic.bin'))).toEqual(IMAGES.basic);
  });

  it('exits 3 and writes nothing where a secret is unset, naming it', () => {
    const result = run({ ...secrets(), C64_ROM_1541: undefined });

    expect(result.status).toBe(3);
    expect(result.stdout).toContain("C64_ROM_1541 unset; the tests that need Commodore's ROMs are skipped");
    expect(existsSync(result.out)).toBe(false);
  });

  it('exits 3 where every secret is blank, naming them all', () => {
    const result = run({ C64_ROM_KERNAL: '', C64_ROM_BASIC: ' ', C64_ROM_CHARGEN: '', C64_ROM_1541: '' });

    expect(result.status).toBe(3);
    expect(result.stdout).toContain('C64_ROM_KERNAL, C64_ROM_BASIC, C64_ROM_CHARGEN, C64_ROM_1541 unset');
    expect(existsSync(result.out)).toBe(false);
  });

  it('exits 1 for a secret that is not base64, without printing it', () => {
    const result = run({ ...secrets(), C64_ROM_CHARGEN: 'not*base64!' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('decode-roms: C64_ROM_CHARGEN is not base64');
    expect(result.stderr).not.toContain('not*base64!');
    expect(existsSync(result.out)).toBe(false);
  });

  it('exits 1 for a secret of another size than its image', () => {
    const result = run({ ...secrets(), C64_ROM_KERNAL: IMAGES.chargen.toString('base64') });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('decode-roms: C64_ROM_KERNAL decodes to 4096 bytes; kernal.bin holds 8192');
    expect(existsSync(result.out)).toBe(false);
  });

  it.each([
    [[], 'usage: node tools/decode-roms.mjs --out <folder>'],
    [['--out'], '--out needs a folder'],
    [['--bogus'], 'unexpected argument --bogus'],
  ])('exits 2 for the arguments %j', (args, text) => {
    const result = run(secrets(), args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });
});
