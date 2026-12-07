// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KERNAL_ADDITIVE_CHECKSUMS, ROM_DUMPS, ROM_SIZES } from '../../docs/lookups/roms.ts';

describe('ROM_DUMPS', () => {
  it('has 13 rows', () => {
    expect(ROM_DUMPS).toHaveLength(13);
  });

  it('has well-formed hashes', () => {
    for (const row of ROM_DUMPS) {
      expect(row.sha1, row.part).toMatch(/^[0-9a-f]{40}$/);
      expect(row.crc32, row.part).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it('has no hash twice', () => {
    expect(new Set(ROM_DUMPS.map((row) => row.sha1)).size).toBe(ROM_DUMPS.length);
    expect(new Set(ROM_DUMPS.map((row) => row.crc32)).size).toBe(ROM_DUMPS.length);
  });

  it('has the size of its kind', () => {
    for (const row of ROM_DUMPS) {
      expect(row.size, row.part).toBe(ROM_SIZES[row.kind]);
    }
  });

  it('has two SHA-1 sources exactly for the 7 KERNALs', () => {
    const kernals = ROM_DUMPS.filter((row) => row.kind === 'kernal');
    expect(kernals).toHaveLength(7);
    for (const row of ROM_DUMPS) {
      expect(row.sha1Sources, row.part).toBe(row.kind === 'kernal' ? 2 : 1);
    }
  });

  it('keys the additive checksums by a KERNAL part', () => {
    const parts = new Set(ROM_DUMPS.filter((row) => row.kind === 'kernal').map((row) => row.part));
    for (const key of Object.keys(KERNAL_ADDITIVE_CHECKSUMS)) {
      expect(parts.has(key), key).toBe(true);
    }
  });
});

describe('the local ROM folder', () => {
  const folder = process.env['C64_ROMS'];

  const names = ['kernal.bin', 'basic.bin', 'chargen.bin', 'dos1541.bin'];

  it.skipIf(!folder)('holds the four files, each a known dump (skipped where C64_ROMS is unset)', () => {
    const missing = names.filter((name) => !existsSync(join(folder ?? '', name)));
    expect(missing, `missing from ${folder}`).toEqual([]);
    for (const name of names) {
      const sha1 = createHash('sha1')
        .update(readFileSync(join(folder ?? '', name)))
        .digest('hex');
      const known = ROM_DUMPS.some((row) => row.sha1 === sha1);
      expect(known, `${name} has an unknown SHA-1: ${sha1}`).toBe(true);
    }
  });
});
