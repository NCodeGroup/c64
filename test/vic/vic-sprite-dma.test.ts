// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { REG_SPRITE_ENABLE, REG_SPRITE_Y } from '../../packages/core/src/vic/vic.ts';
import { createVic, runTo, type VicRig } from './helpers.ts';

const SPRITE = 2;
const BIT = 1 << SPRITE;
const LINE = 20;

/** A VIC-II whose sprite 2 is enabled with Y `LINE`, stepped to `lineCycle` of that line. */
function enabledAt(lineCycle: number): VicRig {
  const rig = createVic();
  rig.vic.write(REG_SPRITE_ENABLE, BIT);
  rig.vic.write(REG_SPRITE_Y + 2 * SPRITE, LINE);
  runTo(rig.vic, LINE, lineCycle);
  return rig;
}

describe("Vic sprites' DMA and display (Bauer 3.8)", () => {
  it("turns a sprite's DMA on in cycle 55 of the line its Y names, MCBASE 0 and its flip-flop set (rule 2)", () => {
    const { vic } = enabledAt(54);
    vic.spriteMcBase[SPRITE] = 30;
    vic.spriteExp = 0;
    expect(vic.spriteDma).toBe(0);
    vic.cycle();
    expect([vic.spriteDma, vic.spriteMcBase[SPRITE], vic.spriteExp]).toEqual([BIT, 0, BIT]);
  });

  it('turns the DMA on in cycle 56 for a sprite enabled after the step of cycle 55', () => {
    const { vic } = createVic();
    vic.write(REG_SPRITE_Y + 2 * SPRITE, LINE);
    runTo(vic, LINE, 55);
    vic.write(REG_SPRITE_ENABLE, BIT);
    vic.cycle();
    expect(vic.spriteDma).toBe(BIT);
  });

  it('compares Y with the low eight bits of the raster counter', () => {
    const { vic } = createVic();
    runTo(vic, 5, 1);
    vic.write(REG_SPRITE_ENABLE, BIT);
    vic.write(REG_SPRITE_Y + 2 * SPRITE, 4);
    runTo(vic, 260, 54);
    expect(vic.spriteDma).toBe(0);
    vic.cycle();
    expect(vic.spriteDma).toBe(BIT);
  });

  it('loads MC from MCBASE and turns the display on in cycle 58 (rule 4)', () => {
    const { vic } = enabledAt(57);
    vic.spriteMc[SPRITE] = 30;
    expect(vic.spriteDisplay).toBe(0);
    vic.cycle();
    expect([vic.spriteDisplay, vic.spriteMc[SPRITE]]).toEqual([BIT, 0]);
  });

  it('turns the display off in cycle 58 once the DMA is off', () => {
    const { vic } = createVic();
    runTo(vic, 5, 57);
    vic.spriteDisplay = BIT;
    vic.cycle();
    expect(vic.spriteDisplay).toBe(0);
  });
});
