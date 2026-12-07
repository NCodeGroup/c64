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
  D64_SECTOR_SIZE,
  D64_VARIANTS,
  D64_ZONES,
  G64_DEFAULT_HALF_TRACKS,
  G64_FIRST_TRACK_OFFSET,
  G64_HEADER,
  G64_SIGNATURE,
  P00_HEADER,
  P00_HEADER_SIZE,
  P00_SIGNATURE,
  SID_HEADER,
  SID_HEADER_SIZES,
  SID_SIGNATURES,
  T64_FILE_RECORD,
  T64_FILE_RECORD_SIZE,
  T64_TAPE_RECORD,
  T64_TAPE_RECORD_SIZE,
  TAP_HEADER,
  TAP_HEADER_SIZE,
  TAP_SIGNATURES,
} from '../../docs/lookups/file-formats.ts';
import type { Field } from '../../docs/lookups/file-formats.ts';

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
    case 'ascii': {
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
});
