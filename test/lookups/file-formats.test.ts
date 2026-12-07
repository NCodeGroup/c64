// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  CRT_CHIP_PACKET,
  CRT_CHIP_SIGNATURE,
  CRT_HEADER,
  CRT_HEADER_SIZE,
  CRT_SIGNATURE,
  D64_BAM,
  D64_DIRECTORY_ENTRY,
  D64_ERROR_CODES,
  D64_SECTOR_SIZE,
  D64_VARIANTS,
  D64_ZONES,
  G64_DEFAULT_HALF_TRACKS,
  G64_FIRST_TRACK_OFFSET,
  G64_HEADER,
  G64_SIGNATURE,
  G64_SPEED_BLOCK_SIZE,
  P00_HEADER,
  P00_HEADER_SIZE,
  P00_SIGNATURE,
  RSID_MIN_LOAD_ADDRESS,
  SID_CLOCKS,
  SID_FLAGS,
  SID_HEADER,
  SID_HEADER_SIZES,
  SID_MODELS,
  SID_SIGNATURES,
  T64_FILE_RECORD,
  T64_FILE_RECORD_SIZE,
  T64_TAPE_RECORD,
  T64_TAPE_RECORD_SIZE,
  TAP_C64_CLOCKS,
  TAP_HEADER,
  TAP_HEADER_SIZE,
  TAP_SIGNATURES,
} from '../../docs/lookups/file-formats.ts';
import type { Field, FieldType } from '../../docs/lookups/file-formats.ts';

function checkLayout(fields: readonly Field[], size?: number): void {
  expect(fields[0]?.offset).toBe(0);
  let end = 0;
  for (const field of fields) {
    expect(field.offset, field.name).toBeGreaterThanOrEqual(end);
    end = field.offset + field.size;
  }
  if (size !== undefined) {
    expect(end).toBe(size);
  }
}

function findField(fields: readonly Field[], name: string): Field {
  const field = fields.find((candidate) => candidate.name === name);
  if (field === undefined) {
    throw new Error(`no field ${name}`);
  }
  return field;
}

function writeAscii(bytes: Uint8Array, field: Field, text: string): void {
  for (let i = 0; i < text.length; i++) {
    bytes[field.offset + i] = text.charCodeAt(i);
  }
}

function readField(bytes: Uint8Array, field: Field): number | string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  switch (field.type) {
    case 'u8':
      return view.getUint8(field.offset);
    case 'u16le':
      return view.getUint16(field.offset, true);
    case 'u16be':
      return view.getUint16(field.offset, false);
    case 'u32le':
      return view.getUint32(field.offset, true);
    case 'u32be':
      return view.getUint32(field.offset, false);
    case 'ascii':
    case 'petscii': {
      let text = '';
      for (let i = 0; i < field.size; i++) {
        text += String.fromCharCode(view.getUint8(field.offset + i));
      }
      return text;
    }
    default:
      throw new Error(`unsupported type ${field.type}`);
  }
}

/** The bytes a summary quotes as space-separated hexadecimal pairs. */
function hexBytes(text: string): Uint8Array {
  return Uint8Array.from(text.split(' '), (pair) => Number.parseInt(pair, 16));
}

/** `text` as ASCII, padded with zeros to `size` bytes. */
function asciiBytes(text: string, size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i);
  }
  return bytes;
}

