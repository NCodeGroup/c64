// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as L from '../../packages/core/src/state/layout.ts';
import { COLLISION_CLEAR_DATA, MC_LAST, type Vic } from '../../packages/core/src/vic/vic.ts';
import { createVic } from './helpers.ts';

// The sprites' numeric fields, their offsets in the block and a value to tell each from the others.
const FIELDS = [
  ['spriteDisplay', L.VIC_SPRITE_DISPLAY, 0x11],
  ['spriteExp', L.VIC_SPRITE_EXP, 0x22],
  ['spriteCrunch', L.VIC_SPRITE_CRUNCH, 0x33],
  ['spriteCollision', L.VIC_SPRITE_COLLISION, 0x44],
  ['dataCollision', L.VIC_DATA_COLLISION, 0x55],
  ['collisionClear', L.VIC_COLLISION_CLEAR, COLLISION_CLEAR_DATA],
  ['busPhi2', L.VIC_BUS_PHI2, 0x77],
] as const;
const VALUES = FIELDS.map(([, , value]) => value);

const scalars = (vic: Vic): number[] => FIELDS.map(([name]) => vic[name]);

describe("Vic sprites' state", () => {
  it('powers on with MCBASE 63, the expansion flip-flops set and every other sprite field 0', () => {
    const { vic } = createVic();
    expect(scalars(vic)).toEqual([0, 0xff, 0, 0, 0, 0, 0]);
    expect(Array.from(vic.spriteMcBase)).toEqual(new Array(8).fill(MC_LAST));
    expect([...vic.spriteMc, ...vic.spritePointer, ...vic.spriteData]).toEqual(new Array(40).fill(0));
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
    bytes[L.VIC_COLLISION_CLEAR] = 0xfc | COLLISION_CLEAR_DATA;
    bytes[L.VIC_SPRITE_POINTER + 3] = 0xc0;
    bytes[L.VIC_SPRITE_DATA + 23] = 0xa5;
    vic.adopt();
    expect(scalars(vic)).toEqual(VALUES);
    expect([vic.spritePointer[3], vic.spriteData[23]]).toEqual([0xc0, 0xa5]);
  });
});
