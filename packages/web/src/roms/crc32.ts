// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The CRC32 the ROM manager shows beside each image's identity (docs/designs/emulator-design.md, section 9): the
// CRC-32 that zlib's crc32 computes, which docs/references/rom-checksums.md gives for each known dump, reflected, with
// the polynomial 0xEDB88320 and an initial value and final XOR of 0xFFFFFFFF.

/** CRC-32's polynomial, reflected. */
const POLYNOMIAL = 0xedb88320;
/** CRC-32's initial value and final XOR. */
const ALL_ONES = 0xffffffff;
const BITS_PER_BYTE = 8;
const BYTE_VALUES = 256;
const LOW_BYTE = 0xff;
const HEX = 16;
/** The hexadecimal digits of a 32-bit value. */
const HEX_DIGITS = 8;

/** The CRC of each byte value, which the loop of `crc32` folds in one byte at a time. */
const TABLE = (() => {
  const table = new Uint32Array(BYTE_VALUES);
  for (let value = 0; value < BYTE_VALUES; value++) {
    let crc = value;
    for (let bit = 0; bit < BITS_PER_BYTE; bit++) {
      crc = crc & 1 ? POLYNOMIAL ^ (crc >>> 1) : crc >>> 1;
    }
    table[value] = crc;
  }
  return table;
})();

/** The CRC32 of `bytes` as eight lower-case hexadecimal digits, as `ROM_DUMPS` writes it. */
export function crc32(bytes: Uint8Array): string {
  let crc = ALL_ONES;
  for (const byte of bytes) {
    crc = (TABLE[(crc ^ byte) & LOW_BYTE] as number) ^ (crc >>> BITS_PER_BYTE);
  }
  return ((crc ^ ALL_ONES) >>> 0).toString(HEX).padStart(HEX_DIGITS, '0');
}
