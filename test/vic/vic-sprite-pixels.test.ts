// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as V from '../../packages/core/src/vic/vic.ts';
import * as R from './sprite-rig.ts';
import { openBorder, pixels, place, ran, spriteRig } from './sprite-rig.ts';

const [B, E, F, C] = [R.BACKGROUND, R.BORDER, R.FOREGROUND, R.COLORS];
// A cell of the character $F0 starts at X 96, which the step of cycle 27 draws: the foreground in its first four
// pixels, the background in the others.
const HALF_CELLS = 0xf0;
const CELL_X = 96;
const STEP_OF_CELL = 27;
const BYTE = 0xff0000;
const NIBBLE = 0xf00000;
// The vertical blanking's last line and the first line after it.
const LAST_BLANK_LINE = 15;
const FIRST_SHOWN_LINE = 16;
// The right border's comparisons are in cycles 56 and 57, and cycle 61, which draws X 368 to 375, is the last one the
// frame takes pixels in. Sprite 0's data cycles are 58 and 59, so the step of cycle 60 is the one after its last byte.
const AFTER_BORDER_COMPARE = 58;
const AFTER_LAST_BYTE = 60;
const LAST_SHOWN_X = 375;
const NEW_COLOR = 9;

describe("Vic sprites' pixels", () => {
  it("draws a single colour sprite's set bits in its colour from its X, 24 pixels a row", () => {
    const vic = ran(place(spriteRig(), 0, 100, [0xa50003]));
    const c = C[0];
    expect(pixels(vic, 99, 26)).toEqual([B, c, B, c, B, B, c, B, c, ...new Array(14).fill(B), c, c, B]);
  });

  it('draws each bit of an X-expanded sprite two pixels wide', () => {
    const rig = place(spriteRig(), 0, 100, [0xa00001]);
    rig.vic.write(V.REG_SPRITE_EXPAND_X, 0x01);
    expect(pixels(ran(rig), 100, 8)).toEqual([C[0], C[0], B, B, C[0], C[0], B, B]);
  });

  it('draws each row of a Y-expanded sprite in two lines', () => {
    const rig = place(spriteRig(), 0, 100, [0x800000, 0x400000]);
    rig.vic.write(V.REG_SPRITE_EXPAND_Y, 0x01);
    const vic = ran(rig, R.LINE + 3);
    expect([0, 1, 2, 3].map((i) => pixels(vic, 100, 2, R.LINE + i))).toEqual([
      [C[0], B],
      [C[0], B],
      [B, C[0]],
      [B, C[0]],
    ]);
  });

  it("draws a multicolour sprite's pairs two pixels wide: 01 multicolour 0, 10 its colour, 11 multicolour 1", () => {
    const rig = place(spriteRig(), 2, 100, [0x1b0000]);
    rig.vic.write(V.REG_SPRITE_MC, 0x04);
    expect(pixels(ran(rig), 100, 9)).toEqual([B, B, R.MC0, R.MC0, C[2], C[2], R.MC1, R.MC1, B]);
  });

  it('draws a sprite whose priority bit is clear in front of the foreground', () => {
    const vic = ran(place(spriteRig(HALF_CELLS), 0, CELL_X, [BYTE]));
    expect(pixels(vic, CELL_X, 8)).toEqual(new Array(8).fill(C[0]));
  });

  it('draws a sprite whose priority bit is set behind the foreground and in front of the background', () => {
    const rig = place(spriteRig(HALF_CELLS), 0, CELL_X, [BYTE]);
    rig.vic.write(V.REG_SPRITE_PRIORITY, 0x01);
    expect(pixels(ran(rig), CELL_X, 8)).toEqual([F, F, F, F, C[0], C[0], C[0], C[0]]);
  });

  it('draws the sprite with the lower number where two sprites have a pixel', () => {
    const rig = place(place(spriteRig(), 5, 100, [BYTE]), 3, 104, [NIBBLE]);
    expect(pixels(ran(rig), 100, 8)).toEqual([C[5], C[5], C[5], C[5], C[3], C[3], C[3], C[3]]);
  });

  it("hides a sprite's pixels under the border", () => {
    const vic = ran(place(spriteRig(), 0, 20, [BYTE]));
    expect(pixels(vic, 20, 8)).toEqual([E, E, E, E, C[0], C[0], C[0], C[0]]);
  });

  it('draws no sprite in a line of the vertical blanking, under an open border', () => {
    const rig = openBorder(place(spriteRig(), 0, 100, [NIBBLE], LAST_BLANK_LINE), LAST_BLANK_LINE);
    expect(pixels(ran(rig, LAST_BLANK_LINE), 100, 4, LAST_BLANK_LINE)).toEqual([B, B, B, B]);
  });

  it('draws a sprite in the first line after the vertical blanking, under an open border', () => {
    const rig = openBorder(place(spriteRig(), 0, 100, [NIBBLE], FIRST_SHOWN_LINE), FIRST_SHOWN_LINE);
    expect(pixels(ran(rig, FIRST_SHOWN_LINE), 100, 4, FIRST_SHOWN_LINE)).toEqual(new Array(4).fill(C[0]));
  });

  it('draws no sprite after the last cycle the frame takes pixels in, under an open border', () => {
    const rig = place(spriteRig(), 3, LAST_SHOWN_X - 1, [NIBBLE]);
    ran(rig, R.LINE, AFTER_BORDER_COMPARE).borderMain = 0;
    expect(pixels(ran(rig), LAST_SHOWN_X - 1, 4)).toEqual([C[3], C[3], E, E]);
  });
});

