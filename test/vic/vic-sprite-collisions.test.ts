// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { IRQ_VIC } from '../../packages/core/src/clock/lines.ts';
import * as V from '../../packages/core/src/vic/vic.ts';
import type { VicRig } from './helpers.ts';
import { LINE, openBorder, place, ran, spriteRig } from './sprite-rig.ts';

// A cell of the character $F0 starts at X 96, which the step of cycle 27 draws: the foreground in its first four
// pixels, the background in the others.
const HALF_CELLS = 0xf0;
const CELL_X = 96;
const STEP_OF_CELL = 27;
const DOT = 0x800000;
const BAR = 0xf00000;
// The vertical blanking's last line and the first line after it, and the address of the idle access, whose byte the
// lines above the window show under an open border.
const LAST_BLANK_LINE = 15;
const FIRST_SHOWN_LINE = 16;
const IDLE_ADDRESS = 0x3fff;
// Two reads of a collision register four cycles apart, as two LDAs in a row make them. The step of the first read's
// cycle draws X 64 to 71 and that of the second's X 96 to 103; the register is cleared at the end of the step of cycle
// 24, and the step after it draws X 80 to 87.
const ALL_FOREGROUND = 0xff;
const FIRST_READ = 23;
const SECOND_READ = 27;
const SCAN_FROM = 64;
const SCAN_TO = 111;
const AFTER_CLEAR_X = 80;
const AFTER_HOLD_X = 84;
const SECOND_READ_LAST_X = 103;

/** Sprites 1 and 4 with a dot each at X `x` in two lines from `line`. */
const twoSprites = (x = 100, line = LINE) => place(place(spriteRig(), 1, x, [DOT, DOT], line), 4, x, [DOT, DOT], line);
/** Sprite 2 with a bar in two lines at `x`, over cells of the character $F0. */
const overCells = (x: number) => place(spriteRig(HALF_CELLS), 2, x, [BAR, BAR]);

/** The whole numbers from `from` to `to`. */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * The X coordinates from SCAN_FROM to SCAN_TO at which the sprites of `rigAt` leave `value` in `register` for the
 * second of two reads, in cycles FIRST_READ and SECOND_READ of their line.
 */
function seenBySecondRead(rigAt: (x: number) => VicRig, register: number, value: number): number[] {
  const seen: number[] = [];
  for (let x = SCAN_FROM; x <= SCAN_TO; x++) {
    const rig = rigAt(x);
    ran(rig, LINE, FIRST_READ).read(register);
    if (ran(rig, LINE, SECOND_READ).read(register) === value) seen.push(x);
  }
  return seen;
}

/** IMMC after a read of $D01E in cycle FIRST_READ and the steps to cycle SECOND_READ, with sprites 1 and 4 at `x`. */
function immcAfterClear(x: number): number {
  const rig = twoSprites(x);
  ran(rig, LINE, FIRST_READ).read(V.REG_SPRITE_COLLISION);
  return ran(rig, LINE, SECOND_READ).irr & V.IRR_SPRITE_COLLISION;
}

/** `rig`'s interrupt bits after its sprites' first line, the acknowledgement of all of them and their second line. */
function irrOfSecondLine(rig: VicRig): number {
  ran(rig).write(V.REG_IRR, V.IRQ_SOURCES);
  return ran(rig, LINE + 1).irr;
}

/** The IRQ line's bit of the VIC-II before and after the step of cycle 27, with the interrupts of `mask` enabled. */
function irqAroundCell(rig: VicRig, mask: number): number[] {
  rig.vic.write(V.REG_IMR, mask);
  ran(rig, LINE, STEP_OF_CELL - 1);
  const before = rig.lines.irqLine & IRQ_VIC;
  rig.vic.cycle();
  return [before, rig.lines.irqLine & IRQ_VIC];
}

/** Sprite 0 with a bar in `line`, a line above the window, over the idle access's byte $FF under an open border. */
function overIdle(line: number): VicRig {
  const rig = place(spriteRig(), 0, 100, [BAR], line);
  rig.memory.bytes.set(IDLE_ADDRESS, 0xff);
  return openBorder(rig, line);
}

