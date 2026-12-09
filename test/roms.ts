// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Gives a test Commodore's ROMs from the folder C64_ROMS names (ADR-1011, decisions 4 to 6). A test that needs them
// has NEEDS_ROMS in its name, so CI's ROM tests job, .github/workflows/roms.yml, runs it by name. Where C64_ROMS is
// unset the test is skipped with a message, unless ROMS_REQUIRED is 1, which fails it. Before the test runs, each
// image is named by its dump's part number, or by its SHA-1 when the table of known dumps lacks it.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'vitest';
import { OPCODES } from '../docs/lookups/opcodes.ts';
import { ROM_SIZES, type RomDump } from '../docs/lookups/roms.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { ASSETS_FOLDER, describeRom, ROMS_UNSET, readRomFolder, romFolder } from '../tools/roms.mjs';

/** True where tools/fetch-assets.mjs has fetched the Open ROMs. */
export const OPEN_ROMS_FETCHED: boolean = existsSync(join(ASSETS_FOLDER, 'roms', 'open-roms', 'kernal_generic.rom'));

/** The words in the name of every test that needs Commodore's ROMs. */
export const NEEDS_ROMS = '(needs C64_ROMS)';

/** True where a test that needs Commodore's ROMs fails instead of skipping when C64_ROMS is unset. */
export const ROMS_REQUIRED = process.env.ROMS_REQUIRED === '1';

export interface RomImage {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly sha1: string;
  readonly dump: RomDump | null;
}

export interface RomSet {
  readonly kernal: RomImage;
  readonly basic: RomImage;
  readonly chargen: RomImage;
  readonly dos1541: RomImage;
}

/** The images of the folder C64_ROMS names; skips the test, or fails it under ROMS_REQUIRED, where it is unset. */
export function requireRoms(context: TestContext): RomSet {
  const folder: string = romFolder();
  if (folder === '') {
    if (ROMS_REQUIRED) throw new Error(`${ROMS_UNSET}, and ROMS_REQUIRED is 1`);
    context.skip(ROMS_UNSET);
  }
  const set: RomSet = readRomFolder(folder);
  for (const image of Object.values(set)) console.log(describeRom(image));
  return set;
}

/** The documented NOP, `$EA` (docs/lookups/opcodes.ts). */
const NOP = OPCODES.find((o) => o.mnemonic === 'NOP' && o.mode === 'imp' && o.documented)!.code;

/** The KERNAL's first address (docs/references/c64-memory-map.md). */
const KERNAL_START = 0xe000;

/** The reset vector's low byte, then its high byte (docs/references/6510-cpu.md). */
const RESET_VECTOR = 0xfffc;

/**
 * Writes a ROM folder for a start state on "env" that needs none of Commodore's ROMs: a KERNAL of NOPs whose reset
 * vector points at its first byte, and BASIC, character and drive images of zeros, each at its kind's size.
 */
export function writeNopRoms(folder: string): void {
  mkdirSync(folder, { recursive: true });
  const kernal = new Uint8Array(ROM_SIZES.kernal).fill(NOP);
  kernal[RESET_VECTOR - KERNAL_START] = KERNAL_START & 0xff;
  kernal[RESET_VECTOR + 1 - KERNAL_START] = KERNAL_START >> 8;
  writeFileSync(join(folder, 'kernal.bin'), kernal);
  writeFileSync(join(folder, 'basic.bin'), new Uint8Array(ROM_SIZES.basic));
  writeFileSync(join(folder, 'chargen.bin'), new Uint8Array(ROM_SIZES.chargen));
  writeFileSync(join(folder, 'dos1541.bin'), new Uint8Array(ROM_SIZES.drive));
}

/** The environment with C64_ROMS set to `folder`, or without C64_ROMS when `folder` is undefined. */
export function romsEnv(folder?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (name.toUpperCase() !== 'C64_ROMS') env[name] = value;
  }
  return folder === undefined ? env : { ...env, C64_ROMS: folder };
}
