// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The VIC-II's pixels on the 6569: where the frame holds each pixel, standard text mode and standard bitmap mode, the
// closed border, and when a register write shows (docs/designs/vic-ii.md, section 15).

import { describe, expect, it } from 'vitest';
import { VIC_G1, VIC_REGS_PENDING, VIC_SR_COLOR } from '../../packages/core/src/state/layout.ts';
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
const TEXT = 0x1b; // $D011: DEN, RSEL, YSCROLL 3
const BITMAP = 0x3b; // the same with BMM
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

const textScreen: Pixel = (row, x) => textPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);
const bitmapScreen: Pixel = (row, x) => bitmapPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);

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

  it('draws text mode from the seventh pixel of the cycle after a write that clears BMM', () => {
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
      want += (i < 6 ? bitmap : text).toString(16);
    }
    expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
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

  it('clears the frame and the pixel pipeline at power-on', () => {
    const { vic } = drawn(TEXT, 0x14, 0x0b);
    runTo(vic, 100, WRITE_CYCLE);
    vic.powerOn();
    expect([vic.regsPending, vic.srData, vic.srChar, vic.srColor, vic.g1, vic.g2]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(vic.frame.every((pixel) => pixel === 0)).toBe(true);
  });
});
