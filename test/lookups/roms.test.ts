// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KERNAL_ADDITIVE_CHECKSUMS, ROM_DUMPS, ROM_SIZES, type RomKind } from '../../packages/web/src/lookups/roms.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { identifyRom, ROM_FILES, readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { NEEDS_ROMS, OPEN_ROMS_FETCHED, type RomSet, requireRoms } from '../roms.ts';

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

  it('has one SHA-1 source for the 1540 alone', () => {
    const single = ROM_DUMPS.filter((row) => row.sha1Sources === 1).map((row) => row.part);
    expect(single).toEqual(['325302+3-01']);
  });

  it('has one CRC32 source for the C64 Games System KERNAL and the 1540 alone', () => {
    const single = ROM_DUMPS.filter((row) => row.crc32Sources === 1).map((row) => row.part);
    expect(single).toEqual(['390852-01', '325302+3-01']);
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

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ROM_NAMES = new Set((ROM_FILES as { name: string }[]).map((file) => file.name));
const IMAGE_SIZES = new Set(Object.values(ROM_SIZES));
const DUMP_SHA1S = new Set(ROM_DUMPS.map((row) => row.sha1));
const ASSETS_LOCK = JSON.parse(readFileSync(join(ROOT, 'packages', 'web', 'assets.lock.json'), 'utf8')) as {
  assets: { sha256: string }[];
};
const ASSET_SHA256S = new Set(ASSETS_LOCK.assets.map((asset) => asset.sha256));
/** Room for git ls-files and a stat of every tracked file while a full run loads the machine. */
const SCAN_TIMEOUT = 30_000;

/**
 * The paths among `paths`, relative to `root`, that hold a ROM image: a file named as one of ROM_FILES or ending in
 * .rom, or one whose bytes are a dump ROM_DUMPS lists or an asset of packages/web/assets.lock.json. `read` reads the
 * bytes of a file.
 */
function romImages(root: string, paths: readonly string[], read = (full: string): Uint8Array => readFileSync(full)) {
  const found: string[] = [];
  for (const path of paths) {
    if (path === '') continue;
    const full = join(root, path);
    if (ROM_NAMES.has(basename(path)) || path.endsWith('.rom')) {
      found.push(path);
      continue;
    }
    // A path the working tree has deleted, a directory such as a submodule, or a file of another size holds no image.
    const stats = statSync(full, { throwIfNoEntry: false });
    if (stats === undefined || !stats.isFile() || !IMAGE_SIZES.has(stats.size)) continue;
    const bytes = read(full);
    const { sha1 } = identifyRom(bytes) as { sha1: string };
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (DUMP_SHA1S.has(sha1) || ASSET_SHA256S.has(sha256)) found.push(path);
  }
  return found;
}

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)('romImages', () => {
  // A ROM's name, a .rom, the Open ROMs' KERNAL under another name, zeros of a KERNAL's size, a small file, a folder
  // and a path the working tree has deleted.
  const paths = ['kernal.bin', 'a.rom', 'renamed.bin', 'zeros.bin', 'small.bin', 'sub', 'gone.bin', ''];
  let folder = '';

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'rom-images-'));
    writeFileSync(join(folder, 'kernal.bin'), new Uint8Array(1));
    writeFileSync(join(folder, 'a.rom'), new Uint8Array(1));
    writeFileSync(join(folder, 'renamed.bin'), (readOpenRoms() as { kernal: Uint8Array }).kernal);
    writeFileSync(join(folder, 'zeros.bin'), new Uint8Array(ROM_SIZES.kernal));
    writeFileSync(join(folder, 'small.bin'), new Uint8Array(1));
    mkdirSync(join(folder, 'sub'));
  });

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('finds an image by its name, by its extension and by its bytes', () => {
    expect(romImages(folder, paths)).toEqual(['kernal.bin', 'a.rom', 'renamed.bin']);
  });

  it('reads only the files of a ROM image’s size', () => {
    const reads: string[] = [];
    romImages(folder, paths, (full) => {
      reads.push(basename(full));
      return readFileSync(full);
    });
    expect(reads, 'reads a file only when its size is a ROM image’s').toEqual(['renamed.bin', 'zeros.bin']);
  });
});

describe('the repository', () => {
  it('tracks no ROM image', { timeout: SCAN_TIMEOUT }, () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0');
    expect(romImages(ROOT, tracked)).toEqual([]);
  });
});
