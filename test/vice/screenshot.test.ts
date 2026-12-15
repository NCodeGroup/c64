// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The screenshot harness of VICE's programs: the crop and the palette on frames the tests fill, the comparison and the
// three images it writes, and a run on the Open ROMs to a program's write to $D7FF (docs/references/vice-testprogs.md,
// "Reference screenshots").

import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PIXELS_PER_CYCLE, VIC_GEOMETRY } from '../../packages/core/src/index.ts';
import { COLOUR_NAMES, PALETTES, SCREENSHOT_PALETTE } from '../../packages/web/src/lookups/palettes.ts';
import { VICE_SCREENS, VICE_WINDOW_FIRST_LINE, VICE_WINDOW_WIDTH } from '../../docs/lookups/vice-screens.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { decodePng, type Rgba } from './png.ts';
import {
  BLACK,
  BLUE,
  compareScreenshot,
  DIFFERENT,
  differingRuns,
  drawByte,
  drawPatches,
  drawRun,
  runScreenshot,
  SAME,
  SCREENSHOT_MODEL,
  screenshotOf,
  WINDOW_COLUMN,
} from './screenshot.ts';

const TIMEOUT = 60_000;
const LIMIT = 4_000_000; // cycles from power-on: the boot and the program's two frames end well before it
// The 6569's cycles of eight pixels (docs/designs/vic-ii.md, section 15).
const FRAME_WIDTH = VIC_GEOMETRY['6569'].cyclesPerLine * PIXELS_PER_CYCLE;
// Its lines (packages/core/src/lookups/vic-cycles.ts).
const FRAME_LINES = VIC_GEOMETRY['6569'].lines;
const SCREEN = VICE_SCREENS[SCREENSHOT_MODEL];
const LEFT = WINDOW_COLUMN - SCREEN.leftBorder; // the frame's column of the screenshot's first pixel
const RGB = PALETTES[SCREENSHOT_PALETTE].rgb;
const RED = 2;
// The load address $0801, then the suite's BASIC line 2016 SYS02062 and the end of the program (lorenz-suite.md).
const STUB = [0x01, 0x08, 0x0b, 0x08, 0xe0, 0x07, 0x9e, 0x30, 0x32, 0x30, 0x36, 0x32, 0x00, 0x00, 0x00];
// At $080E: SEI; a red border ($D020) and blue background ($D021); blue in all of colour RAM, so the text is blue on
// blue; then a whole frame from raster line $FF to line $FF again, and $00 to $D7FF; JMP to itself.
const BLUE_SCREEN = Uint8Array.from([
  ...STUB,
  ...[0x78, 0xa9, RED, 0x8d, 0x20, 0xd0, 0xa9, BLUE, 0x8d, 0x21, 0xd0],
  ...[0xa2, 0x00, 0x9d, 0x00, 0xd8, 0x9d, 0x00, 0xd9, 0x9d, 0x00, 0xda, 0x9d, 0xe8, 0xda, 0xe8, 0xd0, 0xf1],
  ...[0xa9, 0xff, 0xcd, 0x12, 0xd0, 0xd0, 0xfb, 0xcd, 0x12, 0xd0, 0xf0, 0xfb, 0xcd, 0x12, 0xd0, 0xd0, 0xfb],
  ...[0xa9, 0x00, 0x8d, 0xff, 0xd7, 0x4c, 0x40, 0x08],
]);
const WINDOW_LINES = 200; // the display window's lines with RSEL set (docs/references/vic-ii-bauer.md, section 3.4)

/** The 6569's frame with every pixel `index`. */
function frameOf(index: number): Uint8Array {
  return new Uint8Array(FRAME_WIDTH * FRAME_LINES).fill(index);
}

/** The bytes of pixel (`x`, `y`) of `image`. */
function pixel(image: Rgba, x: number, y: number): number[] {
  const at = (y * image.width + x) * 4;
  return [...image.pixels.subarray(at, at + 4)];
}

/** The four bytes of `rgb`, 0xRRGGBB, opaque. */
function bytesOf(rgb: number): number[] {
  return [rgb >> 16, (rgb >> 8) & 0xff, rgb & 0xff, 0xff];
}

/** An image of `width` by `height` pixels whose pixel (`x`, `y`) is `color(x, y)`, 0xRRGGBB. */
function imageOf(width: number, height: number, color: (x: number, y: number) => number): Rgba {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) pixels.set(bytesOf(color(x, y)), (y * width + x) * 4);
  return { width, height, pixels };
}

