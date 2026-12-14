// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The VIC-II's border unit on the 6569: the 24- and 25-line and the 38- and 40-column borders, the opened lower, upper
// and side borders, and the two bad line effects FLI and VSP that the display unit makes (docs/designs/vic-ii.md,
// section 15; Bauer 3.9 and 3.14).

import { describe, expect, it } from 'vitest';
import { VIC_BORDER } from '../../packages/core/src/state/layout.ts';
import {
  ADDRESS_DMA_DELAY,
  ADDRESS_IDLE,
  BORDER_MAIN,
  BORDER_SET_COND,
  BORDER_VERTICAL,
  type Vic,
} from '../../packages/core/src/vic/vic.ts';
import { byteAt, colorAt, createVic, OPCODE_NIBBLE, runTo, type VicRig } from './helpers.ts';

const WIDTH = 504; // 63 cycles of 8 pixels
const HEIGHT = 312;
// The frame holds X coordinate 0 in column 112 (docs/designs/vic-ii.md, section 15). The steps of the cycles 14 to 61
// draw the canvas and the border: the X coordinates -8 to 375.
const COLUMN_OF_X0 = 112;
const FIRST_X = -8;
const LAST_X = 375;
const FIRST_LINE = 51; // the first line of the display window with RSEL set, and of the first bad line with YSCROLL 3
const WINDOW_X = 24; // the first X coordinate of the display window with CSEL set
const WINDOW_WIDTH = 320;
const BORDER = 14;
const BACKGROUND = 6;
const VM_AND_CB = 0x14; // $D018: the video matrix at $0400 and the character generator at $1000
const TEXT = 0x1b; // $D011: DEN, RSEL, YSCROLL 3
const TEXT_24_LINES = 0x13; // the same with RSEL clear
const TEXT_YSCROLL_4 = 0x1c; // the same with YSCROLL 4
const NO_DEN = 0x0b; // $D011: RSEL and YSCROLL 3 with DEN clear
const COLUMNS_40 = 0x08; // $D016: CSEL
const COLUMNS_38 = 0x00;
const REG_CTRL1 = 0x11;
const REG_CTRL2 = 0x16;
const FAKE_CHAR = 0xff; // the character pointer a c-access reads before the VIC-II holds the bus (Q7)
const FAKE_COLOR = OPCODE_NIBBLE;

type Pixel = (line: number, x: number) => number;

/** A pixel of standard text mode: the character generator at `$1000`, the bit's colour from the colour line. */
function textPixel(vc: number, rc: number, bit: number): number {
  const data = byteAt(0x1000 | (byteAt(0x0400 | vc) << 3) | rc);
  return (data & (0x80 >> bit)) !== 0 ? colorAt(vc) : BACKGROUND;
}

/** A pixel of the character `FAKE_CHAR` with the colour `FAKE_COLOR`, which a c-access reads too early. */
function fakePixel(rc: number, bit: number): number {
  return (byteAt(0x1000 | (FAKE_CHAR << 3) | rc) & (0x80 >> bit)) !== 0 ? FAKE_COLOR : BACKGROUND;
}

/** A pixel of the idle state: the byte the g-access read at `address`, black where it has a bit set. */
function idlePixel(bit: number, address = ADDRESS_IDLE): number {
  return (byteAt(address) & (0x80 >> bit)) !== 0 ? 0 : BACKGROUND;
}

/** The text screen of 40 columns by 25 rows, whose first row is in line 51, at the X coordinate `x` of line `line`. */
function textScreen(line: number, x: number): number {
  const row = line - FIRST_LINE;
  const column = x - WINDOW_X;
  return textPixel(40 * (row >> 3) + (column >> 3), row & 7, column & 7);
}

/** A VIC-II that has drawn two frames of the text screen with the registers as given. */
function drawn(d011: number, d016: number): VicRig {
  const rig = createVic();
  rig.vic.write(0x18, VM_AND_CB);
  rig.vic.write(REG_CTRL1, d011);
  rig.vic.write(REG_CTRL2, d016);
  rig.vic.write(0x20, BORDER);
  rig.vic.write(0x21, BACKGROUND);
  runTo(rig.vic, HEIGHT - 1, 63);
  runTo(rig.vic, HEIGHT - 1, 63);
  return rig;
}

