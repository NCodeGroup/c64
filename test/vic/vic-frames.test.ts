// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Whole frames of the machine against golden frames (docs/designs/vic-ii.md, section 15): the Open ROMs' start
// screen in standard text mode, and a bitmap screen, a multicolour text screen, a multicolour bitmap screen, an ECM
// text screen and a screen in each of the three invalid modes on a machine whose KERNAL is one jump to itself. Each
// screen is also compared with its memory drawn by the mode's rule, which holds whoever wrote the golden frame.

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
const CHARS = 0x2000; // the character generator of the screens on the idle machine, in RAM
// The colours of the screens on the idle machine: the border, then background colours 0 to 3, $D021 to $D024.
const BORDER = 14;
const BACKGROUNDS = [6, 2, 5, 7];
// Bytes whose four pairs of bits are 00, 01, 10 and 11 in each order, and some single bits.
const PATTERNS = [0x1b, 0xe4, 0x6c, 0x93, 0x55, 0xaa];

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

/** The four pairs of bits of a byte, the leftmost first, as a multicolour mode takes them. */
function pairOf(data: number, bit: number): number {
  return (data >> (6 - (bit & 6))) & 3;
}

/**
 * A machine with the idle ROMs that has drawn two frames of `d011` and `d016`, the video matrix at `$0400` and the
 * character generator or bitmap at `$2000`, after `fill` wrote screen memory, colour RAM and `$2000`.
 */
function idleScreen(d011: number, d016: number, fill: (m: C64Machine, cell: number) => void): C64Machine {
  const m = machineOn(idleRoms());
  for (let cell = 0; cell < COLUMNS * ROWS; cell++) fill(m, cell);
  m.vic.write(0x11, d011);
  m.vic.write(0x16, d016);
  m.vic.write(0x18, 0x18); // the video matrix at $0400, the character generator or the bitmap at $2000
  m.vic.write(0x20, BORDER);
  for (let n = 0; n < BACKGROUNDS.length; n++) m.vic.write(0x21 + n, BACKGROUNDS[n]!);
  runFrames(m, 2);
  return m;
}

/** Multicolour text: 256 characters of patterns, each cell's screen code its number and its colour from 0 to 15. */
function mcTextScreen(): C64Machine {
  return idleScreen(0x1b, 0x18, (m, cell) => {
    m.bus.ram[SCREEN + cell] = cell & 0xff;
    m.bus.colorRam[cell] = cell % 16;
    if (cell < 256) for (let y = 0; y < 8; y++) m.bus.ram[CHARS + cell * 8 + y] = PATTERNS[(cell + y) % 6]!;
  });
}

/** A cell of a multicolour bitmap: a bitmap of patterns, its colours from the video matrix and colour RAM. */
function mcBitmapCell(m: C64Machine, cell: number): void {
  const row = Math.floor(cell / COLUMNS);
  const column = cell % COLUMNS;
  m.bus.ram[SCREEN + cell] = (((column % 15) + 1) << 4) | (row % 16);
  m.bus.colorRam[cell] = (column + row) % 16;
  for (let y = 0; y < 8; y++) m.bus.ram[BITMAP + cell * 8 + y] = PATTERNS[(column + row + y) % 6]!;
}

/**
 * A cell of ECM text: 64 characters of patterns, each cell's screen code seven times its number, so all four background
 * colours show, and its colour from 0 to 15, half of them with the MC flag.
 */
function ecmCell(m: C64Machine, cell: number): void {
  m.bus.ram[SCREEN + cell] = (cell * 7) & 0xff;
  m.bus.colorRam[cell] = cell % 16;
  if (cell < 64) for (let y = 0; y < 8; y++) m.bus.ram[CHARS + cell * 8 + y] = PATTERNS[(cell + y) % 6]!;
}

/** Multicolour bitmap: a bitmap of patterns, its colours from the video matrix and colour RAM. */
function mcBitmapScreen(): C64Machine {
  return idleScreen(0x3b, 0x18, mcBitmapCell);
}

/** ECM text: the cells of `ecmCell`. */
function ecmScreen(): C64Machine {
  return idleScreen(0x5b, 0x08, ecmCell);
}

