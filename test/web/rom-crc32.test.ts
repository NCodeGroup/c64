// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { crc32 as zlibCrc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ROM_SIZES } from '../../packages/web/src/lookups/roms.ts';
import { crc32 } from '../../packages/web/src/roms/crc32.ts';

/** CRC-32's check value: the CRC of the nine bytes of "123456789". */
const CHECK_TEXT = '123456789';
const CHECK_VALUE = 'cbf43926';
/** A byte whose CRC32 starts with three zero digits. */
const LEADING_ZEROS_BYTE = 38;
const LEADING_ZEROS_VALUE = '000f6a70';
const STEP = 131;
const LOW_BYTE = 0xff;

describe('crc32', () => {
  it('gives the check value of CRC-32 for "123456789"', () => {
    expect(crc32(new TextEncoder().encode(CHECK_TEXT))).toBe(CHECK_VALUE);
  });

  it('gives 00000000 for no bytes', () => {
    expect(crc32(new Uint8Array(0))).toBe('00000000');
  });

  it('writes a value below 0x10000000 with its leading zeros', () => {
    expect(crc32(Uint8Array.of(LEADING_ZEROS_BYTE))).toBe(LEADING_ZEROS_VALUE);
  });

  it("equals zlib's CRC32 over an image of a KERNAL's size", () => {
    const bytes = Uint8Array.from({ length: ROM_SIZES.kernal }, (_, index) => (index * STEP) & LOW_BYTE);
    expect(crc32(bytes)).toBe(zlibCrc32(bytes).toString(16).padStart(8, '0'));
  });
});
