// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { REG_SPRITE_EXPAND_Y } from '../../packages/core/src/vic/vic.ts';
import { createVic, runTo, type VicRig } from './helpers.ts';

const SPRITE = 2;
const BIT = 1 << SPRITE;

/** A VIC-II stepped to `lineCycle` of line 5, with the DMA of sprite 2 on, its MCBASE 9 and its MC 12. */
function dmaAt(lineCycle: number): VicRig {
  const rig = createVic();
  runTo(rig.vic, 5, lineCycle);
  rig.vic.spriteDma = BIT;
  rig.vic.spriteMcBase[SPRITE] = 9;
  rig.vic.spriteMc[SPRITE] = 12;
  return rig;
}

describe("Vic sprites' MCBASE and expansion flip-flops", () => {
  it('loads MCBASE from MC in cycle 16 where the flip-flop is set (Bauer 3.8 rule 7)', () => {
    const { vic } = dmaAt(15);
    vic.cycle();
    expect([vic.spriteMcBase[SPRITE], vic.spriteDma]).toEqual([12, BIT]);
  });

  it('keeps MCBASE in cycle 16 where the flip-flop is clear', () => {
    const { vic } = dmaAt(15);
    vic.spriteExp = 0xff & ~BIT;
    vic.cycle();
    expect([vic.spriteMcBase[SPRITE], vic.spriteDma]).toEqual([9, BIT]);
  });

  it('turns the DMA off in cycle 16 where MCBASE reaches 63', () => {
    const { vic } = dmaAt(15);
    vic.spriteMc[SPRITE] = 63;
    vic.cycle();
    expect([vic.spriteMcBase[SPRITE], vic.spriteDma]).toEqual([63, 0]);
  });

  it('crunches MCBASE where a write of cycle 15 cleared the MxYE bit of a clear flip-flop (Bauer 3.8 rule 7a)', () => {
    const { vic } = dmaAt(15);
    vic.spriteExp = 0xff & ~BIT;
    vic.write(REG_SPRITE_EXPAND_Y, 0);
    vic.cycle();
    // Bits 5, 3 and 1 of 9 AND 12, bits 4, 2 and 0 of 9 OR 12.
    expect([vic.spriteMcBase[SPRITE], vic.spriteCrunch]).toEqual([13, BIT]);
  });

  it('forgets a write of cycle 14 in the step of cycle 15, so MCBASE takes MC', () => {
    const { vic } = dmaAt(14);
    vic.spriteExp = 0xff & ~BIT;
    vic.write(REG_SPRITE_EXPAND_Y, 0);
    vic.cycle();
    expect(vic.spriteCrunch).toBe(0);
    vic.cycle();
    expect(vic.spriteMcBase[SPRITE]).toBe(12);
  });

  it('inverts the flip-flop of a sprite whose MxYE bit is set in cycle 56 (Bauer 3.8 rule 3)', () => {
    const { vic } = createVic();
    vic.write(REG_SPRITE_EXPAND_Y, BIT);
    runTo(vic, 5, 55);
    vic.spriteExp = 0xff;
    vic.cycle();
    expect(vic.spriteExp).toBe(0xff & ~BIT);
    runTo(vic, 6, 56);
    expect(vic.spriteExp).toBe(0xff);
  });

  it("reads $D017 in the step of cycle 56 before the CPU's write of that cycle (Q6)", () => {
    const { vic } = createVic();
    runTo(vic, 5, 56);
    vic.write(REG_SPRITE_EXPAND_Y, BIT);
    vic.cycle();
    expect(vic.spriteExp).toBe(0xff);
  });

  it('keeps MC and MCBASE while no sprite is enabled, has its DMA on or is displayed', () => {
    const { vic } = createVic();
    runTo(vic, 5, 58);
    expect([vic.spriteMc[SPRITE], vic.spriteMcBase[SPRITE]]).toEqual([0, 63]);
  });
});