/** Invalid text mode, ECM and MCM: the ECM text screen's memory, which the mode draws black (Bauer 3.7.3.6). */
function invalidTextScreen(): C64Machine {
  return idleScreen(0x5b, 0x18, ecmCell);
}

/** Invalid bitmap mode 1, ECM and BMM: the multicolour bitmap's memory, which the mode draws black (Bauer 3.7.3.7). */
function invalidBitmap1Screen(): C64Machine {
  return idleScreen(0x7b, 0x08, mcBitmapCell);
}

/** Invalid bitmap mode 2, ECM, BMM and MCM: the same memory, which the mode draws black (Bauer 3.7.3.8). */
function invalidBitmap2Screen(): C64Machine {
  return idleScreen(0x7b, 0x18, mcBitmapCell);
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

describe('the frame of a multicolour text screen', () => {
  it('draws multicolour text as its characters, its colours and the MC flag give it', () => {
    const m = mcTextScreen();
    const want = drawnBy((cell, y, bit) => {
      const data = m.bus.ram[CHARS + (m.bus.ram[SCREEN + cell]! << 3) + y]!;
      const color = m.bus.colorRam[cell]! & 0x0f;
      if ((color & 0x08) === 0) return (data & (0x80 >> bit)) !== 0 ? color : BACKGROUNDS[0]!;
      const pair = pairOf(data, bit);
      return pair === 3 ? color & 0x07 : BACKGROUNDS[pair]!;
    });
    expect(windowLines(m)).toEqual(want);
  });

  it('draws the golden frame of the multicolour text screen', async () => {
    const m = mcTextScreen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}mc-text.frame.txt`);
  });
});

describe('the frame of a multicolour bitmap screen', () => {
  it('draws a multicolour bitmap as its bytes, the video matrix and colour RAM give it', () => {
    const m = mcBitmapScreen();
    const want = drawnBy((cell, y, bit) => {
      const char = m.bus.ram[SCREEN + cell]!;
      const pair = pairOf(m.bus.ram[BITMAP + cell * 8 + y]!, bit);
      return [BACKGROUNDS[0]!, char >> 4, char & 0x0f, m.bus.colorRam[cell]! & 0x0f][pair]!;
    });
    expect(windowLines(m)).toEqual(want);
  });

  it('draws the golden frame of the multicolour bitmap screen', async () => {
    const m = mcBitmapScreen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}mc-bitmap.frame.txt`);
  });
});

describe('the frame of an ECM text screen', () => {
  it("draws ECM text as its characters' bits 0 to 5, their bits 6 and 7 and the colours give it", () => {
    const m = ecmScreen();
    const want = drawnBy((cell, y, bit) => {
      const char = m.bus.ram[SCREEN + cell]!;
      const data = m.bus.ram[CHARS + ((char & 0x3f) << 3) + y]!;
      return (data & (0x80 >> bit)) !== 0 ? m.bus.colorRam[cell]! & 0x0f : BACKGROUNDS[char >> 6]!;
    });
    expect(windowLines(m)).toEqual(want);
  });

  it('draws the golden frame of the ECM text screen', async () => {
    const m = ecmScreen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}ecm-text.frame.txt`);
  });
});

describe('the frame of an invalid text screen', () => {
  it('draws invalid text black, whatever its characters and colours', () => {
    expect(windowLines(invalidTextScreen())).toEqual(drawnBy(() => 0));
  });

  it('draws the golden frame of the invalid text screen', async () => {
    const m = invalidTextScreen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}invalid-text.frame.txt`);
  });
});

describe('the frame of an invalid bitmap 1 screen', () => {
  it('draws invalid bitmap 1 black, whatever its bitmap and colours', () => {
    expect(windowLines(invalidBitmap1Screen())).toEqual(drawnBy(() => 0));
  });

  it('draws the golden frame of the invalid bitmap 1 screen', async () => {
    const m = invalidBitmap1Screen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}invalid-bitmap1.frame.txt`);
  });
});

describe('the frame of an invalid bitmap 2 screen', () => {
  it('draws invalid bitmap 2 black, whatever its bitmap and colours', () => {
    expect(windowLines(invalidBitmap2Screen())).toEqual(drawnBy(() => 0));
  });

  it('draws the golden frame of the invalid bitmap 2 screen', async () => {
    const m = invalidBitmap2Screen();
    await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}invalid-bitmap2.frame.txt`);
  });
});