describe("Vic sprites' shift registers", () => {
  it('shifts a row until the 32 bits of the register are empty, eight pixels past its 24', () => {
    // From X 97, the 31st shift is the last pixel of the fourth step and the 32nd the first of the fifth.
    const rig = place(spriteRig(), 0, CELL_X + 1, [0x000001]);
    const before = ran(rig, R.LINE, STEP_OF_CELL + 3).spriteSrActive;
    expect([before, ran(rig, R.LINE, STEP_OF_CELL + 4).spriteSrActive]).toEqual([0x01, 0x00]);
  });

  it('starts a sprite whose X is the last pixel of the step after its last data byte, in the line of its Y', () => {
    expect(ran(place(spriteRig(), 0, 367, [0xffffff]), R.LINE - 1, AFTER_LAST_BYTE).spriteSrActive).toBe(0x01);
  });

  it("shows a write to a sprite's colour from the second pixel of the next step", () => {
    const vic = ran(place(spriteRig(), 0, CELL_X, [0xffffff]), R.LINE, STEP_OF_CELL);
    vic.write(V.REG_SPRITE_COLOR, NEW_COLOR);
    vic.cycle();
    expect(pixels(vic, CELL_X + 7, 4)).toEqual([C[0], C[0], NEW_COLOR, NEW_COLOR]);
  });
});

// Sprite 0 from X 340, the fifth pixel of the step of cycle 57, with only bit 14 of its first row set, counting from
// the first bit shown: the bit reaches X 354, the third pixel of the step of cycle 59, which follows sprite 0's first
// data cycle, 58. The step of cycle 60 follows its last data cycle, 59.
const BEFORE_DATA_X = 340;
const BIT_14 = 0x000200;
const AFTER_FIRST_DATA_X = 352;
const AFTER_LAST_DATA_X = 360;
// A row whose first bit is clear and second set.
const SECOND_BIT = 0x400000;

/** Sprite 0 from X 340, only bit 14 of its first row set, run through line LINE with the right border open. */
function acrossDataCycles(): V.Vic {
  const rig = place(spriteRig(), 0, BEFORE_DATA_X, [BIT_14]);
  ran(rig, R.LINE, AFTER_BORDER_COMPARE).borderMain = 0;
  return ran(rig);
}

describe("Vic sprites' data cycles", () => {
  it('holds the colour bits of a sprite in the last five pixels of the step after its first data cycle', () => {
    // Bits 12 and 13 are clear and bit 14 is set; from the fourth pixel the register shifts no more, so the clear
    // bit 15 does not show.
    expect(pixels(acrossDataCycles(), AFTER_FIRST_DATA_X, 8)).toEqual([B, B, C[0], C[0], C[0], C[0], C[0], C[0]]);
  });

  it('stops the register of a sprite from the third pixel of the step after its last data cycle', () => {
    expect(pixels(acrossDataCycles(), AFTER_LAST_DATA_X, 3)).toEqual([C[0], C[0], B]);
  });

  it('starts a sprite at the eighth pixel of the step after its data cycles with the bytes they read', () => {
    // Until the load the register holds the bytes of the data bus, $FF00FF, whose first bits are set.
    const rig = place(spriteRig(), 0, AFTER_LAST_DATA_X + 7, [SECOND_BIT]);
    ran(rig, R.LINE - 1, AFTER_BORDER_COMPARE).borderMain = 0;
    expect(pixels(ran(rig, R.LINE - 1), AFTER_LAST_DATA_X + 7, 3, R.LINE - 1)).toEqual([B, C[0], B]);
  });
});

