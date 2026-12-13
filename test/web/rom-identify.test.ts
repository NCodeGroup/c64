// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { crc32 as zlibCrc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ROM_SIZES, type RomDump, type RomKind } from '../../packages/web/src/lookups/roms.ts';
import { identifyRom, ROM_SLOTS, romIdentity, sha1Hex, sizeError } from '../../packages/web/src/roms/identify.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { ROM_FILES } from '../../tools/roms.mjs';
import { NEEDS_ROMS, type RomSet, requireRoms } from '../roms.ts';

/** SHA-1's test vector: the digest of the three bytes of "abc" (FIPS 180-4). */
const ABC_SHA1 = 'a9993e364706816aba3e25717850c26c9cd0d89d';
const ADDED_AT = '2026-12-13T00:00:00.000Z';
const SHORT_BYTES = 100;
const ZEROS = new Uint8Array(ROM_SIZES.kernal);
const ZEROS_SHA1 = createHash('sha1').update(ZEROS).digest('hex');
const ZEROS_CRC32 = zlibCrc32(ZEROS).toString(16).padStart(8, '0');
/** A dump the table lacks: a KERNAL of zeros, so a test can identify an image without Commodore's ROMs. */
const ZEROS_KERNAL: RomDump = {
  kind: 'kernal',
  part: 'test-01',
  label: 'KERNAL of zeros',
  size: ROM_SIZES.kernal,
  sha1: ZEROS_SHA1,
  crc32: ZEROS_CRC32,
  sha1Sources: 1,
  crc32Sources: 1,
};

describe('sha1Hex', () => {
  it('gives the SHA-1 of "abc" as forty lower-case hexadecimal digits', async () => {
    expect(await sha1Hex(new Uint8Array(new TextEncoder().encode('abc')))).toBe(ABC_SHA1);
  });
});

describe('sizeError', () => {
  it("accepts an image of its kind's size in each slot", () => {
    expect(ROM_SLOTS.map((kind) => sizeError(kind, ROM_SIZES[kind]))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("names the kind and both sizes of an image of another size than its slot's", () => {
    expect(sizeError('chargen', SHORT_BYTES)).toBe(`character ROM image is ${SHORT_BYTES} bytes, expected 4096`);
  });
});

describe('identifyRom', () => {
  it("refuses an image of another size than its slot's", async () => {
    await expect(identifyRom('kernal', new Uint8Array(SHORT_BYTES), ADDED_AT)).rejects.toEqual(
      new RangeError(`KERNAL image is ${SHORT_BYTES} bytes, expected 8192`),
    );
  });

  it('names an image after the dump with its SHA-1', async () => {
    expect(await identifyRom('kernal', ZEROS, ADDED_AT, [ZEROS_KERNAL])).toEqual({
      sha1: ZEROS_SHA1,
      crc32: ZEROS_CRC32,
      size: ROM_SIZES.kernal,
      kind: 'kernal',
      part: 'test-01',
      label: 'KERNAL of zeros',
      addedAt: ADDED_AT,
    });
  });

  it('names an image that matches no dump an unknown dump of its slot', async () => {
    expect(await identifyRom('basic', ZEROS, ADDED_AT, [])).toEqual({
      sha1: ZEROS_SHA1,
      crc32: ZEROS_CRC32,
      size: ROM_SIZES.basic,
      kind: 'basic',
      part: null,
      label: null,
      addedAt: ADDED_AT,
    });
  });

  it("takes the dump's kind over its slot's", async () => {
    expect((await identifyRom('basic', ZEROS, ADDED_AT, [ZEROS_KERNAL])).kind).toBe('kernal');
  });
});

describe('the local ROM folder', () => {
  it(`identifies each image as the table's dump, with its CRC32 ${NEEDS_ROMS}`, async (context) => {
    const set = requireRoms(context);
    for (const file of ROM_FILES as { slot: keyof RomSet; kind: RomKind }[]) {
      const image = set[file.slot];
      const record = await identifyRom(file.kind, new Uint8Array(image.bytes), ADDED_AT);
      const crc32 = zlibCrc32(image.bytes).toString(16).padStart(8, '0');
      expect([record.sha1, record.part, record.crc32], image.name).toEqual([
        image.sha1,
        image.dump?.part ?? null,
        image.dump?.crc32 ?? crc32,
      ]);
    }
  });
});

describe('romIdentity', () => {
  const record = {
    sha1: ZEROS_SHA1,
    crc32: ZEROS_CRC32,
    size: ROM_SIZES.kernal,
    kind: 'kernal',
    addedAt: ADDED_AT,
  } as const;

  it('names a known dump by its part number and name', () => {
    expect(romIdentity({ ...record, part: '901227-03', label: 'KERNAL revision 3' })).toBe(
      '901227-03, KERNAL revision 3',
    );
  });

  it('names an image that matches no dump an unknown dump', () => {
    expect(romIdentity({ ...record, part: null, label: null })).toBe('unknown dump');
  });

  it('names an empty slot', () => {
    expect(romIdentity(undefined)).toBe('empty');
  });
});