function joinBytes(...parts: Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

/** Each field as [offset, size, type, name], to compare a layout with the table of its summary. */
function shapeOf(fields: readonly Field[]): [number, number, FieldType, string][] {
  return fields.map((field): [number, number, FieldType, string] => [field.offset, field.size, field.type, field.name]);
}

/** Each field but the 'bytes' ones, as [name, the value the bytes hold there]. */
function decodeAll(bytes: Uint8Array, fields: readonly Field[]): [string, number | string][] {
  return fields
    .filter((field) => field.type !== 'bytes')
    .map((field): [string, number | string] => [field.name, readField(bytes, field)]);
}

describe('file format layouts', () => {
  it('lays out each header in order, without overlap, to its size', () => {
    checkLayout(TAP_HEADER, TAP_HEADER_SIZE);
    checkLayout(T64_TAPE_RECORD, T64_TAPE_RECORD_SIZE);
    checkLayout(T64_FILE_RECORD, T64_FILE_RECORD_SIZE);
    checkLayout(CRT_HEADER, CRT_HEADER_SIZE);
    checkLayout(SID_HEADER, SID_HEADER_SIZES.v2);
    checkLayout(P00_HEADER, P00_HEADER_SIZE);
    checkLayout(G64_HEADER, G64_FIRST_TRACK_OFFSET);
    checkLayout(D64_BAM, D64_SECTOR_SIZE);
    checkLayout(D64_DIRECTORY_ENTRY, 32);
    checkLayout(CRT_CHIP_PACKET, 16);
    expect(findField(CRT_CHIP_PACKET, 'data').size).toBe(0);
  });

  it('counts the sectors of each .d64 variant', () => {
    const sectorsFor = (tracks: number): number => {
      let total = 0;
      for (const zone of D64_ZONES) {
        const lastTrack = Math.min(zone.lastTrack, tracks);
        if (lastTrack >= zone.firstTrack) {
          total += zone.sectors * (lastTrack - zone.firstTrack + 1);
        }
      }
      return total;
    };
    expect(sectorsFor(35)).toBe(683);
    expect(sectorsFor(40)).toBe(768);
    expect(sectorsFor(42)).toBe(802);
    for (const variant of D64_VARIANTS) {
      expect(variant.sectors, `${variant.size}`).toBe(sectorsFor(variant.tracks));
      expect(variant.size).toBe(variant.sectors * D64_SECTOR_SIZE + (variant.errorBytes ? variant.sectors : 0));
    }
  });

  it('puts the first .g64 track after the two tables', () => {
    expect(12 + 2 * 4 * G64_DEFAULT_HALF_TRACKS).toBe(G64_FIRST_TRACK_OFFSET);
    expect(G64_FIRST_TRACK_OFFSET).toBe(0x02ac);
  });

  it('sizes the signatures', () => {
    expect(G64_SIGNATURE).toHaveLength(8);
    expect(CRT_SIGNATURE).toHaveLength(16);
    expect(CRT_CHIP_SIGNATURE).toHaveLength(4);
    expect(P00_SIGNATURE).toHaveLength(7);
    for (const signature of TAP_SIGNATURES) {
      expect(signature).toHaveLength(12);
    }
    for (const signature of SID_SIGNATURES) {
      expect(signature).toHaveLength(4);
    }
  });

  it('decodes a .crt header written from its layout', () => {
    const bytes = new Uint8Array(CRT_HEADER_SIZE);
    const view = new DataView(bytes.buffer);
    writeAscii(bytes, findField(CRT_HEADER, 'signature'), CRT_SIGNATURE);
    view.setUint32(findField(CRT_HEADER, 'headerLength').offset, 0x40, false);
    view.setUint16(findField(CRT_HEADER, 'hardwareType').offset, 0x0013, false);
    expect(readField(bytes, findField(CRT_HEADER, 'signature'))).toBe(CRT_SIGNATURE);
    expect(readField(bytes, findField(CRT_HEADER, 'headerLength'))).toBe(0x40);
    expect(readField(bytes, findField(CRT_HEADER, 'hardwareType'))).toBe(0x0013);
  });

  it('decodes a .tap header written from its layout', () => {
    const bytes = new Uint8Array(TAP_HEADER_SIZE);
    const view = new DataView(bytes.buffer);
    writeAscii(bytes, findField(TAP_HEADER, 'signature'), 'C64-TAPE-RAW');
    view.setUint8(findField(TAP_HEADER, 'version').offset, 1);
    view.setUint32(findField(TAP_HEADER, 'dataSize').offset, 0x01020304, true);
    expect(readField(bytes, findField(TAP_HEADER, 'signature'))).toBe('C64-TAPE-RAW');
    expect(readField(bytes, findField(TAP_HEADER, 'version'))).toBe(1);
    expect(readField(bytes, findField(TAP_HEADER, 'dataSize'))).toBe(0x01020304);
  });

  it('decodes a .sid header written from its layout', () => {
    const bytes = new Uint8Array(SID_HEADER_SIZES.v2);
    const view = new DataView(bytes.buffer);
    writeAscii(bytes, findField(SID_HEADER, 'magicId'), 'PSID');
    view.setUint16(findField(SID_HEADER, 'version').offset, 2, false);
    view.setUint16(findField(SID_HEADER, 'loadAddress').offset, 0x1000, false);
    view.setUint32(findField(SID_HEADER, 'speed').offset, 0x0000000f, false);
    expect(readField(bytes, findField(SID_HEADER, 'magicId'))).toBe('PSID');
    expect(readField(bytes, findField(SID_HEADER, 'version'))).toBe(2);
    expect(readField(bytes, findField(SID_HEADER, 'loadAddress'))).toBe(0x1000);
    expect(readField(bytes, findField(SID_HEADER, 'speed'))).toBe(0x0f);
  });

  // The offset, size and type of each field, as the tables of the summaries in docs/references/ give them:
  // formats-crt.md (every word big-endian), formats-tape.md (the data size low byte first), formats-sid.md (every
  // header word big-endian) and formats-prg-p00.md. They are written here as numbers, not read from the layouts, so
  // a field a layout misplaces, mis-sizes or mis-types fails.
  it('puts each .crt, .tap, .sid and .p00 field where its summary does', () => {
    expect(shapeOf(CRT_HEADER)).toEqual([
      [0x00, 16, 'ascii', 'signature'],
      [0x10, 4, 'u32be', 'headerLength'],
      [0x14, 2, 'u16be', 'version'],
      [0x16, 2, 'u16be', 'hardwareType'],
      [0x18, 1, 'u8', 'exrom'],
      [0x19, 1, 'u8', 'game'],
      [0x1a, 1, 'u8', 'subtype'],
      [0x1b, 5, 'bytes', 'reserved'],
      [0x20, 32, 'ascii', 'name'],
    ]);
    expect(shapeOf(CRT_CHIP_PACKET)).toEqual([
      [0x00, 4, 'ascii', 'signature'],
      [0x04, 4, 'u32be', 'packetLength'],
      [0x08, 2, 'u16be', 'chipType'],
      [0x0a, 2, 'u16be', 'bank'],
      [0x0c, 2, 'u16be', 'loadAddress'],
      [0x0e, 2, 'u16be', 'imageSize'],
      [0x10, 0, 'bytes', 'data'],
    ]);
    expect(shapeOf(TAP_HEADER)).toEqual([
      [0x00, 12, 'ascii', 'signature'],
      [0x0c, 1, 'u8', 'version'],
      [0x0d, 1, 'u8', 'platform'],
      [0x0e, 1, 'u8', 'videoStandard'],
      [0x0f, 1, 'u8', 'reserved'],
      [0x10, 4, 'u32le', 'dataSize'],
    ]);
    expect(shapeOf(SID_HEADER)).toEqual([
      [0x00, 4, 'ascii', 'magicId'],
      [0x04, 2, 'u16be', 'version'],
      [0x06, 2, 'u16be', 'dataOffset'],
      [0x08, 2, 'u16be', 'loadAddress'],
      [0x0a, 2, 'u16be', 'initAddress'],
      [0x0c, 2, 'u16be', 'playAddress'],
      [0x0e, 2, 'u16be', 'songs'],
      [0x10, 2, 'u16be', 'startSong'],
      [0x12, 4, 'u32be', 'speed'],
      [0x16, 32, 'ascii', 'name'],
      [0x36, 32, 'ascii', 'author'],
      [0x56, 32, 'ascii', 'released'],
      [0x76, 2, 'u16be', 'flags'],
      [0x78, 1, 'u8', 'startPage'],
      [0x79, 1, 'u8', 'pageLength'],
      [0x7a, 1, 'u8', 'secondSidAddress'],
      [0x7b, 1, 'u8', 'thirdSidAddress'],
    ]);
    expect(shapeOf(P00_HEADER)).toEqual([
      [0x00, 7, 'ascii', 'signature'],
      [0x07, 1, 'u8', 'zero'],
      [0x08, 16, 'petscii', 'fileName'],
      [0x18, 1, 'u8', 'zero'],
      [0x19, 1, 'u8', 'recordSize'],
    ]);
  });

  // The manual's sample .crt, "Attack Of The Mutant Camels", an 8 KiB generic cartridge, as formats-crt.md quotes it:
  // the 64-byte header, its name padded with zeros as the summary's table says, then the CHIP packet's 16 bytes.
  it('decodes the manual sample .crt header and CHIP packet to the values formats-crt.md gives', () => {
    const header = joinBytes(
      hexBytes('43 36 34 20 43 41 52 54 52 49 44 47 45 20 20 20 00 00 00 40 01 00 00 00 00 01 00 00 00 00 00 00'),
      asciiBytes('ATTACK OF THE MUTANT CAMELS', 32),
    );
    const chip = hexBytes('43 48 49 50 00 00 20 10 00 00 00 00 80 00 20 00');
    expect(header).toHaveLength(CRT_HEADER_SIZE);
    expect(decodeAll(header, CRT_HEADER)).toEqual([
      ['signature', CRT_SIGNATURE],
      ['headerLength', 0x40],
      ['version', 0x0100],
      ['hardwareType', 0],
      ['exrom', 0],
      ['game', 1],
      ['subtype', 0],
      ['name', 'ATTACK OF THE MUTANT CAMELS'.padEnd(32, '\0')],
    ]);
    expect(decodeAll(chip, CRT_CHIP_PACKET)).toEqual([
      ['signature', CRT_CHIP_SIGNATURE],
      ['packetLength', 0x2010],
      ['chipType', 0],
      ['bank', 0],
      ['loadAddress', 0x8000],
      ['imageSize', 0x2000],
    ]);
  });

  // The manual's sample .tap header, as formats-tape.md quotes it: "C64-TAPE-RAW", version 0, then the data size
  // $00082151, low byte first.
  it('decodes the manual sample .tap header to the values formats-tape.md gives', () => {
    const header = hexBytes('43 36 34 2D 54 41 50 45 2D 52 41 57 00 00 00 00 51 21 08 00');
    expect(header).toHaveLength(TAP_HEADER_SIZE);
    expect(decodeAll(header, TAP_HEADER)).toEqual([
      ['signature', 'C64-TAPE-RAW'],
      ['version', 0],
      ['platform', 0],
      ['videoStandard', 0],
      ['reserved', 0],
      ['dataSize', 0x00082151],
    ]);
  });

  // The manual's sample .p00 header, "CRISIS MOUNTAIN", as formats-prg-p00.md quotes it.
  it('decodes the manual sample .p00 header to the values formats-prg-p00.md gives', () => {
    const header = hexBytes('43 36 34 46 69 6C 65 00 43 52 49 53 49 53 20 4D 4F 55 4E 54 41 49 4E 00 00 00');
    expect(header).toHaveLength(P00_HEADER_SIZE);
    expect(decodeAll(header, P00_HEADER)).toEqual([
      ['signature', P00_SIGNATURE],
      ['zero', 0],
      ['fileName', 'CRISIS MOUNTAIN\0'],
      ['zero', 0],
      ['recordSize', 0],
    ]);
  });
});

// The values the summaries in docs/references/ give: formats-disk.md's error byte codes (code, then DOS error) and
// speed block of 1982 bytes, the C64 row of formats-tape.md's clock table, and formats-sid.md's flags table and RSID
// rules.
describe('file format constants', () => {
  it('maps each .d64 error code to the DOS error formats-disk.md gives', () => {
    expect(D64_ERROR_CODES.map((row) => [row.code, row.dosError])).toEqual([
      [0x01, 0],
      [0x02, 20],
      [0x03, 21],
      [0x04, 22],
      [0x05, 23],
      [0x06, 24],
      [0x07, 25],
      [0x08, 26],
      [0x09, 27],
      [0x0a, 28],
      [0x0b, 29],
      [0x0f, 74],
    ]);
  });

  it('sizes the .g64 speed block and gives the C64 tape clocks as the summaries do', () => {
    expect(G64_SPEED_BLOCK_SIZE).toBe(1982);
    expect(TAP_C64_CLOCKS).toEqual({ pal: 985248, ntsc: 1022730, ntscOld: 1022730, palN: 1023440 });
  });

  it('places each .sid flag and names its values as formats-sid.md does', () => {
    expect(Object.entries(SID_FLAGS).map(([name, field]) => [name, field.bit, field.bits])).toEqual([
      ['musPlayer', 0, 1],
      ['psidSpecificOrBasic', 1, 1],
      ['clock', 2, 2],
      ['sidModel', 4, 2],
      ['secondSidModelOrPanning', 6, 2],
      ['thirdSidModelOrPanningMode', 8, 2],
      ['embeddedSongLengths', 10, 1],
      ['fmOplRequired', 11, 1],
    ]);
    expect([...SID_CLOCKS]).toEqual(['unknown', 'PAL', 'NTSC', 'both']);
    expect([...SID_MODELS]).toEqual(['unknown', '6581', '8580', 'both']);
    expect(RSID_MIN_LOAD_ADDRESS).toBe(0x07e8);
  });
});
