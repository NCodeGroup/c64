// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads the ROM images the headless runner and the tests run on: Commodore's from the folder C64_ROMS names, outside
// every repository, each identified by its SHA-1 in packages/web/src/lookups/roms.ts (ADR-1011, decisions 4 and 6),
// and the Open ROMs from the folder tools/fetch-assets.mjs fills, each checked against the SHA-256 in
// packages/web/assets.lock.json (ADR-1012, ADR-1013).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROM_DUMPS, ROM_SIZES } from '../packages/web/src/lookups/roms.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The four files of the folder C64_ROMS names, in slot order, with the kind of image each holds. */
export const ROM_FILES = Object.freeze([
  Object.freeze({ slot: 'kernal', name: 'kernal.bin', kind: 'kernal' }),
  Object.freeze({ slot: 'basic', name: 'basic.bin', kind: 'basic' }),
  Object.freeze({ slot: 'chargen', name: 'chargen.bin', kind: 'chargen' }),
  Object.freeze({ slot: 'dos1541', name: 'dos1541.bin', kind: 'drive' }),
]);

/** The note a test prints when it skips because C64_ROMS is unset. */
export const ROMS_UNSET =
  'C64_ROMS is unset: set it to the folder that holds kernal.bin, basic.bin, chargen.bin and dos1541.bin';

/** The lock of the assets tools/fetch-assets.mjs fetches. */
export const ASSETS_LOCK = join(ROOT, 'packages', 'web', 'assets.lock.json');

/** The folder tools/fetch-assets.mjs fetches the assets into. */
export const ASSETS_FOLDER = join(ROOT, 'packages', 'web', 'public');

/** The lock's ids of the Open ROMs, by slot. */
export const OPEN_ROMS = Object.freeze({
  kernal: 'open-roms-kernal',
  basic: 'open-roms-basic',
  chargen: 'open-roms-chargen',
});

/** The folder C64_ROMS names, trimmed, or '' where it is unset. */
export function romFolder(env = process.env) {
  return typeof env.C64_ROMS === 'string' ? env.C64_ROMS.trim() : '';
}

/** The lowercase hexadecimal SHA-1 of an image, and the known dump with that SHA-1, or null. */
export function identifyRom(bytes) {
  const sha1 = createHash('sha1').update(bytes).digest('hex');
  return { sha1, dump: ROM_DUMPS.find((row) => row.sha1 === sha1) ?? null };
}

/** The error codes of a path that names no file: nothing at its end, or a file where one of its folders should be. */
const MISSING = Object.freeze(['ENOENT', 'ENOTDIR']);

/**
 * Reads an image, its path resolved against the working folder, and refuses it with the message `missing` where the
 * path names no file; any other error is thrown as it is.
 */
function readImage(path, missing) {
  try {
    return new Uint8Array(readFileSync(resolve(process.cwd(), path)));
  } catch (error) {
    if (MISSING.includes(error?.code)) throw new Error(missing);
    throw error;
  }
}

/** The three files of ROM_FILES the machine runs, without the drive's dos1541.bin. */
const MACHINE_ROM_FILES = Object.freeze(ROM_FILES.filter((file) => file.slot !== 'dos1541'));

/**
 * Reads the images `files` names, all four of ROM_FILES where it is left out, from a folder, refusing a missing file, a
 * wrong size and a known dump of another kind.
 */
export function readRomFolder(folder, files = ROM_FILES) {
  const set = {};
  for (const { slot, name, kind } of files) {
    const bytes = readImage(join(folder, name), `C64_ROMS: ${folder} has no ${name}`);
    if (bytes.length !== ROM_SIZES[kind]) {
      throw new Error(`C64_ROMS: ${name} holds ${bytes.length} bytes; a ${kind} image holds ${ROM_SIZES[kind]}`);
    }
    const { sha1, dump } = identifyRom(bytes);
    if (dump !== null && dump.kind !== kind) {
      throw new Error(`C64_ROMS: ${name} is ${dump.part}, ${dump.label}, not a ${kind} image`);
    }
    set[slot] = { name, bytes, sha1, dump };
  }
  return set;
}

/**
 * The three images the machine runs, from the folder C64_ROMS names, for a start state whose roms is "env": read and
 * checked as readRomFolder reads them, refused with ROMS_UNSET where C64_ROMS is unset. It reads no dos1541.bin, as the
 * oracle's readEnvRoms in tools/oracle/src/c64-roms.h reads none, so a folder without one runs.
 */
export function readEnvRoms(env = process.env) {
  const folder = romFolder(env);
  if (folder === '') throw new Error(ROMS_UNSET);
  const set = readRomFolder(folder, MACHINE_ROM_FILES);
  return { kernal: set.kernal.bytes, basic: set.basic.bytes, chargen: set.chargen.bytes };
}

/** Names an image by its dump, or by its SHA-1 where the table of known dumps lacks it. */
export function describeRom(image) {
  if (image.dump === null) return `${image.name}: unknown dump, SHA-1 ${image.sha1}`;
  return `${image.name}: ${image.dump.part}, ${image.dump.label}`;
}

/** Reads the three Open ROMs the lock lists, each checked against the lock's SHA-256. */
export function readOpenRoms({ lock = ASSETS_LOCK, folder = ASSETS_FOLDER } = {}) {
  const { assets } = JSON.parse(readFileSync(resolve(process.cwd(), lock), 'utf8'));
  const set = {};
  for (const [slot, id] of Object.entries(OPEN_ROMS)) {
    const entry = assets.find((asset) => asset.id === id);
    if (entry === undefined) throw new Error(`Open ROMs: the lock has no asset ${id}`);
    const bytes = readImage(
      join(folder, entry.path),
      `Open ROMs: ${entry.path} is missing; run node tools/fetch-assets.mjs`,
    );
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== entry.sha256) {
      throw new Error(`Open ROMs: ${entry.path} has SHA-256 ${actual}, the lock says ${entry.sha256}`);
    }
    set[slot] = bytes;
  }
  return set;
}
