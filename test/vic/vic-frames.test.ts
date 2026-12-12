// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Whole frames of the machine against golden frames (docs/designs/vic-ii.md, section 15): the Open ROMs' start
// screen in standard text mode, and a bitmap screen on a machine whose KERNAL is one jump to itself. Each screen is
// also compared with its memory drawn by the mode's rule, which holds whoever wrote the golden frame.

import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { C64Machine, RomSet } from '../../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { bootToReady, machineOn, runFrames } from '../machine-helpers.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';

const TIMEOUT = 60_000;
const GOLDEN = fileURLToPath(new URL('./golden/', import.meta.url));
// The display window with RSEL and CSEL set: lines 51 to 250, and X coordinates 24 to 343 (Bauer 3.4), which the
// frame holds from column 136 (docs/designs/vic-ii.md, section 15).
const FIRST_LINE = 51;
const FIRST_COLUMN = 136;
const COLUMNS = 40;
const ROWS = 25;
const SCREEN = 0x0400;
const BITMAP = 0x2000;

/**
 * A frame as the golden frames hold it: a header line, then one line per raster line, each a list of runs
 * `<index>*<count>` with the palette index as one hexadecimal digit.
 */
function frameText(m: C64Machine): string {
  const { frame, frameWidth, frameHeight } = m.vic;
  const lines = [`#ncode-c64-frame ${frameWidth} ${frameHeight}`];
  for (let y = 0; y < frameHeight; y++) {
    const runs: string[] = [];
    let x = 0;
    while (x < frameWidth) {
      const index = frame[y * frameWidth + x]!;
      let end = x + 1;
      while (end < frameWidth && frame[y * frameWidth + end] === index) end++;
      runs.push(`${index.toString(16)}*${end - x}`);
      x = end;
    }
    lines.push(runs.join(' '));
  }
  return `${lines.join('\n')}\n`;
}

/** A frame's display window, one string of hexadecimal digits per line. */
function windowLines(m: C64Machine): string[] {
  const { frame, frameWidth } = m.vic;
  const lines: string[] = [];
  for (let y = 0; y < ROWS * 8; y++) {
    let text = '';
    for (let x = 0; x < COLUMNS * 8; x++) {
      text += frame[(FIRST_LINE + y) * frameWidth + FIRST_COLUMN + x]!.toString(16);
    }
    lines.push(text);
  }
  return lines;
}

/** The window as `pixel` gives each bit of each character cell. */
function drawnBy(pixel: (cell: number, y: number, bit: number) => number): string[] {
  const lines: string[] = [];
  for (let y = 0; y < ROWS * 8; y++) {
    let text = '';
    for (let x = 0; x < COLUMNS * 8; x++) text += pixel(COLUMNS * (y >> 3) + (x >> 3), y & 7, x & 7).toString(16);
    lines.push(text);
  }
  return lines;
}

/** The Open ROMs at their start screen, two frames after `READY.` is in screen memory. */
function startScreen(): C64Machine {
  const m = machineOn(readOpenRoms());
  bootToReady(m);
  runFrames(m, 2);
  return m;
}

/** A KERNAL that is one jump to itself at the reset vector's address, and empty BASIC and character images. */
function idleRoms(): RomSet {
  const kernal = new Uint8Array(0x2000);
  kernal.set([0x4c, 0x00, 0xe0], 0); // $E000: JMP $E000
  kernal.set([0x00, 0xe0], 0x1ffc); // the reset vector, $FFFC
  return { basic: new Uint8Array(0x2000), kernal, chargen: new Uint8Array(0x1000) };
}

/** A machine that has drawn two frames of a bitmap at `$2000` with its colours in the video matrix at `$0400`. */
function bitmapScreen(): C64Machine {
  const m = machineOn(idleRoms());
  for (let cell = 0; cell < COLUMNS * ROWS; cell++) {
    const row = Math.floor(cell / COLUMNS);
    const column = cell % COLUMNS;
    m.bus.ram[SCREEN + cell] = (((column % 15) + 1) << 4) | (row % 16);
    for (let y = 0; y < 8; y++)
      m.bus.ram[BITMAP + cell * 8 + y] = [0xf0, 0x0f, 0xff, 0x3c, 0x81][(column + row + y) % 5]!;
  }
  m.vic.write(0x11, 0x3b); // DEN, BMM, RSEL, YSCROLL 3
  m.vic.write(0x16, 0x08); // CSEL, XSCROLL 0
  m.vic.write(0x18, 0x18); // the video matrix at $0400, the bitmap at $2000
  m.vic.write(0x20, 14);
  runFrames(m, 2);
  return m;
}

describe('the frame of a text screen', () => {
  const skip = !OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA;

  it.skipIf(skip)(
    "draws the Open ROMs' start screen as screen memory and the character ROM give it",
    { timeout: TIMEOUT },
    () => {
      const m = startScreen();
      const base = (m.vic.read(0x18) & 0x0e) << 10;
      const background = m.vic.read(0x21) & 0x0f;
      const want = drawnBy((cell, y, bit) => {
        const data = m.bus.vicRead(base | (m.bus.ram[SCREEN + cell]! << 3) | y);
        return (data & (0x80 >> bit)) !== 0 ? m.bus.colorRam[cell]! & 0x0f : background;
      });
      expect(windowLines(m)).toEqual(want);
    },
  );

  it.skipIf(skip)("draws the golden frame of the Open ROMs' start screen", { timeout: TIMEOUT }, async () => {
    const m = startScreen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}open-roms-start.frame.txt`);
  });
});

describe('the frame of a bitmap screen', () => {
  it('draws a bitmap as its bytes and the video matrix give it', () => {
    const m = bitmapScreen();
    const want = drawnBy((cell, y, bit) => {
      const colors = m.bus.ram[SCREEN + cell]!;
      return (m.bus.ram[BITMAP + cell * 8 + y]! & (0x80 >> bit)) !== 0 ? colors >> 4 : colors & 0x0f;
    });
    expect(windowLines(m)).toEqual(want);
  });

  it('draws the golden frame of the bitmap screen', async () => {
    const m = bitmapScreen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}bitmap.frame.txt`);
  });
});