// The step of cycle 59 follows SprDisp, the mark of cycle 58: X 355 is its fourth pixel and X 356 its fifth.
const AFTER_SPR_DISP = 59;
const FOURTH_AFTER_SPR_DISP_X = 355;
// The byte at $3FFF, which the idle access reads as the second byte of a sprite whose DMA is off.
const IDLE_ADDRESS = 0x3fff;
const IDLE_BYTE = 0x0f;
// Sprite 3 from X 360, the first pixel of the step of cycle 60, which follows SprDisp: its sixteen pixels up to
// LAST_SHOWN_X are drawn in the line of its Y, before its data cycles, 1 and 2 of the next line.
const BEFORE_SPRITE_3_DATA_X = 360;

describe("Vic sprites' display", () => {
  it('starts a sprite that SprDisp displays only from the fifth pixel of the step after it', () => {
    const rig = place(spriteRig(), 3, FOURTH_AFTER_SPR_DISP_X, [0]);
    place(rig, 4, FOURTH_AFTER_SPR_DISP_X + 1, [0]);
    expect(ran(rig, R.LINE - 1, AFTER_SPR_DISP).spriteSrActive).toBe(0x10);
  });

  it('shows the idle bytes in the first line of a sprite whose X is before its data cycles', () => {
    // Sprite 3 reads its bytes in cycles 1 and 2, so in the line of its Y its register holds the bytes of the line
    // before, whose DMA was off: $FF and $FF from the data bus around the idle access's byte, $0F.
    const rig = place(spriteRig(), 3, BEFORE_SPRITE_3_DATA_X, [0]);
    rig.memory.bytes.set(IDLE_ADDRESS, IDLE_BYTE);
    ran(rig, R.LINE - 1, AFTER_BORDER_COMPARE).borderMain = 0;
    const c = C[3];
    expect(pixels(ran(rig, R.LINE - 1), BEFORE_SPRITE_3_DATA_X, 16, R.LINE - 1)).toEqual([
      ...new Array(8).fill(c),
      B,
      B,
      B,
      B,
      c,
      c,
      c,
      c,
    ]);
  });
});

// Every second bit of a row set, the first among them: each pixel of an unexpanded sprite alternates.
const EVERY_SECOND_BIT = 0xaaaaaa;
// Bit 14 set, bits 15 and 16 clear and bits 17 to 19 set, counting from the first bit shown.
const PAIRS_AFTER_BIT_14 = 0x000270;
const NEXT_CELL_X = CELL_X + 8;
const PAIR_11 = 0x03;

describe("Vic sprites' register writes", () => {
  it('stretches the bits of a sprite from the seventh pixel of the step after a write of $D01D', () => {
    const vic = ran(place(spriteRig(), 0, CELL_X, [EVERY_SECOND_BIT]), R.LINE, STEP_OF_CELL);
    vic.write(V.REG_SPRITE_EXPAND_X, 0x01);
    vic.cycle();
    // Bits 8 to 13 take a pixel each, and bit 14 the seventh and eighth pixels.
    const c = C[0];
    expect(pixels(vic, NEXT_CELL_X, 8)).toEqual([c, B, c, B, c, B, c, c]);
  });

  it('clears the multicolour flip-flop of a sprite at the eighth pixel of the step after a write of $D01C', () => {
    const vic = ran(place(spriteRig(), 0, CELL_X, [PAIRS_AFTER_BIT_14]), R.LINE, STEP_OF_CELL);
    vic.write(V.REG_SPRITE_MC, 0x01);
    vic.cycle();
    vic.cycle();
    // The eighth pixel holds the seventh's bit 14 in the sprite's colour, then the next pair, bits 16 and 17, 01, and
    // the pair after it, bits 18 and 19, 11, show two pixels each.
    expect(pixels(vic, NEXT_CELL_X + 6, 6)).toEqual([C[0], C[0], R.MC0, R.MC0, R.MC1, R.MC1]);
  });

  it('keeps the register of an expanded multicolour sprite running on a held pair after its word is empty', () => {
    const rig = place(spriteRig(), 0, CELL_X, [0]);
    rig.vic.write(V.REG_SPRITE_EXPAND_X, 0x01);
    rig.vic.write(V.REG_SPRITE_MC, 0x01);
    const vic = ran(rig, R.LINE, STEP_OF_CELL);
    // No program empties the word while a pair is held, since a row's bits stay in the word for eight shifts after it
    // shows them, so the test sets the register: the word empty, the pair 11 held, and the flip-flops set to shift
    // without taking a new pair. The pair shows in the first pixel and, the register still running, in the second.
    vic.spriteSr[0] = 0;
    vic.spriteColorBits[0] = PAIR_11;
    vic.spriteMcFlop = 0;
    vic.spriteXFlop = 0x01;
    vic.spriteSrActive = 0x01;
    vic.cycle();
    expect(pixels(vic, NEXT_CELL_X, 3)).toEqual([R.MC1, R.MC1, B]);
  });
});
