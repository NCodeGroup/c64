// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The VIC-II's pixels on the 6569: where the frame holds each pixel, the five valid graphics modes, the three invalid
// ones and the colour bits they keep, the closed border, and when a register write shows (docs/designs/vic-ii.md,
// section 15).

import { describe, expect, it } from 'vitest';
import {
  VIC_G1,
  VIC_REGS_PENDING,
  VIC_SR_COLOR,
  VIC_SR_COLOR_BITS,
  VIC_SR_MC_FLOP,
} from '../../packages/core/src/state/layout.ts';
import { byteAt, colorAt, createVic, runTo, type VicRig } from './helpers.ts';

const WIDTH = 504; // 63 cycles of 8 pixels
const HEIGHT = 312;
// The display window with RSEL and CSEL set: lines 51 to 250 and X coordinates 24 to 343 (Bauer 3.4). The frame holds
// X coordinate 0 in column 112, so the window starts in column 136.
const FIRST_LINE = 51;
const FIRST_COLUMN = 136;
const WINDOW_WIDTH = 320;
const WINDOW_HEIGHT = 200;
const BORDER = 14;
const BACKGROUND = 6;
// Background colours 1 to 3, $D022 to $D024.
const BACKGROUND1 = 2;
const BACKGROUND2 = 5;
const BACKGROUND3 = 7;
const TEXT = 0x1b; // $D011: DEN, RSEL, YSCROLL 3
const BITMAP = 0x3b; // the same with BMM
const ECM = 0x5b; // the same with ECM
const ECM_BITMAP = 0x7b; // the same with ECM and BMM, an invalid mode
// ECM holds the g-access's address lines 9 and 10 low (Bauer 3.7.3.5 to 3.7.3.8).
const ECM_ADDRESS_MASK = 0x39ff;
// The line the colour bits' tests read: in the tests' memory its characters' last bits and last pairs take every value.
const COLOR_BITS_LINE = 101;
const MULTICOLOR = 0x18; // $D016: MCM, CSEL, XSCROLL 0
// The cycle the timing tests write in, and the first column of the cycle after it.
const WRITE_CYCLE = 30;
const NEXT_COLUMN = WRITE_CYCLE * 8;
const CYCLE_WIDTH = 8;

type Pixel = (row: number, x: number) => number;

/**
 * A VIC-II that has drawn two frames, so no pixel is from before the registers were written: the video matrix at
 * `$0400`, 40 columns, and `d011`, `d018` and `d016` as given.
 */
function drawn(d011: number, d018: number, d016 = 0x08): VicRig {
  const rig = createVic();
  rig.vic.write(0x18, d018);
  rig.vic.write(0x11, d011);
  rig.vic.write(0x16, d016);
  rig.vic.write(0x20, BORDER);
  rig.vic.write(0x21, BACKGROUND);
  rig.vic.write(0x22, BACKGROUND1);
  rig.vic.write(0x23, BACKGROUND2);
  rig.vic.write(0x24, BACKGROUND3);
  runTo(rig.vic, HEIGHT - 1, 63);
  runTo(rig.vic, HEIGHT - 1, 63);
  return rig;
}

/** A pixel of standard text mode: the character generator at `$1000`, the bit's colour from the colour line. */
function textPixel(vc: number, rc: number, bit: number, background = BACKGROUND): number {
  const data = byteAt(0x1000 | (byteAt(0x0400 | vc) << 3) | rc);
  return (data & (0x80 >> bit)) !== 0 ? colorAt(vc) : background;
}

/** A pixel of standard bitmap mode: the bitmap at `$2000`, both colours from the video matrix byte. */
function bitmapPixel(vc: number, rc: number, bit: number): number {
  const data = byteAt(0x2000 | (vc << 3) | rc);
  const char = byteAt(0x0400 | vc);
  return (data & (0x80 >> bit)) !== 0 ? char >> 4 : char & 0x0f;
}

/**
 * A pixel of multicolour text mode: a character whose colour nibble has bit 3, the MC flag, set takes two bits a pixel
 * for background colours 0 to 2 or the nibble's bits 0 to 2; any other is drawn as in standard text mode.
 */
