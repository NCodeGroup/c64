// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KERNAL_ADDITIVE_CHECKSUMS, ROM_DUMPS, ROM_SIZES, type RomKind } from '../../docs/lookups/roms.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { identifyRom, ROM_FILES } from '../../tools/roms.mjs';
import { NEEDS_ROMS, type RomSet, requireRoms } from '../roms.ts';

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
  it(`holds the four files, each at its kind's size and named by its dump or its SHA-1 ${NEEDS_ROMS}`, (context) => {
    const set = requireRoms(context);
    for (const file of ROM_FILES as { slot: keyof RomSet; name: string; kind: RomKind }[]) {
      const image = set[file.slot];
      const sha1 = createHash('sha1').update(image.bytes).digest('hex');
      expect(image.sha1, file.name).toBe(sha1);
      expect(image.bytes.length, file.name).toBe(ROM_SIZES[file.kind]);
      expect(image.dump, file.name).toEqual(ROM_DUMPS.find((row) => row.sha1 === sha1) ?? null);
    }
  });
});

describe('the repository', () => {
  it('tracks no ROM image', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const lock = JSON.parse(readFileSync(join(root, 'packages', 'web', 'assets.lock.json'), 'utf8')) as {
      assets: { sha256: string }[];
    };
    const names = new Set((ROM_FILES as { name: string }[]).map((file) => file.name));
    const sizes = new Set(Object.values(ROM_SIZES));
    const sha1s = new Set(ROM_DUMPS.map((row) => row.sha1));
    const sha256s = new Set(lock.assets.map((asset) => asset.sha256));
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0');
    const found: string[] = [];
    for (const path of tracked) {
      if (path === '') continue;
      const full = join(root, path);
      if (names.has(basename(path)) || path.endsWith('.rom')) {
        found.push(path);
      } else {
        let bytes: Uint8Array;
        try {
          bytes = readFileSync(full);
        } catch {
          continue; // deleted in the working tree, or a directory such as a submodule
        }
        if (!sizes.has(bytes.length)) continue;
        const { sha1 } = identifyRom(bytes) as { sha1: string };
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        if (sha1s.has(sha1) || sha256s.has(sha256)) found.push(path);
      }
    }
    expect(found).toEqual([]);
  });
});