describe('the screenshot of a frame', () => {
  it("is as large as VICE's screen of the 6569, 384 by 272", () => {
    const image = screenshotOf(frameOf(0), FRAME_WIDTH);
    expect([image.width, image.height]).toEqual([384, 272]);
  });

  it("starts at the frame's column 104 and line 16", () => {
    const frame = frameOf(0);
    frame[SCREEN.firstLine * FRAME_WIDTH + LEFT] = 1;
    frame[SCREEN.firstLine * FRAME_WIDTH + LEFT - 1] = RED; // left of the screen
    frame[(SCREEN.firstLine - 1) * FRAME_WIDTH + LEFT] = RED; // above it
    const image = screenshotOf(frame, FRAME_WIDTH);
    expect([LEFT, SCREEN.firstLine, pixel(image, 0, 0)]).toEqual([104, 16, bytesOf(RGB[1]!)]);
  });

  it("ends at the frame's column 487 and line 287", () => {
    const frame = frameOf(0);
    const right = LEFT + 383;
    frame[SCREEN.lastLine * FRAME_WIDTH + right] = 1;
    frame[SCREEN.lastLine * FRAME_WIDTH + right + 1] = RED; // right of the screen
    frame[(SCREEN.lastLine + 1) * FRAME_WIDTH + right] = RED; // below it
    const image = screenshotOf(frame, FRAME_WIDTH);
    expect([right, SCREEN.lastLine, pixel(image, 383, 271)]).toEqual([487, 287, bytesOf(RGB[1]!)]);
  });

  it('maps each of the sixteen colours through the Pepto PAL palette', () => {
    const frame = frameOf(0);
    for (let i = 0; i < 16; i++) frame[SCREEN.firstLine * FRAME_WIDTH + LEFT + i] = i;
    const image = screenshotOf(frame, FRAME_WIDTH);
    const row = Array.from({ length: 16 }, (_, i) => pixel(image, i, 0));
    expect(row).toEqual(PALETTES.peptoPal.rgb.map(bytesOf));
  });

  it('refuses a frame narrower than the screen', () => {
    expect(() => screenshotOf(new Uint8Array(400 * FRAME_LINES), 400)).toThrow(
      'a frame 400 pixels wide of 124800 pixels holds no screen of 384 by 272',
    );
  });

  it('refuses a frame with fewer lines than the screen', () => {
    expect(() => screenshotOf(new Uint8Array(FRAME_WIDTH * 200), FRAME_WIDTH)).toThrow(
      'a frame 504 pixels wide of 100800 pixels holds no screen of 384 by 272',
    );
  });
});

describe('the comparison of a screenshot with its reference', () => {
  let folder = '';
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'screenshots-'));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  /** The written file `name` of the folder, decoded. */
  const read = (name: string) => decodePng(new Uint8Array(readFileSync(join(folder, name))));

  it('passes on a reference that matches, writing nothing', () => {
    const image = screenshotOf(frameOf(BLUE), FRAME_WIDTH);
    const result = compareScreenshot(
      image,
      imageOf(384, 272, () => RGB[BLUE]!),
      folder,
      'blue',
    );
    expect([result.differences, result.written, readdirSync(folder)]).toEqual([0, [], []]);
  });

  it("fails on a reference that doesn't match, writing the three images", () => {
    const image = screenshotOf(frameOf(BLUE), FRAME_WIDTH);
    const result = compareScreenshot(
      image,
      imageOf(384, 272, (x, y) => RGB[x === 5 && y === 7 ? RED : BLUE]!),
      folder,
      'one',
    );
    expect([result.differences, readdirSync(folder).sort()]).toEqual([
      1,
      ['one.actual.png', 'one.diff.png', 'one.reference.png'],
    ]);
  });

  it('names the three images it writes', () => {
    const image = screenshotOf(frameOf(BLUE), FRAME_WIDTH);
    const result = compareScreenshot(
      image,
      imageOf(384, 272, () => RGB[RED]!),
      folder,
      'red',
    );
    expect(result.written).toEqual(['red.actual.png', 'red.reference.png', 'red.diff.png'].map((f) => join(folder, f)));
  });

  it('writes the screenshot and the reference as they are', () => {
    const image = screenshotOf(frameOf(BLUE), FRAME_WIDTH);
    const reference = imageOf(384, 272, (x, y) => RGB[x === 5 && y === 7 ? RED : BLUE]!);
    compareScreenshot(image, reference, folder, 'one');
    expect([read('one.actual.png'), read('one.reference.png')]).toEqual([image, reference]);
  });

  it('marks the pixels that differ in magenta and the others in black', () => {
    const image = screenshotOf(frameOf(BLUE), FRAME_WIDTH);
    compareScreenshot(
      image,
      imageOf(384, 272, (x, y) => RGB[x === 5 && y === 7 ? RED : BLUE]!),
      folder,
      'one',
    );
    expect(read('one.diff.png')).toEqual(imageOf(384, 272, (x, y) => (x === 5 && y === 7 ? DIFFERENT : SAME)));
  });

  it('counts each pixel one image lacks as a difference', () => {
    const image = screenshotOf(frameOf(BLUE), FRAME_WIDTH);
    const result = compareScreenshot(
      image,
      imageOf(384, 270, () => RGB[BLUE]!),
      folder,
      'short',
    );
    expect([result.differences, read('short.diff.png')]).toEqual([
      2 * 384,
      imageOf(384, 272, (_, y) => (y >= 270 ? DIFFERENT : SAME)),
    ]);
  });
});