function mcTextPixel(vc: number, rc: number, bit: number, background1 = BACKGROUND1): number {
  const data = byteAt(0x1000 | (byteAt(0x0400 | vc) << 3) | rc);
  const color = colorAt(vc);
  if ((color & 0x08) === 0) return textPixel(vc, rc, bit);
  return [BACKGROUND, background1, BACKGROUND2, color & 0x07][(data >> (6 - (bit & 6))) & 3]!;
}

/**
 * A pixel of multicolour bitmap mode: two bits a pixel for background colour 0, the video matrix byte's high or low
 * nibble, or the colour nibble.
 */
function mcBitmapPixel(vc: number, rc: number, bit: number): number {
  const data = byteAt(0x2000 | (vc << 3) | rc);
  const char = byteAt(0x0400 | vc);
  return [BACKGROUND, char >> 4, char & 0x0f, colorAt(vc)][(data >> (6 - (bit & 6))) & 3]!;
}

/**
 * A pixel of ECM text mode: the character's bits 6 and 7 pick background colour 0 to 3, and the g-access reads with
 * address lines 9 and 10 low, so it reads the character's bits 0 to 5 only.
 */
function ecmPixel(vc: number, rc: number, bit: number): number {
  const char = byteAt(0x0400 | vc);
  const data = byteAt((0x1000 | (char << 3) | rc) & 0x39ff);
  const backgrounds = [BACKGROUND, BACKGROUND1, BACKGROUND2, BACKGROUND3];
  return (data & (0x80 >> bit)) !== 0 ? colorAt(vc) : backgrounds[char >> 6]!;
}

const textScreen: Pixel = (row, x) => textPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);
const bitmapScreen: Pixel = (row, x) => bitmapPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);
const mcTextScreen: Pixel = (row, x) => mcTextPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);
const mcBitmapScreen: Pixel = (row, x) => mcBitmapPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);
const ecmScreen: Pixel = (row, x) => ecmPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);

/** The character of the cycle after a write in line `line`, its row counter and its byte of the character generator. */
function cellAfterWrite(line: number): { vc: number; rc: number; data: number } {
  const vc = 40 * ((line - FIRST_LINE) >> 3) + ((NEXT_COLUMN - FIRST_COLUMN) >> 3);
  const rc = (line - FIRST_LINE) & 7;
  return { vc, rc, data: byteAt(0x1000 | (byteAt(0x0400 | vc) << 3) | rc) };
}

/**
 * The colour bits the drawing keeps after each of the 40 steps that load a character of line `line`, cycles 18 to 57:
 * the bits of each step's last pixel, which the sprites' priority and collisions read (Bauer 3.8.2).
 */
function colorBitsOfLine(vic: VicRig['vic'], line: number): number[] {
  runTo(vic, line, 17);
  const bits: number[] = [];
  for (let cycle = 18; cycle <= 57; cycle++) {
    vic.cycle();
    bits.push(vic.srColorBits);
  }
  return bits;
}

/**
 * The colour bits of the last pixel of each character of line `line` with XSCROLL 0: the last pair of the byte that
 * `address` gives where `pairs` says the character takes two bits a pixel, and its last bit elsewhere.
 */
function lastBitsOfLine(
  line: number,
  address: (vc: number, rc: number) => number,
  pairs: (vc: number) => boolean,
): number[] {
  const rc = (line - FIRST_LINE) & 7;
  const bits: number[] = [];
  for (let column = 0; column < 40; column++) {
    const vc = 40 * ((line - FIRST_LINE) >> 3) + column;
    const data = byteAt(address(vc, rc));
    bits.push(pairs(vc) ? data & 3 : data & 1);
  }
  return bits;
}

/** The g-access's address in invalid text mode: ECM text's, from the character's bits 0 to 5 (Bauer 3.7.3.6). */
function invalidTextAddress(vc: number, rc: number): number {
  return (0x1000 | (byteAt(0x0400 | vc) << 3) | rc) & ECM_ADDRESS_MASK;
}

/** The g-access's address in the invalid bitmap modes: the bitmap's, lines 9 and 10 low (Bauer 3.7.3.7, 3.7.3.8). */
function invalidBitmapAddress(vc: number, rc: number): number {
  return (0x2000 | (vc << 3) | rc) & ECM_ADDRESS_MASK;
}

