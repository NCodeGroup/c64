// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as L from '../../packages/core/src/state/layout.ts';
import {
  COLLISION_CLEAR_DATA,
  COLLISION_HOLD_SPRITE,
  MC_LAST,
  SPRITE_SR_BYTES,
  type Vic,
} from '../../packages/core/src/vic/vic.ts';
import { createVic } from './helpers.ts';

// The sprites' numeric fields, their offsets in the block and a value to tell each from the others.
const FIELDS = [
  ['spriteDisplay', L.VIC_SPRITE_DISPLAY, 0x11],
  ['spriteDisplayDelayed', L.VIC_SPRITE_DISPLAY_DELAYED, 0x12],
  ['spriteSrActive', L.VIC_SPRITE_SR_ACTIVE, 0x13],
  ['spriteMcFlop', L.VIC_SPRITE_MC_FLOP, 0x14],
  ['spriteXFlop', L.VIC_SPRITE_X_FLOP, 0x15],
  ['spriteExp', L.VIC_SPRITE_EXP, 0x22],
  ['spriteCrunch', L.VIC_SPRITE_CRUNCH, 0x33],
  ['spriteCollision', L.VIC_SPRITE_COLLISION, 0x44],
  ['dataCollision', L.VIC_DATA_COLLISION, 0x55],
  ['collisionClear', L.VIC_COLLISION_CLEAR, COLLISION_CLEAR_DATA | COLLISION_HOLD_SPRITE],
  ['busPhi2', L.VIC_BUS_PHI2, 0x77],
] as const;
const VALUES = FIELDS.map(([, , value]) => value);

const scalars = (vic: Vic): number[] => FIELDS.map(([name]) => vic[name]);

describe("Vic sprites' state", () => {
  it('powers on with MCBASE 63, the expansion flip-flops set and every other sprite field 0', () => {
    const { vic } = createVic();
    expect(scalars(vic)).toEqual([0, 0, 0, 0, 0, 0xff, 0, 0, 0, 0, 0]);
    expect(Array.from(vic.spriteMcBase)).toEqual(new Array(8).fill(MC_LAST));
    expect([...vic.spriteMc, ...vic.spritePointer, ...vic.spriteData]).toEqual(new Array(40).fill(0));
    expect([...vic.spriteSr, ...vic.spriteColorBits]).toEqual(new Array(16).fill(0));
  });

  it("flushes a sprite's shift register as four bytes, the lowest first, and its colour bits", () => {
    const { vic } = createVic();
    vic.spriteSr[2] = 0x89abcdef;
    vic.spriteColorBits[5] = 0x03;
    vic.flush();
    const bytes = new Uint8Array(vic.block);
    const at = L.VIC_SPRITE_SR + 2 * SPRITE_SR_BYTES;
    expect([...bytes.subarray(at, at + SPRITE_SR_BYTES), bytes[L.VIC_SPRITE_COLOR_BITS + 5]]).toEqual([
      0xef, 0xcd, 0xab, 0x89, 0x03,
    ]);
  });

  it("adopts a sprite's shift register from its four bytes, and the low two of its colour bits", () => {
    const { vic } = createVic();
    vic.flush();
    const bytes = new Uint8Array(vic.block);
    bytes.set([0xef, 0xcd, 0xab, 0x89], L.VIC_SPRITE_SR + 2 * SPRITE_SR_BYTES);
    bytes[L.VIC_SPRITE_COLOR_BITS + 5] = 0xfe;
    vic.adopt();
    expect([vic.spriteSr[2], vic.spriteColorBits[5]]).toEqual([0x89abcdef, 0x02]);
  });

  it('clears the shift registers, their colour bits and their flip-flops at power-on', () => {
    const { vic } = createVic();
    vic.spriteSr[2] = 0x89abcdef;
    vic.spriteColorBits[5] = 0x03;
    vic.spriteSrActive = 0x04;
    vic.spriteMcFlop = 0x04;
    vic.spriteXFlop = 0x04;
    vic.spriteDisplayDelayed = 0x04;
    vic.powerOn();
    const flops = [vic.spriteSrActive, vic.spriteMcFlop, vic.spriteXFlop, vic.spriteDisplayDelayed];
    expect([vic.spriteSr[2], vic.spriteColorBits[5], ...flops]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("flushes the sprites' numeric fields to their offsets", () => {
    const { vic } = createVic();
    for (const [name, , value] of FIELDS) vic[name] = value;
    vic.flush();
    const bytes = new Uint8Array(vic.block);
    expect(FIELDS.map(([, offset]) => bytes[offset])).toEqual(VALUES);
  });

  it("adopts the sprites' fields from the block, and masks the collision clear bits", () => {
    const { vic } = createVic();
    vic.flush();
    const bytes = new Uint8Array(vic.block);
    for (const [, offset, value] of FIELDS) bytes[offset] = value;
    bytes[L.VIC_COLLISION_CLEAR] = 0xf8 | COLLISION_CLEAR_DATA | COLLISION_HOLD_SPRITE;
    bytes[L.VIC_SPRITE_POINTER + 3] = 0xc0;
    bytes[L.VIC_SPRITE_DATA + 23] = 0xa5;
    vic.adopt();
    expect(scalars(vic)).toEqual(VALUES);
    expect([vic.spritePointer[3], vic.spriteData[23]]).toEqual([0xc0, 0xa5]);
  });
});
