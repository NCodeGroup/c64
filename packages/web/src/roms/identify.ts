// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Identifies an image the user gives the ROM manager (docs/designs/emulator-design.md, section 9): by its size, which
// must be its slot's, then by its SHA-1 against the table of known dumps, with its CRC32 for the user. An image that
// matches no dump takes the kind of the slot the user put it in.

import { ROM_DUMPS, ROM_SIZES, type RomDump, type RomKind } from '../lookups/roms.ts';
import { crc32 } from './crc32.ts';

/** The ROM manager's slots, in the order the page shows them: one image of each kind. */
export const ROM_SLOTS: readonly RomKind[] = ['kernal', 'basic', 'chargen', 'drive'];

/** Each kind's name in the page's text, as the core's errors name the first three. */
export const ROM_KIND_NAMES: Readonly<Record<RomKind, string>> = {
  kernal: 'KERNAL',
  basic: 'BASIC',
  chargen: 'character ROM',
  drive: '1541 ROM',
};

/** An image the ROM manager stores, as its index lists it; `part` and `label` are null for an unknown dump. */
export interface RomRecord {
  readonly sha1: string;
  readonly crc32: string;
  readonly size: number;
  readonly kind: RomKind;
  readonly part: string | null;
  readonly label: string | null;
  readonly addedAt: string;
}

const HEX = 16;
const HEX_DIGITS_PER_BYTE = 2;

/** The SHA-1 of `bytes` as forty lower-case hexadecimal digits, as `ROM_DUMPS` writes it. */
export async function sha1Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
  return Array.from(digest, (byte) => byte.toString(HEX).padStart(HEX_DIGITS_PER_BYTE, '0')).join('');
}

/** Why `size` bytes cannot fill a slot of `kind`, in the words of the core's errors, or undefined where they can. */
export function sizeError(kind: RomKind, size: number): string | undefined {
  const expected = ROM_SIZES[kind];
  return size === expected ? undefined : `${ROM_KIND_NAMES[kind]} image is ${size} bytes, expected ${expected}`;
}

/**
 * The index entry of an image the user puts in `slot`, added at `addedAt`: named after the dump of `dumps` with its
 * SHA-1, whose kind it takes, or, where none has it, an unknown dump of the slot's kind. An image of another size than
 * the slot's is refused with a RangeError.
 */
export async function identifyRom(
  slot: RomKind,
  bytes: Uint8Array<ArrayBuffer>,
  addedAt: string,
  dumps: readonly RomDump[] = ROM_DUMPS,
): Promise<RomRecord> {
  const error = sizeError(slot, bytes.length);
  if (error !== undefined) {
    throw new RangeError(error);
  }
  const sha1 = await sha1Hex(bytes);
  const dump = dumps.find((row) => row.sha1 === sha1);
  return {
    sha1,
    crc32: crc32(bytes),
    size: bytes.length,
    kind: dump?.kind ?? slot,
    part: dump?.part ?? null,
    label: dump?.label ?? null,
    addedAt,
  };
}

/** What the page says of the image in a slot: its dump's part number and name, an unknown dump, or an empty slot. */
export function romIdentity(image: RomRecord | undefined): string {
  if (image === undefined) {
    return 'empty';
  }
  return image.part === null ? 'unknown dump' : `${image.part}, ${image.label}`;
}