describe('the runs of pixels in which a screenshot differs from its reference', () => {
  const blue = () => imageOf(16, 8, () => RGB[BLUE]!);
  /** A blue image with a red pixel at each of `at`, [x, y]. */
  const red = (at: [number, number][]) =>
    imageOf(16, 8, (x, y) => RGB[at.some(([ax, ay]) => ax === x && ay === y) ? RED : BLUE]!);

  it("names a run's row, its first column and the palette indexes of both images", () => {
    const actual = red([
      [5, 7],
      [6, 7],
    ]);
    expect(differingRuns(actual, blue(), 4)).toEqual(['row 7 from column 5: 22 not 66']);
  });

  it('names each run of a row and the rows in their order', () => {
    const actual = red([
      [3, 1],
      [0, 0],
      [5, 1],
    ]);
    expect(differingRuns(actual, blue(), 4)).toEqual([
      'row 0 from column 0: 2 not 6',
      'row 1 from column 3: 2 not 6',
      'row 1 from column 5: 2 not 6',
    ]);
  });

  it('names no run of images that agree', () => {
    expect(differingRuns(blue(), blue(), 4)).toEqual([]);
  });

  it('stops after the runs its limit allows', () => {
    const actual = red([
      [0, 0],
      [2, 0],
      [0, 1],
    ]);
    expect(differingRuns(actual, blue(), 2)).toEqual(['row 0 from column 0: 2 not 6', 'row 0 from column 2: 2 not 6']);
  });

  it('writes - for each pixel an image lacks', () => {
    const narrow = imageOf(14, 8, () => RGB[BLUE]!);
    expect(differingRuns(narrow, blue(), 1)).toEqual(['row 0 from column 14: -- not 66']);
  });

  it('writes ? for a colour that is none of the palette', () => {
    const actual = imageOf(16, 8, (x, y) => (x === 15 && y === 7 ? DIFFERENT : RGB[BLUE]!));
    expect(differingRuns(actual, blue(), 1)).toEqual(['row 7 from column 15: ? not 6']);
  });
});

describe('a byte drawn over a screenshot', () => {
  const DRAWN = { row: 7, column: 5, byte: 0x8a, foreground: RED, background: BLUE };
  const SHOWN = [RED, BLUE, BLUE, BLUE, RED, BLUE, RED, BLUE]; // $8A, bit 7 first
  const black = () => imageOf(16, 8, () => RGB[BLACK]!);

  it('draws each set bit in the foreground and each clear bit in the background, bit 7 first', () => {
    const image = drawByte(black(), DRAWN);
    const row = Array.from({ length: 8 }, (_, i) => pixel(image, DRAWN.column + i, DRAWN.row));
    expect(row).toEqual(SHOWN.map((index) => bytesOf(RGB[index]!)));
  });

  it('changes no pixel outside its eight', () => {
    const image = drawByte(black(), DRAWN);
    const drawn = (x: number, y: number) => y === DRAWN.row && x >= DRAWN.column && x < DRAWN.column + 8;
    expect(image).toEqual(imageOf(16, 8, (x, y) => RGB[drawn(x, y) ? SHOWN[x - DRAWN.column]! : BLACK]!));
  });

  it('leaves the image it draws over as it was', () => {
    const image = black();
    drawByte(image, DRAWN);
    expect(image).toEqual(black());
  });

  it('refuses a byte that runs past the right edge', () => {
    expect(() => drawByte(black(), { ...DRAWN, column: 9 })).toThrow(
      'a byte at column 9 of row 7 leaves an image of 16 by 8',
    );
  });

  it('refuses a byte below the last row', () => {
    expect(() => drawByte(black(), { ...DRAWN, row: 8 })).toThrow(
      'a byte at column 5 of row 8 leaves an image of 16 by 8',
    );
  });

  it('draws a byte that ends at the right edge of the last row', () => {
    const image = drawByte(black(), { ...DRAWN, column: 8, row: 7 });
    const row = Array.from({ length: 8 }, (_, i) => pixel(image, 8 + i, 7));
    expect(row).toEqual(SHOWN.map((index) => bytesOf(RGB[index]!)));
  });

  it('refuses a byte left of the first column', () => {
    expect(() => drawByte(black(), { ...DRAWN, column: -1 })).toThrow(
      'a byte at column -1 of row 7 leaves an image of 16 by 8',
    );
  });

  it('refuses a byte above the first row', () => {
    expect(() => drawByte(black(), { ...DRAWN, row: -1 })).toThrow(
      'a byte at column 5 of row -1 leaves an image of 16 by 8',
    );
  });
});