/** The pixel of line `line` at the X coordinate `x`, -8 to 375. */
function pixelAt(vic: Vic, line: number, x: number): number {
  return vic.frame[line * WIDTH + COLUMN_OF_X0 + x]!;
}

/**
 * The first pixels, as `line:x`, of the lines `from` to `to` that differ from `expected`, over the X coordinates the
 * steps draw. An empty list is a frame that equals it.
 */
function differences(vic: Vic, expected: Pixel, from = 0, to = HEIGHT - 1): string[] {
  const found: string[] = [];
  for (let line = from; line <= to && found.length < 8; line++) {
    for (let x = FIRST_X; x <= LAST_X && found.length < 8; x++) {
      const pixel = pixelAt(vic, line, x);
      if (pixel !== expected(line, x)) found.push(`${line}:${x} is ${pixel}, not ${expected(line, x)}`);
    }
  }
  return found;
}

/** The pixels of a display window `[firstLine, lastLine]` by `[firstX, lastX]` on the text screen, else the border. */
function windowed(firstLine: number, lastLine: number, firstX: number, lastX: number): Pixel {
  return (line, x) =>
    line >= firstLine && line <= lastLine && x >= firstX && x <= lastX ? textScreen(line, x) : BORDER;
}

describe('Vic border unit', () => {
  describe('the sizes of the display window (Bauer 3.4, 3.9)', () => {
    it.each([
      ['25 lines and 40 columns', TEXT, COLUMNS_40, 51, 250, 24, 343],
      ['24 lines and 40 columns', TEXT_24_LINES, COLUMNS_40, 55, 246, 24, 343],
      ['25 lines and 38 columns', TEXT, COLUMNS_38, 51, 250, 31, 334],
      ['24 lines and 38 columns', TEXT_24_LINES, COLUMNS_38, 55, 246, 31, 334],
    ])('draws %s', (_name, d011, d016, firstLine, lastLine, firstX, lastX) => {
      const { vic } = drawn(d011, d016);
      expect(differences(vic, windowed(firstLine, lastLine, firstX, lastX))).toEqual([]);
    });

    it('shows only the border where DEN is clear, the idle state included', () => {
      const { vic } = drawn(NO_DEN, COLUMNS_40);
      expect(differences(vic, () => BORDER)).toEqual([]);
    });
  });

  describe('the opened borders (Bauer 3.14.1)', () => {
    /** The text screen with RSEL cleared in line 249, so the lower comparison value 247 has passed, then set again. */
    function lowerOpened(): VicRig {
      const rig = drawn(TEXT, COLUMNS_40);
      runTo(rig.vic, 249, 30);
      rig.vic.write(REG_CTRL1, TEXT_24_LINES);
      runTo(rig.vic, 252, 10);
      rig.vic.write(REG_CTRL1, TEXT);
      runTo(rig.vic, HEIGHT - 1, 63);
      return rig;
    }

    /** The idle state's graphics in the display window's X coordinates, the border outside them. */
    const idleWindow: Pixel = (_line, x) =>
      x >= WINDOW_X && x < WINDOW_X + WINDOW_WIDTH ? idlePixel((x - WINDOW_X) & 7) : BORDER;

    it('opens the lower border where RSEL is cleared between the lines 247 and 251', () => {
      const { vic } = lowerOpened();
      expect(differences(vic, idleWindow, 251, HEIGHT - 1)).toEqual([]);
    });

    it('keeps the lower border open through the upper border of the next frame', () => {
      const { vic } = lowerOpened();
      runTo(vic, FIRST_LINE - 1, 63);
      expect(differences(vic, idleWindow, 0, FIRST_LINE - 1)).toEqual([]);
    });

    /** Line 100 with CSEL cleared in its cycle 56, so neither right comparison value matches, and set in cycle 58. */
    function sideOpened(): VicRig {
      const rig = drawn(TEXT, COLUMNS_40);
      runTo(rig.vic, 100, 56);
      rig.vic.write(REG_CTRL2, COLUMNS_38);
      runTo(rig.vic, 100, 58);
      rig.vic.write(REG_CTRL2, COLUMNS_40);
      runTo(rig.vic, 101, 63);
      return rig;
    }

    it('opens the right border where CSEL is cleared in cycle 56', () => {
      const { vic } = sideOpened();
      const opened: Pixel = (line, x) => {
        if (x < WINDOW_X) return BORDER;
        return x < WINDOW_X + WINDOW_WIDTH ? textScreen(line, x) : BACKGROUND;
      };
      expect(differences(vic, opened, 100, 100)).toEqual([]);
    });

    it('leaves the left border of the next line open, and closes the right border again', () => {
      const { vic } = sideOpened();
      const next: Pixel = (line, x) => {
        if (x < WINDOW_X) return BACKGROUND;
        return x < WINDOW_X + WINDOW_WIDTH ? textScreen(line, x) : BORDER;
      };
      expect(differences(vic, next, 101, 101)).toEqual([]);
    });
  });

  describe('the effects of a bad line that starts late', () => {
    it('shows the three characters a c-access reads too early as FLI does (Bauer 3.14.3)', () => {
      // YSCROLL 4 in cycle 14 makes line 52 a bad line from cycle 15; RC is not cleared, so the line draws row 1.
      const { vic } = drawn(TEXT, COLUMNS_40);
      runTo(vic, 52, 14);
      vic.write(REG_CTRL1, TEXT_YSCROLL_4);
      runTo(vic, 52, 63);
      const fli: Pixel = (line, x) => {
        const column = (x - WINDOW_X) >> 3;
        return column < 3 ? fakePixel(1, (x - WINDOW_X) & 7) : textScreen(line, x);
      };
      const inWindow: Pixel = (line, x) => (x >= WINDOW_X && x < WINDOW_X + WINDOW_WIDTH ? fli(line, x) : BORDER);
      expect(differences(vic, inWindow, 52, 52)).toEqual([]);
    });

    it('shifts the line right by the cycles after cycle 14 and keeps VC short, as VSP does (Bauer 3.14.6)', () => {
      // YSCROLL 3 written in cycle 16 of line 51, which had YSCROLL 4: the bad line starts in cycle 17, and the c- and
      // g-accesses begin two cycles late, so the first two characters are the idle state's, the second read at $38FF
      // in the step that finds the bad line (Q17), and the next three the fake ones. RC is 7, as the last row left it,
      // since no bad line cleared it in cycle 14 (Bauer 3.7.2), so the line draws the eighth pixel row, and VC ends the
      // line at 38, which RC 7 takes as VCBASE in cycle 58.
      const { vic } = drawn(TEXT_YSCROLL_4, COLUMNS_40);
      runTo(vic, FIRST_LINE, 16);
      vic.write(REG_CTRL1, TEXT);
      runTo(vic, FIRST_LINE, 63);
      const vsp: Pixel = (_line, x) => {
        const column = (x - WINDOW_X) >> 3;
        const bit = (x - WINDOW_X) & 7;
        if (x < WINDOW_X || x >= WINDOW_X + WINDOW_WIDTH) return BORDER;
        if (column < 2) return idlePixel(bit, column === 0 ? ADDRESS_IDLE : ADDRESS_DMA_DELAY);
        return column < 5 ? fakePixel(7, bit) : textPixel(column - 2, 7, bit);
      };
      expect(differences(vic, vsp, FIRST_LINE, FIRST_LINE)).toEqual([]);
      expect([vic.vc, vic.vcBase]).toEqual([38, 38]);
    });
  });

  describe('the state', () => {
    it('powers on with both flip-flops and the set condition clear', () => {
      const { vic } = createVic();
      vic.flush();
      expect(new Uint8Array(vic.block)[VIC_BORDER]).toBe(0);
    });

    it('flushes the flip-flops and the set condition into one byte', () => {
      // Line 251 reached its lower comparison value in cycle 1: both flip-flops and the condition are set.
      const { vic } = drawn(TEXT, COLUMNS_40);
      runTo(vic, 251, 5);
      vic.flush();
      expect(new Uint8Array(vic.block)[VIC_BORDER]).toBe(BORDER_MAIN | BORDER_VERTICAL | BORDER_SET_COND);
    });

    it('adopts the three bits of the byte and masks the others', () => {
      const { vic } = drawn(TEXT, COLUMNS_40);
      new Uint8Array(vic.block)[VIC_BORDER] = 0xf8 | BORDER_SET_COND;
      vic.adopt();
      expect([vic.borderMain, vic.borderVertical, vic.borderSetCond]).toEqual([0, 0, 1]);
    });
  });
});