describe("Vic sprites' collisions", () => {
  it('sets the bits of both sprites in $D01E where two sprites have a pixel', () => {
    expect(ran(twoSprites()).spriteCollision).toBe(0x12);
  });

  it('sets IMMC with the first bits of $D01E', () => {
    expect(ran(twoSprites()).irr & V.IRR_SPRITE_COLLISION).toBe(V.IRR_SPRITE_COLLISION);
  });

  it('does not set IMMC again while $D01E holds a bit', () => {
    expect(irrOfSecondLine(twoSprites())).toBe(0x00);
  });

  it('pulls IRQ in the step of a sprite-sprite collision whose interrupt is enabled', () => {
    expect(irqAroundCell(twoSprites(), V.IRR_SPRITE_COLLISION)).toEqual([0, IRQ_VIC]);
  });

  it('sets the bits of two sprites that meet in the vertical blanking in $D01E', () => {
    expect(ran(twoSprites(100, LAST_BLANK_LINE), LAST_BLANK_LINE).spriteCollision).toBe(0x12);
  });

  it('sets the bit of a sprite with a pixel over the foreground in $D01F', () => {
    expect(ran(overCells(CELL_X)).dataCollision).toBe(0x04);
  });

  it('sets no bit in $D01F for a sprite over the background', () => {
    expect(ran(overCells(CELL_X + 4)).dataCollision).toBe(0x00);
  });

  it('sets IMBC with the first bits of $D01F', () => {
    expect(ran(overCells(CELL_X)).irr & V.IRR_DATA_COLLISION).toBe(V.IRR_DATA_COLLISION);
  });

  it('does not set IMBC again while $D01F holds a bit', () => {
    expect(irrOfSecondLine(overCells(CELL_X))).toBe(0x00);
  });

  it('pulls IRQ in the step of a sprite-data collision whose interrupt is enabled', () => {
    expect(irqAroundCell(overCells(CELL_X), V.IRR_DATA_COLLISION)).toEqual([0, IRQ_VIC]);
  });

  it('sets no bit in $D01F where the border of 38 columns hides the foreground, over X 24 to 30', () => {
    const rig = overCells(24);
    rig.vic.write(V.REG_CTRL2, 0x00);
    expect(ran(rig).dataCollision).toBe(0x00);
  });

  it('sets no bit in $D01F in the last line of the vertical blanking, under an open border', () => {
    expect(ran(overIdle(LAST_BLANK_LINE), LAST_BLANK_LINE).dataCollision).toBe(0x00);
  });

  it('sets a bit in $D01F in the first line after the vertical blanking, under an open border', () => {
    expect(ran(overIdle(FIRST_SHOWN_LINE), FIRST_SHOWN_LINE).dataCollision).toBe(0x01);
  });

  it('sets no bit in $D01E for sprites that meet in the first four pixels of the step after its clear', () => {
    const seen = seenBySecondRead(twoSprites, V.REG_SPRITE_COLLISION, 0x12);
    expect(seen).toEqual(range(AFTER_HOLD_X, SECOND_READ_LAST_X));
  });

  it('sets no IMMC for sprites that meet in the last pixel in which $D01E stays clear', () => {
    expect(immcAfterClear(AFTER_HOLD_X - 1)).toBe(0x00);
  });

  it('sets IMMC for sprites that meet in the first pixel after those in which $D01E stays clear', () => {
    expect(immcAfterClear(AFTER_HOLD_X)).toBe(V.IRR_SPRITE_COLLISION);
  });

  it('sets a bit in $D01F for a sprite over the foreground from the first pixel of the step after its clear', () => {
    const seen = seenBySecondRead((x) => place(spriteRig(ALL_FOREGROUND), 2, x, [DOT]), V.REG_DATA_COLLISION, 0x04);
    expect(seen).toEqual(range(AFTER_CLEAR_X, SECOND_READ_LAST_X));
  });
});
