// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ROM_DUMPS, ROM_SIZES } from '../../packages/web/src/lookups/roms.ts';
import {
  ASSETS_FOLDER,
  describeRom,
  identifyRom,
  OPEN_ROMS,
  ROM_FILES,
  readOpenRoms,
  readEnvRoms,
  readRomFolder,
  ROMS_UNSET,
  romFolder,
  // @ts-expect-error the tools are plain JavaScript modules without type declarations
} from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';

const dir = mkdtempSync(join(tmpdir(), 'c64-roms-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function sha1(bytes: Uint8Array): string {
  return createHash('sha1').update(bytes).digest('hex');
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

// A ROM folder of four files, each filled with one byte value at its kind's size, with `overrides` written instead.
let folderCount = 0;
function romDir(overrides: Record<string, Uint8Array | null> = {}): string {
  const folder = join(dir, `folder-${++folderCount}`);
  mkdirSync(folder);
  ROM_FILES.forEach((file: { name: string; kind: keyof typeof ROM_SIZES }, index: number) => {
    const bytes = file.name in overrides ? overrides[file.name] : new Uint8Array(ROM_SIZES[file.kind]).fill(index + 1);
    if (bytes !== null && bytes !== undefined) writeFileSync(join(folder, file.name), bytes);
  });
  return folder;
}

describe('tools/roms.mjs: the folder C64_ROMS names', () => {
  it('reads the folder from C64_ROMS, trimmed', () => {
    expect(romFolder({ C64_ROMS: ' /roms ' })).toBe('/roms');
  });

  it("reads '' where C64_ROMS is unset or blank", () => {
    expect(romFolder({})).toBe('');
    expect(romFolder({ C64_ROMS: '  ' })).toBe('');
  });

  it('names the four files in slot order', () => {
    expect(
      ROM_FILES.map((file: { slot: string; name: string; kind: string }) => [file.slot, file.name, file.kind]),
    ).toEqual([
      ['kernal', 'kernal.bin', 'kernal'],
      ['basic', 'basic.bin', 'basic'],
      ['chargen', 'chargen.bin', 'chargen'],
      ['dos1541', 'dos1541.bin', 'drive'],
    ]);
  });

  it('reads each file with its SHA-1, and a null dump for an image the table lacks', () => {
    const set = readRomFolder(romDir());

    ROM_FILES.forEach((file: { slot: string; name: string; kind: keyof typeof ROM_SIZES }, index: number) => {
      const expected = new Uint8Array(ROM_SIZES[file.kind]).fill(index + 1);
      expect(set[file.slot].name).toBe(file.name);
      expect(set[file.slot].bytes).toEqual(expected);
      expect(set[file.slot].sha1).toBe(sha1(expected));
      expect(set[file.slot].dump).toBeNull();
    });
  });

  it('refuses a folder without a file, naming it', () => {
    const folder = romDir({ 'dos1541.bin': null });

    expect(() => readRomFolder(folder)).toThrow(`C64_ROMS: ${folder} has no dos1541.bin`);
  });

  it('refuses a folder that is a file as a folder without its files', () => {
    const file = join(dir, `file-${++folderCount}`);
    writeFileSync(file, '');

    expect(() => readRomFolder(file)).toThrow(`C64_ROMS: ${file} has no kernal.bin`);
  });

  it('throws a read error other than a missing file as it is', () => {
    const folder = romDir({ 'kernal.bin': null });
    mkdirSync(join(folder, 'kernal.bin'));

    expect(() => readRomFolder(folder)).toThrow(/^EISDIR: /);
  });

  it("refuses a file of another size than its kind's", () => {
    const folder = romDir({ 'basic.bin': new Uint8Array(100) });

    expect(() => readRomFolder(folder)).toThrow('C64_ROMS: basic.bin holds 100 bytes; a basic image holds 8192');
  });

  it(`refuses a known BASIC as kernal.bin ${NEEDS_ROMS}`, (context) => {
    const set = requireRoms(context);
    if (set.basic.dump === null) context.skip('basic.bin is an unknown dump');
    const folder = romDir({
      'kernal.bin': set.basic.bytes,
      'basic.bin': set.basic.bytes,
      'chargen.bin': set.chargen.bytes,
      'dos1541.bin': set.dos1541.bytes,
    });

    expect(() => readRomFolder(folder)).toThrow(
      `C64_ROMS: kernal.bin is ${set.basic.dump!.part}, ${set.basic.dump!.label}, not a kernal image`,
    );
  });

  it('identifies a known dump by its SHA-1', () => {
    const row = ROM_DUMPS[2]!;

    expect(identifyRom(new Uint8Array(8)).dump).toBeNull();
    expect(identifyRom(new Uint8Array(8)).sha1).toBe(sha1(new Uint8Array(8)));
    expect(describeRom({ name: 'kernal.bin', sha1: row.sha1, dump: row })).toBe(
      'kernal.bin: 901227-03, KERNAL revision 3',
    );
  });

  it('names an unknown dump by its SHA-1', () => {
    expect(describeRom({ name: 'chargen.bin', sha1: 'ab'.repeat(20), dump: null })).toBe(
      `chargen.bin: unknown dump, SHA-1 ${'ab'.repeat(20)}`,
    );
  });

  it('gives a start state on "env" the KERNAL, BASIC and character images of the folder', () => {
    const roms = readEnvRoms({ C64_ROMS: ` ${romDir()} ` });

    expect(Object.keys(roms).sort()).toEqual(['basic', 'chargen', 'kernal']);
    expect(roms.kernal).toEqual(new Uint8Array(ROM_SIZES.kernal).fill(1));
    expect(roms.basic).toEqual(new Uint8Array(ROM_SIZES.basic).fill(2));
    expect(roms.chargen).toEqual(new Uint8Array(ROM_SIZES.chargen).fill(3));
  });

  it('refuses a start state on "env" where C64_ROMS is unset or blank', () => {
    expect(() => readEnvRoms({})).toThrow(ROMS_UNSET);
    expect(() => readEnvRoms({ C64_ROMS: '  ' })).toThrow(ROMS_UNSET);
  });

  it('refuses a start state on "env" whose folder lacks a file', () => {
    const folder = romDir({ 'chargen.bin': null });

    expect(() => readEnvRoms({ C64_ROMS: folder })).toThrow(`C64_ROMS: ${folder} has no chargen.bin`);
  });

  it('gives a start state on "env" the images of a folder without dos1541.bin', () => {
    const roms = readEnvRoms({ C64_ROMS: romDir({ 'dos1541.bin': null }) });

    expect(Object.keys(roms).sort()).toEqual(['basic', 'chargen', 'kernal']);
    expect(roms.kernal).toEqual(new Uint8Array(ROM_SIZES.kernal).fill(1));
  });
});

describe('tools/roms.mjs: the Open ROMs', () => {
  const IMAGES: Record<string, Uint8Array> = {
    kernal: new Uint8Array(ROM_SIZES.kernal).fill(0x4b),
    basic: new Uint8Array(ROM_SIZES.basic).fill(0x42),
    chargen: new Uint8Array(ROM_SIZES.chargen).fill(0x43),
  };

  // A lock and a folder that hold the three images, with `skip` left out of the lock and `bad` written with other bytes.
  let caseCount = 0;
  function openRoms(skip = '', bad = ''): { lock: string; folder: string } {
    const folder = join(dir, `open-${++caseCount}`);
    const assets = [];
    for (const [slot, id] of Object.entries(OPEN_ROMS) as [string, string][]) {
      const path = `roms/open-roms/${slot}.rom`;
      mkdirSync(join(folder, 'roms', 'open-roms'), { recursive: true });
      writeFileSync(join(folder, path), slot === bad ? new Uint8Array(4) : IMAGES[slot]!);
      if (id !== skip) assets.push({ id, sha256: sha256(IMAGES[slot]!), path });
    }
    const lock = join(dir, `open-${caseCount}.json`);
    writeFileSync(lock, JSON.stringify({ assets }));
    return { lock, folder };
  }

  it('reads the three images the lock lists', () => {
    expect(readOpenRoms(openRoms())).toEqual(IMAGES);
  });

  it('refuses a lock without an image', () => {
    expect(() => readOpenRoms(openRoms('open-roms-basic'))).toThrow('Open ROMs: the lock has no asset open-roms-basic');
  });

  it('refuses a missing file, naming the fetch', () => {
    const { lock, folder } = openRoms();
    rmSync(join(folder, 'roms', 'open-roms', 'chargen.rom'));

    expect(() => readOpenRoms({ lock, folder })).toThrow(
      'Open ROMs: roms/open-roms/chargen.rom is missing; run node tools/fetch-assets.mjs',
    );
  });

  it('throws a read error other than a missing file as it is', () => {
    const { lock, folder } = openRoms();
    rmSync(join(folder, 'roms', 'open-roms', 'chargen.rom'));
    mkdirSync(join(folder, 'roms', 'open-roms', 'chargen.rom'));

    expect(() => readOpenRoms({ lock, folder })).toThrow(/^EISDIR: /);
  });

  it("refuses a file whose SHA-256 differs from the lock's", () => {
    expect(() => readOpenRoms(openRoms('', 'kernal'))).toThrow(
      `Open ROMs: roms/open-roms/kernal.rom has SHA-256 ${sha256(new Uint8Array(4))}, the lock says ${sha256(IMAGES.kernal!)}`,
    );
  });

  it.skipIf(!existsSync(join(ASSETS_FOLDER, 'roms', 'open-roms', 'kernal_generic.rom')) && !REQUIRE_TEST_DATA)(
    'reads the fetched Open ROMs, none of them a Commodore dump',
    () => {
      const set = readOpenRoms();

      expect(set.kernal.length).toBe(ROM_SIZES.kernal);
      expect(set.basic.length).toBe(ROM_SIZES.basic);
      expect(set.chargen.length).toBe(ROM_SIZES.chargen);
      for (const slot of ['kernal', 'basic', 'chargen']) {
        expect(identifyRom(set[slot]).dump, slot).toBeNull();
      }
    },
  );
});