/** One hexadecimal digit per pixel of `count` pixels of a frame line, from `column`. */
function digits(frame: Uint8Array, line: number, column: number, count: number): string {
  let text = '';
  for (let i = 0; i < count; i++) text += frame[line * WIDTH + column + i]!.toString(16);
  return text;
}

/** The display window's lines `from` to `to`, a string of digits each. */
function windowLines(frame: Uint8Array, from = 0, to = WINDOW_HEIGHT - 1): string[] {
  const lines: string[] = [];
  for (let row = from; row <= to; row++) lines.push(digits(frame, FIRST_LINE + row, FIRST_COLUMN, WINDOW_WIDTH));
  return lines;
}

/** The same lines as `pixel` gives them. */
function expectedLines(pixel: Pixel, from = 0, to = WINDOW_HEIGHT - 1): string[] {
  const lines: string[] = [];
  for (let row = from; row <= to; row++) {
    let text = '';
    for (let x = 0; x < WINDOW_WIDTH; x++) text += pixel(row, x).toString(16);
    lines.push(text);
  }
  return lines;
}

describe('Vic pixels', () => {
  it('has a frame of 504 by 312 pixels', () => {
    const { vic } = createVic();
    expect([vic.frameWidth, vic.frameHeight, vic.frame.length]).toEqual([WIDTH, HEIGHT, WIDTH * HEIGHT]);
  });

  it('draws the 40 by 25 characters of standard text mode in the display window (Bauer 3.7.3.1)', () => {
    const { vic } = drawn(TEXT, 0x14);
    expect(windowLines(vic.frame)).toEqual(expectedLines(textScreen));
  });

  it('draws the 320 by 200 pixels of standard bitmap mode in the display window (Bauer 3.7.3.3)', () => {
    const { vic } = drawn(BITMAP, 0x18);
    expect(windowLines(vic.frame)).toEqual(expectedLines(bitmapScreen));
  });

  it('draws multicolour text mode, two bits a pixel where a character has the MC flag (Bauer 3.7.3.2)', () => {
    const { vic } = drawn(TEXT, 0x14, MULTICOLOR);
    expect(windowLines(vic.frame)).toEqual(expectedLines(mcTextScreen));
  });

  it('delays multicolour text by XSCROLL pixels, its pairs from the load', () => {
    const { vic } = drawn(TEXT, 0x14, MULTICOLOR | 3);
    const shifted: Pixel = (row, x) => (x < 3 ? BACKGROUND : mcTextScreen(row, x - 3));
    expect(windowLines(vic.frame)).toEqual(expectedLines(shifted));
  });

  it('draws multicolour bitmap mode, two bits a pixel (Bauer 3.7.3.4)', () => {
    const { vic } = drawn(BITMAP, 0x18, MULTICOLOR);
    expect(windowLines(vic.frame)).toEqual(expectedLines(mcBitmapScreen));
  });

  it('delays multicolour bitmap mode by XSCROLL pixels, its pairs from the load', () => {
    const { vic } = drawn(BITMAP, 0x18, MULTICOLOR | 5);
    const shifted: Pixel = (row, x) => (x < 5 ? BACKGROUND : mcBitmapScreen(row, x - 5));
    expect(windowLines(vic.frame)).toEqual(expectedLines(shifted));
  });

  it("draws ECM text mode, the background colour picked by a character's bits 6 and 7 (Bauer 3.7.3.5)", () => {
    const { vic } = drawn(ECM, 0x14);
    expect(windowLines(vic.frame)).toEqual(expectedLines(ecmScreen));
  });

  it('delays ECM text mode by XSCROLL pixels', () => {
    const { vic } = drawn(ECM, 0x14, 0x0b);
    // The first three pixels of a line are the emptied shift register's, on the background colour that the character
    // loaded last picks, the last of the line before; the test compares the pixels after them.
    const shifted: Pixel = (row, x) => ecmScreen(row, x - 3);
    const after = (lines: string[]) => lines.map((text) => text.slice(3));
    expect(after(windowLines(vic.frame))).toEqual(after(expectedLines((row, x) => (x < 3 ? 0 : shifted(row, x)))));
  });

  it('draws invalid text mode black (Bauer 3.7.3.6)', () => {
    const { vic } = drawn(ECM, 0x14, MULTICOLOR);
    expect(windowLines(vic.frame)).toEqual(expectedLines(() => 0));
  });

  it('draws invalid bitmap mode 1 black (Bauer 3.7.3.7)', () => {
    const { vic } = drawn(ECM_BITMAP, 0x18);
    expect(windowLines(vic.frame)).toEqual(expectedLines(() => 0));
  });

  it('draws invalid bitmap mode 2 black (Bauer 3.7.3.8)', () => {
    const { vic } = drawn(ECM_BITMAP, 0x18, MULTICOLOR);
    expect(windowLines(vic.frame)).toEqual(expectedLines(() => 0));
  });

  it("keeps invalid text mode's colour bits as multicolour text takes them, by the MC flag (Bauer 3.7.3.6)", () => {
    const { vic } = drawn(ECM, 0x14, MULTICOLOR);
    const pairs = (vc: number): boolean => (colorAt(vc) & 0x08) !== 0;
    expect(colorBitsOfLine(vic, COLOR_BITS_LINE)).toEqual(lastBitsOfLine(COLOR_BITS_LINE, invalidTextAddress, pairs));
  });

  it("keeps invalid bitmap mode 1's colour bits as standard bitmap takes them, one a pixel (Bauer 3.7.3.7)", () => {
    const { vic } = drawn(ECM_BITMAP, 0x18);
    expect(colorBitsOfLine(vic, COLOR_BITS_LINE)).toEqual(
      lastBitsOfLine(COLOR_BITS_LINE, invalidBitmapAddress, () => false),
    );
  });

  it("keeps invalid bitmap mode 2's colour bits as multicolour bitmap takes them, two a pixel (Bauer 3.7.3.8)", () => {
    const { vic } = drawn(ECM_BITMAP, 0x18, MULTICOLOR);
    expect(colorBitsOfLine(vic, COLOR_BITS_LINE)).toEqual(
      lastBitsOfLine(COLOR_BITS_LINE, invalidBitmapAddress, () => true),
    );
  });

  it('draws the border colour in every pixel outside the display window', () => {
    const { vic } = drawn(TEXT, 0x14);
    const inside = (line: number, column: number): boolean =>
      line >= FIRST_LINE &&
      line < FIRST_LINE + WINDOW_HEIGHT &&
      column >= FIRST_COLUMN &&
      column < FIRST_COLUMN + WINDOW_WIDTH;
    let others = 0;
    for (let line = 0; line < HEIGHT; line++) {
      for (let column = 0; column < WIDTH; column++) {
        if (!inside(line, column) && vic.frame[line * WIDTH + column] !== BORDER) others++;
      }
    }
    expect(others).toBe(0);
  });

  it('delays the characters by XSCROLL pixels and fills the gap with the background (Bauer 3.7.3)', () => {
    const { vic } = drawn(TEXT, 0x14, 0x0b);
    const shifted: Pixel = (row, x) => (x < 3 ? BACKGROUND : textScreen(row, x - 3));
    expect(windowLines(vic.frame)).toEqual(expectedLines(shifted));
  });

  it('delays the characters by seven pixels at XSCROLL 7, where the load is at the last pixel of a cycle', () => {
    const { vic } = drawn(TEXT, 0x14, 0x0f);
    const shifted: Pixel = (row, x) => (x < 7 ? BACKGROUND : textScreen(row, x - 7));
    expect(windowLines(vic.frame)).toEqual(expectedLines(shifted));
  });

  it('applies a write of XSCROLL one cycle late, and in every line after it', () => {
    const { vic } = drawn(TEXT, 0x14);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, 0x0b);
    runTo(vic, line + 1, 63);
    const row = line - FIRST_LINE;
    // The cycle after the write still loads at pixel 0; the next one has XSCROLL 3, and its first three pixels are
    // the emptied shift register's, so the characters after it are three pixels late.
    const firstShifted = NEXT_COLUMN + CYCLE_WIDTH - FIRST_COLUMN;
    const mid: Pixel = (r, x) =>
      x < firstShifted ? textScreen(r, x) : x < firstShifted + 3 ? BACKGROUND : textScreen(r, x - 3);
    const shifted: Pixel = (r, x) => (x < 3 ? BACKGROUND : textScreen(r, x - 3));
    expect(windowLines(vic.frame, row, row + 1)).toEqual([
      ...expectedLines(mid, row, row),
      ...expectedLines(shifted, row + 1, row + 1),
    ]);
  });

  it('draws the byte at $3FFF in black on the background in idle state (Bauer 3.7.3.9)', () => {
    // YSCROLL 7 puts the first bad line at line 55, so the window's first four lines are drawn in idle state.
    const { vic } = drawn(0x1f, 0x14);
    const idle: Pixel = (_row, x) => ((byteAt(0x3fff) & (0x80 >> (x & 7))) !== 0 ? 0 : BACKGROUND);
    expect(windowLines(vic.frame, 0, 3)).toEqual(expectedLines(idle, 0, 3));
  });

  it('shows a background colour from the second pixel of the cycle after its write', () => {
    const { vic } = drawn(TEXT, 0x14);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x21, 2);
    runTo(vic, line, 63);
    const row = line - FIRST_LINE;
    const split: Pixel = (r, x) =>
      textPixel(40 * (r >> 3) + (x >> 3), r & 7, x & 7, FIRST_COLUMN + x <= NEXT_COLUMN ? BACKGROUND : 2);
    expect(windowLines(vic.frame, row, row)).toEqual(expectedLines(split, row, row));
  });

  it('shows a border colour from the second pixel of the cycle after its write', () => {
    const { vic } = drawn(TEXT, 0x14);
    const line = 20;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x20, 2);
    runTo(vic, line, 63);
    expect(digits(vic.frame, line, 0, WIDTH)).toBe('e'.repeat(NEXT_COLUMN + 1) + '2'.repeat(WIDTH - NEXT_COLUMN - 1));
  });

  it('draws bitmap mode from the fifth pixel of the cycle after a write that sets BMM', () => {
    const { vic } = drawn(TEXT, 0x14);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x11, BITMAP);
    runTo(vic, line, WRITE_CYCLE + 1);
    const vc = 40 * ((line - FIRST_LINE) >> 3) + ((NEXT_COLUMN - FIRST_COLUMN) >> 3);
    const rc = (line - FIRST_LINE) & 7;
    const char = byteAt(0x0400 | vc);
    const data = byteAt(0x1000 | (char << 3) | rc);
    let want = '';
    for (let i = 0; i < 8; i++) {
      const one = (data & (0x80 >> i)) !== 0;
      const text = one ? colorAt(vc) : BACKGROUND;
      const bitmap = one ? char >> 4 : char & 0x0f;
      want += (i < 4 ? text : bitmap).toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it('draws text mode from the sixth pixel of the cycle after a write that clears BMM', () => {
    const { vic } = drawn(BITMAP, 0x18);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x11, TEXT);
    runTo(vic, line, WRITE_CYCLE + 1);
    const vc = 40 * ((line - FIRST_LINE) >> 3) + ((NEXT_COLUMN - FIRST_COLUMN) >> 3);
    const rc = (line - FIRST_LINE) & 7;
    const char = byteAt(0x0400 | vc);
    const data = byteAt(0x2000 | (vc << 3) | rc);
    let want = '';
    for (let i = 0; i < 8; i++) {
      const one = (data & (0x80 >> i)) !== 0;
      const text = one ? colorAt(vc) : BACKGROUND;
      const bitmap = one ? char >> 4 : char & 0x0f;
      want += (i < 5 ? bitmap : text).toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it('draws ECM text mode from the sixth pixel of the cycle after a write that clears BMM with ECM set', () => {
    const { vic } = drawn(ECM_BITMAP, 0x18);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x11, ECM);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, rc } = cellAfterWrite(line);
    // The shift register holds the byte that invalid bitmap mode 1's g-access read; from the sixth pixel ECM text mode
    // draws it, the video matrix byte's bits 6 and 7 picking the background colour.
    const data = byteAt(invalidBitmapAddress(vc, rc));
    const background = [BACKGROUND, BACKGROUND1, BACKGROUND2, BACKGROUND3][byteAt(0x0400 | vc) >> 6]!;
    let want = '';
    for (let i = 0; i < 8; i++) {
      const ecm = (data & (0x80 >> i)) !== 0 ? colorAt(vc) : background;
      want += (i < 5 ? 0 : ecm).toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it('draws bitmap mode from the seventh pixel of the cycle after a write that clears ECM in bitmap mode', () => {
    const { vic } = drawn(ECM_BITMAP, 0x18);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x11, BITMAP);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, rc } = cellAfterWrite(line);
    // From the seventh pixel standard bitmap mode draws the byte that invalid bitmap mode 1's g-access read.
    const data = byteAt(invalidBitmapAddress(vc, rc));
    const char = byteAt(0x0400 | vc);
    let want = '';
    for (let i = 0; i < 8; i++) {
      const bitmap = (data & (0x80 >> i)) !== 0 ? char >> 4 : char & 0x0f;
      want += (i < 6 ? 0 : bitmap).toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it('draws black from the fifth pixel of the cycle after a write that sets ECM in bitmap mode', () => {
    const { vic } = drawn(BITMAP, 0x18);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x11, ECM_BITMAP);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, rc } = cellAfterWrite(line);
    let want = '';
    for (let i = 0; i < 8; i++) want += (i < 4 ? bitmapPixel(vc, rc, i) : 0).toString(16);
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it('draws multicolour colours from the fifth pixel of the cycle after a write that sets MCM', () => {
    const { vic } = drawn(TEXT, 0x14);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, MULTICOLOR);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, data } = cellAfterWrite(line);
    // The character has the MC flag. From the fifth pixel the mode is multicolour, but the shift register still shifts
    // one bit a pixel, so a pixel's bit picks background colour 0 or 2; the eighth pixel shifts by MCM's pairs, and its
    // flip-flop, cleared by the rising MCM, keeps the seventh pixel's bits.
    expect(colorAt(vc) & 0x08).toBe(0x08);
    let want = '';
    for (let i = 0; i < 8; i++) {
      const one = (data & (0x80 >> Math.min(i, 6))) !== 0;
      want += (i < 4 ? (one ? colorAt(vc) : BACKGROUND) : one ? BACKGROUND2 : BACKGROUND).toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it('draws multicolour text in the whole cycle two cycles after a write that sets MCM', () => {
    const { vic } = drawn(TEXT, 0x14);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, MULTICOLOR);
    runTo(vic, line, WRITE_CYCLE + 2);
    const x = NEXT_COLUMN + CYCLE_WIDTH - FIRST_COLUMN;
    expect(digits(vic.frame, line, NEXT_COLUMN + CYCLE_WIDTH, 8)).toBe(
      expectedLines((r, i) => mcTextScreen(r, x + i), line - FIRST_LINE, line - FIRST_LINE)[0]!.slice(0, 8),
    );
  });

  it('keeps pixel pairs to the seventh pixel of the cycle after a write that clears MCM', () => {
    const { vic } = drawn(TEXT, 0x14, MULTICOLOR);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, 0x08);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, rc, data } = cellAfterWrite(line);
    // The first four pixels are multicolour. From the fifth the mode is text, but the shift register shifts by pairs
    // to the seventh pixel, so the fifth and sixth both show bit 3; the eighth shifts one bit and shows bit 0.
    const bits = [3, 3, 1, 0];
    let want = '';
    for (let i = 0; i < 8; i++) {
      const pixel = i < 4 ? mcTextPixel(vc, rc, i) : (data & (1 << bits[i - 4]!)) !== 0 ? colorAt(vc) : BACKGROUND;
      want += pixel.toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it("shows a held pair's high bit in the fifth pixel of the cycle after a write that clears MCM", () => {
    const { vic } = drawn(BITMAP, 0x18, MULTICOLOR | 1);
    const line = 156;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, 0x09);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, rc } = cellAfterWrite(line);
    // With XSCROLL 1 the fourth pixel takes bits 5 and 4 as a pair of multicolour bitmap mode and the fifth holds them,
    // in standard bitmap mode's colours: the pair's high bit picks the video matrix byte's high nibble or its low one.
    // In line 156 the bitmap byte's bits 5 and 4 differ.
    const data = byteAt(0x2000 | (vc << 3) | rc);
    const char = byteAt(0x0400 | vc);
    const want = (data & 0x20) !== 0 ? char >> 4 : char & 0x0f;
    expect(digits(vic.frame, line, NEXT_COLUMN + 4, 1)).toBe(want.toString(16));
  });

  it('shows the high bit of a held pair of multicolour text in the fifth pixel after a write that clears MCM', () => {
    const { vic } = drawn(TEXT, 0x14, MULTICOLOR | 1);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, 0x09);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, data } = cellAfterWrite(line);
    // With XSCROLL 1 the fourth pixel takes bits 5 and 4 as a pair of multicolour text mode, the colour nibble's MC
    // flag being set, and the fifth holds them in standard text mode's colours: the pair's high bit picks the colour
    // nibble or background colour 0, where the oracle takes the low bit (docs/designs/vic-ii.md, section 15). In line
    // 100 the character's bits 5 and 4 differ and its colour nibble has the MC flag.
    const want = (data & 0x20) !== 0 ? colorAt(vc) : BACKGROUND;
    expect(digits(vic.frame, line, NEXT_COLUMN + 4, 1)).toBe(want.toString(16));
  });

  it('shows the mode of a write that clears MCM with ECM set from the sixth pixel of the next step', () => {
    const { vic } = drawn(ECM, 0x14, MULTICOLOR);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, 0x08);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, rc } = cellAfterWrite(line);
    // The character has the MC flag. Invalid text mode draws black to the fifth pixel; ECM text mode shows from the
    // sixth, where the shift register still holds the pair of bits 3 and 2 that the fifth pixel took, so the sixth
    // pixel shows its high bit, bit 3, and the seventh and eighth show bit 1. In line 100 bit 3 is set and bits 1 and
    // 0 are clear.
    expect(colorAt(vc) & 0x08).toBe(0x08);
    const data = byteAt(invalidTextAddress(vc, rc));
    const background = [BACKGROUND, BACKGROUND1, BACKGROUND2, BACKGROUND3][byteAt(0x0400 | vc) >> 6]!;
    const bits = [3, 1, 1];
    let want = '0'.repeat(5);
    for (let i = 5; i < 8; i++) {
      const ecm = (data & (1 << bits[i - 5]!)) !== 0 ? colorAt(vc) : background;
      want += ecm.toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
  });

  it('pairs the bits to the last pixel of the step after a write that clears MCM with ECM set', () => {
    const { vic } = drawn(ECM, 0x14, MULTICOLOR);
    const line = 102;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, 0x08);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { vc, rc } = cellAfterWrite(line);
    // The eighth pixel holds the pair the seventh took, bits 1 and 0, and shows its high bit, bit 1, where a shift of
    // one bit a pixel would show bit 0. In line 102 bit 1 is set and bit 0 is clear.
    const data = byteAt(invalidTextAddress(vc, rc));
    const background = [BACKGROUND, BACKGROUND1, BACKGROUND2, BACKGROUND3][byteAt(0x0400 | vc) >> 6]!;
    const eighth = (data & 0x02) !== 0 ? colorAt(vc) : background;
    expect(digits(vic.frame, line, NEXT_COLUMN + 7, 1)).toBe(eighth.toString(16));
  });

  it('shifts one bit a pixel from the second step after a write that clears MCM with ECM set', () => {
    const { vic } = drawn(ECM, 0x14, MULTICOLOR);
    const line = 102;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, 0x08);
    runTo(vic, line, WRITE_CYCLE + 2);
    const { vc, rc } = cellAfterWrite(line);
    // The second step's eight pixels are the next character's eight bits in ECM text mode.
    let want = '';
    for (let bit = 0; bit < CYCLE_WIDTH; bit++) want += ecmPixel(vc + 1, rc, bit).toString(16);
    expect(digits(vic.frame, line, NEXT_COLUMN + CYCLE_WIDTH, CYCLE_WIDTH)).toBe(want);
  });

  it('clears the multicolour flip-flop before the eighth pixel of the cycle after a write that sets MCM', () => {
    const { vic } = drawn(TEXT, 0x14, 0x09);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x16, MULTICOLOR | 1);
    runTo(vic, line, WRITE_CYCLE + 1);
    const { data } = cellAfterWrite(line);
    // With XSCROLL 1 the load at the second pixel sets the flip-flop, so it would be set at the eighth; the rising MCM
    // clears it, and the eighth pixel keeps the seventh's bits: bit 2 of the character, on background colour 0 or 2.
    const seventh = ((data & 0x04) !== 0 ? BACKGROUND2 : BACKGROUND).toString(16);
    expect(digits(vic.frame, line, NEXT_COLUMN + 6, 2)).toBe(seventh + seventh);
  });

  it('shows background colour 1 from the second pixel of the cycle after its write', () => {
    const { vic } = drawn(TEXT, 0x14, MULTICOLOR);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x22, 9);
    runTo(vic, line, 63);
    const row = line - FIRST_LINE;
    const split: Pixel = (r, x) =>
      mcTextPixel(40 * (r >> 3) + (x >> 3), r & 7, x & 7, FIRST_COLUMN + x <= NEXT_COLUMN ? BACKGROUND1 : 9);
    expect(windowLines(vic.frame, row, row)).toEqual(expectedLines(split, row, row));
  });

  it('reads the bitmap in the g-access of the cycle after a write that clears BMM, and the characters after it', () => {
    const { vic, memory } = drawn(BITMAP, 0x18);
    const line = 100;
    runTo(vic, line, WRITE_CYCLE);
    vic.write(0x11, TEXT);
    memory.addresses.length = 0;
    vic.cycle();
    vic.cycle();
    // The g-accesses start in cycle 16, so the one of the cycle after the write reads character 15 of the row. With
    // $D018 $18 the bitmap and the character generator are both at $2000.
    const vc = 40 * ((line - FIRST_LINE) >> 3) + (WRITE_CYCLE + 1 - 16);
    const rc = (line - FIRST_LINE) & 7;
    expect(memory.addresses).toEqual([0x2000 | (vc << 3) | rc, 0x2000 | (byteAt(0x0400 | (vc + 1)) << 3) | rc]);
  });

  it('adopts the pixel pipeline in the middle of a line', () => {
    const a = drawn(TEXT, 0x14, 0x0b);
    const line = 100;
    runTo(a.vic, line, WRITE_CYCLE);
    a.vic.write(0x21, 2);
    a.vic.flush();
    const b = createVic();
    new Uint8Array(b.vic.block).set(new Uint8Array(a.vic.block));
    b.vic.adopt();
    runTo(a.vic, line, 63);
    runTo(b.vic, line, 63);
    const rest = WIDTH - NEXT_COLUMN;
    expect(digits(b.vic.frame, line, NEXT_COLUMN, rest)).toBe(digits(a.vic.frame, line, NEXT_COLUMN, rest));
  });

  it('masks the fields of the pixel pipeline it adopts', () => {
    const { vic } = createVic();
    vic.flush();
    const view = new DataView(vic.block);
    view.setUint8(VIC_REGS_PENDING, 0xfe);
    view.setUint8(VIC_SR_COLOR, 0xf5);
    view.setUint8(VIC_G1 + 2, 0xff);
    vic.adopt();
    expect([vic.regsPending, vic.srColor, vic.g1]).toEqual([0, 5, 0x1f0000]);
  });

  it('masks the multicolour flip-flop and the colour bits it adopts', () => {
    const { vic } = createVic();
    vic.flush();
    const view = new DataView(vic.block);
    view.setUint8(VIC_SR_MC_FLOP, 0xfe);
    view.setUint8(VIC_SR_COLOR_BITS, 0xff);
    vic.adopt();
    expect([vic.srMcFlop, vic.srColorBits]).toEqual([0, 3]);
  });

  it('clears the frame and the pixel pipeline at power-on', () => {
    const { vic } = drawn(TEXT, 0x14, MULTICOLOR | 3);
    runTo(vic, 100, WRITE_CYCLE);
    vic.powerOn();
    const fields = [
      vic.regsPending,
      vic.srData,
      vic.srChar,
      vic.srColor,
      vic.srMcFlop,
      vic.srColorBits,
      vic.g1,
      vic.g2,
    ];
    expect(fields).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(vic.frame.every((pixel) => pixel === 0)).toBe(true);
  });
});
