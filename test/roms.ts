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
import { DEFAULT_ROM_SECONDS, ROM_SECONDS } from './rom-seconds.ts';

/** True where tools/fetch-assets.mjs has fetched the Open ROMs. */
export const OPEN_ROMS_FETCHED: boolean = existsSync(join(ASSETS_FOLDER, 'roms', 'open-roms', 'kernal_generic.rom'));

/** The words in the name of every test that needs Commodore's ROMs. */
export const NEEDS_ROMS = '(needs C64_ROMS)';

/** True where a test that needs Commodore's ROMs fails instead of skipping when C64_ROMS is unset. */
export const ROMS_REQUIRED = process.env.ROMS_REQUIRED === '1';

/** The part of the suites' ROM tests a run takes: the `index`th of `count` parts, counted from 1. */
export interface RomShard {
  readonly index: number;
  readonly count: number;
}

/** `<index>/<count>`, as vitest's --shard writes a part, such as `1/2`. */
const SHARD = /^([1-9][0-9]*)\/([1-9][0-9]*)$/;

/**
 * Parses ROMS_SHARD: unset or empty is the whole of each suite, part 1 of 1; otherwise `<index>/<count>`, with the
 * index from 1 to the count. CI's ROM tests workflow, .github/workflows/roms.yml, runs the parts 1/2 and 2/2 side by
 * side.
 */
export function parseRomShard(text: string | undefined): RomShard {
  if (text === undefined || text === '') return { index: 1, count: 1 };
  const match = SHARD.exec(text);
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (match === null || index > count) {
    throw new Error(`ROMS_SHARD is ${text}, not <index>/<count> with the index from 1 to the count, such as 1/2`);
  }
  return { index, count };
}

/** The part of the suites this run takes, from ROMS_SHARD. */
export const ROMS_SHARD: RomShard = parseRomShard(process.env.ROMS_SHARD);

/** The end of the name of a suite's test that another part of ROMS_SHARD runs. */
export const OTHER_SHARD = 'runs in another part of ROMS_SHARD';

/**
 * True where a suite's test at `position`, counted from 0 among the tests of its `describe` that run, is in `shard`.
 * The parts take turns, so each takes every count-th test and a folder's slow programs spread over the parts.
 */
export function inRomShard(position: number, shard: RomShard = ROMS_SHARD): boolean {
  return position % shard.count === shard.index - 1;
}

/** The seconds the program of `key` is expected to take in CI: its entry of ROM_SECONDS, or DEFAULT_ROM_SECONDS. */
export function romSeconds(key: string): number {
  return Object.hasOwn(ROM_SECONDS, key) ? ROM_SECONDS[key]! : DEFAULT_ROM_SECONDS;
}

/**
 * The part, from 1 to `count`, that runs each of a `describe`'s programs, given by their keys in the order they run.
 * The longest program goes first, each to the part whose programs so far take the fewest seconds, the lowest such part
 * on a tie, and of programs that take as long the earlier goes first. Each part's seconds then differ from another's by
 * at most the longest program's, so the parts of a test file, whose tests run one after another, take about as long.
 */
export function assignRomShards(
  keys: readonly string[],
  count: number,
  seconds: (key: string) => number = romSeconds,
): number[] {
  const parts: number[] = keys.map(() => 1);
  const loads: number[] = Array.from({ length: count }, () => 0);
  const order = keys
    .map((key, index) => ({ index, time: seconds(key) }))
    .sort((a, b) => b.time - a.time || a.index - b.index);
  for (const { index, time } of order) {
    let part = 0;
    for (let other = 1; other < count; other++) {
      if (loads[other]! < loads[part]!) part = other;
    }
    loads[part] = loads[part]! + time;
    parts[index] = part + 1;
  }
  return parts;
}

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