describe('a run of pixels drawn over a screenshot', () => {
  const RUN = { row: 7, column: 5, pixels: '26e' };
  const black = () => imageOf(16, 8, () => RGB[BLACK]!);

  it('draws each digit as the pixel of its palette index, from the column on', () => {
    const image = drawRun(black(), RUN);
    const drawn = (x: number, y: number) => y === RUN.row && x >= RUN.column && x < RUN.column + 3;
    expect(image).toEqual(imageOf(16, 8, (x, y) => RGB[drawn(x, y) ? [RED, BLUE, 14][x - RUN.column]! : BLACK]!));
  });

  it('leaves the image it draws over as it was', () => {
    const image = black();
    drawRun(image, RUN);
    expect(image).toEqual(black());
  });

  it('draws a run that ends at the right edge of the last row', () => {
    const image = drawRun(black(), { ...RUN, column: 13 });
    expect(Array.from({ length: 3 }, (_, i) => pixel(image, 13 + i, 7))).toEqual(
      [RED, BLUE, 14].map((index) => bytesOf(RGB[index]!)),
    );
  });

  it.each([
    [{ ...RUN, column: 14 }, '3 pixels at column 14 of row 7 leave an image of 16 by 8'],
    [{ ...RUN, column: -1 }, '3 pixels at column -1 of row 7 leave an image of 16 by 8'],
    [{ ...RUN, row: 8 }, '3 pixels at column 5 of row 8 leave an image of 16 by 8'],
    [{ ...RUN, row: -1 }, '3 pixels at column 5 of row -1 leave an image of 16 by 8'],
  ])('refuses the run %j, which leaves the image', (run, message) => {
    expect(() => drawRun(black(), run)).toThrow(message);
  });

  it.each(['', '2g', '2E'])("refuses the digits '%s', which are not palette indexes", (pixels) => {
    expect(() => drawRun(black(), { ...RUN, pixels })).toThrow(
      `the run '${pixels}' is not one palette index for each pixel`,
    );
  });
});

describe('the patches drawn over a screenshot', () => {
  const BYTE = { row: 0, column: 0, byte: 0xff, foreground: RED, background: BLUE };
  const RUN = { row: 0, column: 6, pixels: '666' };
  const black = () => imageOf(16, 8, () => RGB[BLACK]!);

  it('draws a byte and a run in their order, the later over the earlier', () => {
    const colour = (x: number, y: number) => (y !== 0 || x > 8 ? BLACK : x < 6 ? RED : BLUE);
    expect(drawPatches(black(), [BYTE, RUN])).toEqual(imageOf(16, 8, (x, y) => RGB[colour(x, y)]!));
  });

  it('leaves the image it draws over as it was', () => {
    const image = black();
    drawPatches(image, [BYTE, RUN]);
    expect(image).toEqual(black());
  });

  it('gives the image as it is where there is no patch', () => {
    expect(drawPatches(black(), [])).toEqual(black());
  });
});

describe('the palette indexes the harness exports', () => {
  it('give black as index 0 and blue as index 6', () => {
    expect([BLACK, BLUE, COLOUR_NAMES[BLACK], COLOUR_NAMES[BLUE]]).toEqual([0, 6, 'black', 'blue']);
  });
});

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)("the screenshot of the test's own program's run", () => {
  it("takes the frame at the program's write to $D7FF", { timeout: TIMEOUT }, () => {
    const shot = runScreenshot(readOpenRoms(), BLUE_SCREEN, 'old', LIMIT);
    const top = VICE_WINDOW_FIRST_LINE - SCREEN.firstLine;
    const reference = imageOf(384, 272, (x, y) => {
      const inWindow = x >= SCREEN.leftBorder && x < SCREEN.leftBorder + VICE_WINDOW_WIDTH;
      return RGB[inWindow && y >= top && y < top + WINDOW_LINES ? BLUE : RED]!;
    });
    const folder = mkdtempSync(join(tmpdir(), 'screenshots-'));
    try {
      const result = compareScreenshot(shot.image, reference, folder, 'blue-screen');
      expect([shot.run.ended, shot.run.exit, result.differences]).toEqual(['exit', 0, 0]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
