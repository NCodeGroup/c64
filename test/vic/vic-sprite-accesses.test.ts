// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BUS_IDLE,
  REG_BORDER,
  REG_MEMPTR,
  REG_SPRITE_ENABLE,
  REG_SPRITE_EXPAND_Y,
  REG_SPRITE_Y,
} from '../../packages/core/src/vic/vic.ts';
import { byteAt, createVic, runTo, type VicRig } from './helpers.ts';

const LINE = 20;
// Sprite 0's pointer with the video matrix at $0400; the tests' memory holds $FF there, so its data is at $3FC0.
const POINTER = 0x7f8;
const DATA = 0x3fc0;

/** A VIC-II with the video matrix at $0400, stepped to `lineCycle` of line 20; `enable` enables sprite 0 first. */
function rigAt(lineCycle: number, enable: boolean): VicRig {
  const rig = createVic();
  rig.vic.write(REG_MEMPTR, 0x10);
  if (enable) {
    rig.vic.write(REG_SPRITE_ENABLE, 0x01);
    rig.vic.write(REG_SPRITE_Y, LINE);
  }
  runTo(rig.vic, LINE, lineCycle);
  rig.memory.addresses.length = 0;
  return rig;
}

describe("Vic sprites' accesses", () => {
  it("keeps the byte of each p-access while a sprite's DMA is on", () => {
    const { vic } = rigAt(57, true);
    runTo(vic, LINE + 1, 10);
    expect(Array.from(vic.spritePointer)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((n) => byteAt(POINTER | n)));
  });

  it("reads a sprite's three bytes at its pointer times 64 plus MC, the first and third in the second phase", () => {
    const { vic, memory } = rigAt(57, true);
    vic.cycle();
    expect(memory.addresses).toEqual([POINTER]);
    expect(vic.holdsBus).toBe(true);
    vic.cycle();
    expect(memory.addresses).toEqual([POINTER, DATA, DATA + 1]);
    vic.cycle();
    expect(memory.addresses).toEqual([POINTER, DATA, DATA + 1, DATA + 2, POINTER + 1]);
    expect(Array.from(vic.spriteData.subarray(0, 3))).toEqual([byteAt(DATA), byteAt(DATA + 1), byteAt(DATA + 2)]);
    expect(vic.spriteMc[0]).toBe(3);
  });

  it("reads $3fff as the second byte of a sprite whose DMA is off, and takes the data bus's byte as the others", () => {
    const { vic, memory } = rigAt(58, false);
    vic.spriteDma = 0x80;
    vic.write(REG_BORDER, 0x35);
    vic.cycle();
    vic.cycle();
    expect(memory.addresses).toEqual([0x3fff, POINTER + 1]);
    expect(Array.from(vic.spriteData.subarray(0, 3))).toEqual([0x35, byteAt(0x3fff), BUS_IDLE]);
    expect(vic.spriteMc[0]).toBe(0);
  });

  it("takes the data bus's byte as the first where the DMA starts in cycle 56, and still counts MC (Q13)", () => {
    const { vic, memory } = rigAt(55, false);
    vic.write(REG_SPRITE_ENABLE, 0x01);
    vic.write(REG_SPRITE_Y, LINE);
    runTo(vic, LINE, 58);
    expect([vic.baCount, vic.holdsBus]).toEqual([3, false]);
    memory.addresses.length = 0;
    vic.cycle();
    expect(memory.addresses).toEqual([DATA + 1]);
    expect([vic.spriteData[0], vic.spriteMc[0]]).toEqual([BUS_IDLE, 2]);
  });

  it.each([
    [21, 0x00],
    [42, 0x01],
  ])("ends a sprite's DMA in cycle 16, %i lines after the line its Y names, where $D017 is %i", (lines, expand) => {
    const { vic } = createVic();
    vic.write(REG_SPRITE_EXPAND_Y, expand);
    vic.write(REG_SPRITE_ENABLE, 0x01);
    vic.write(REG_SPRITE_Y, LINE);
    runTo(vic, LINE + lines, 15);
    expect([vic.spriteDma, vic.spriteMc[0]]).toEqual([0x01, 63]);
    vic.cycle();
    expect(vic.spriteDma).toBe(0);
  });
});
