// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The screenshot harness of VICE's programs: runs a program as runner.ts does, to its write to $D7FF, takes the frame
// at that cycle, crops it to the screen VICE's reference screenshots show, maps it through the Pepto PAL palette, and
// compares it pixel for pixel with the program's reference PNG, writing both images and a difference image where they
// differ (docs/references/vice-testprogs.md, "Reference screenshots"; docs/lookups/vice-screens.ts).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PALETTES, SCREENSHOT_PALETTE } from '../../packages/web/src/lookups/palettes.ts';
import { VICE_SCREENS, VICE_WINDOW_WIDTH, type ViceScreenModel } from '../../docs/lookups/vice-screens.ts';
import type { RomSet } from '../../packages/core/src/index.ts';
import { encodePng, type Rgba } from './png.ts';
import { runStarted, startVice, type ViceCia, type ViceRun } from './runner.ts';

/** The model the machine draws: the 6569, whose frame starts its rows at raster line 0. */
export const SCREENSHOT_MODEL: ViceScreenModel = '6569';
/** The frame's column of X coordinate 24, the display window's left edge (docs/designs/vic-ii.md, section 15). */
export const WINDOW_COLUMN = 136;
/** The colours of the difference image: black where the images agree, magenta where they differ. */
export const SAME = 0x000000;
export const DIFFERENT = 0xff00ff;
/** The palette indexes of black and blue (docs/references/palettes.md, "Colour index and name"). */
export const BLACK = 0;
export const BLUE = 6;
const BYTES_PER_PIXEL = 4;
const OPAQUE = 0xff;
const BYTE_PIXELS = 8; // a byte of graphics shows one pixel per bit, bit 7 first
const HEX = 16;
const RUN_DIGITS = /^[0-9a-f]+$/; // a run's pixels: one digit of a palette index each

/** The size of the screen VICE shows for `model`: the window and both borders, the lines from first to last. */
export function screenSize(model: ViceScreenModel): { width: number; height: number } {
  const s = VICE_SCREENS[model];
  return { width: s.leftBorder + VICE_WINDOW_WIDTH + s.rightBorder, height: s.lastLine - s.firstLine + 1 };
}

/** Writes `rgb`, 0xRRGGBB, opaque, at pixel `index` of `pixels`. */
function setPixel(pixels: Uint8Array, index: number, rgb: number): void {
  const at = index * BYTES_PER_PIXEL;
  pixels[at] = rgb >> 16;
  pixels[at + 1] = (rgb >> 8) & 0xff;
  pixels[at + 2] = rgb & 0xff;
  pixels[at + 3] = OPAQUE;
}

/**
 * The screenshot VICE would take of `frame`, the 6569's frame of palette indexes, `frameWidth` columns by its lines:
 * the screen of SCREENSHOT_MODEL cropped from it, each index mapped through SCREENSHOT_PALETTE.
 */
export function screenshotOf(frame: Uint8Array, frameWidth: number): Rgba {
  const s = VICE_SCREENS[SCREENSHOT_MODEL];
  const { width, height } = screenSize(SCREENSHOT_MODEL);
  const left = WINDOW_COLUMN - s.leftBorder;
  if (left + width > frameWidth || (s.lastLine + 1) * frameWidth > frame.length) {
    throw new RangeError(
      `a frame ${frameWidth} pixels wide of ${frame.length} pixels holds no screen of ${width} by ${height}`,
    );
  }
  const rgb = PALETTES[SCREENSHOT_PALETTE].rgb;
  const pixels = new Uint8Array(width * height * BYTES_PER_PIXEL);
  for (let y = 0; y < height; y++) {
    const row = (s.firstLine + y) * frameWidth + left;
    for (let x = 0; x < width; x++) setPixel(pixels, y * width + x, rgb[frame[row + x]!]!);
  }
  return { width, height, pixels };
}

/** The result of one comparison: the pixels that differ, and the files written for them. */
export interface ScreenshotComparison {
  readonly differences: number;
  readonly written: readonly string[];
}

/** True where pixel (`x`, `y`) of `a` and of `b` exist and hold the same four bytes. */
function samePixel(a: Rgba, b: Rgba, x: number, y: number): boolean {
  if (x >= a.width || y >= a.height || x >= b.width || y >= b.height) return false;
  const i = (y * a.width + x) * BYTES_PER_PIXEL;
  const j = (y * b.width + x) * BYTES_PER_PIXEL;
  for (let k = 0; k < BYTES_PER_PIXEL; k++) if (a.pixels[i + k] !== b.pixels[j + k]) return false;
  return true;
}

/**
 * Compares `actual` with `reference` pixel for pixel. Where any pixel differs, or one image has a pixel the other
 * lacks, writes `<name>.actual.png`, `<name>.reference.png` and `<name>.diff.png` into `folder`: the difference image
 * spans both images, SAME where they agree and DIFFERENT elsewhere. Where they agree, writes nothing.
 */
export function compareScreenshot(actual: Rgba, reference: Rgba, folder: string, name: string): ScreenshotComparison {
  const width = Math.max(actual.width, reference.width);
  const height = Math.max(actual.height, reference.height);
  const diff = new Uint8Array(width * height * BYTES_PER_PIXEL);
  let differences = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const same = samePixel(actual, reference, x, y);
      if (!same) differences++;
      setPixel(diff, y * width + x, same ? SAME : DIFFERENT);
    }
  }
  if (differences === 0) return { differences, written: [] };
  mkdirSync(folder, { recursive: true });
  const files: [string, Rgba][] = [
    [`${name}.actual.png`, actual],
    [`${name}.reference.png`, reference],
    [`${name}.diff.png`, { width, height, pixels: diff }],
  ];
  const written = files.map(([file, image]) => {
    const path = join(folder, file);
    writeFileSync(path, encodePng(image));
    return path;
  });
  return { differences, written };
}

/**
 * The digit of pixel (`x`, `y`) of `image`: its index in SCREENSHOT_PALETTE, `?` where its colour is none of the
 * palette's, and `-` where the image has no such pixel.
 */
function digitAt(image: Rgba, x: number, y: number): string {
  if (x >= image.width || y >= image.height) return '-';
  const at = (y * image.width + x) * BYTES_PER_PIXEL;
  const p = image.pixels;
  const palette: readonly number[] = PALETTES[SCREENSHOT_PALETTE].rgb;
  const index = palette.indexOf((p[at]! << 16) | (p[at + 1]! << 8) | p[at + 2]!);
  return index < 0 || p[at + 3] !== OPAQUE ? '?' : index.toString(HEX);
}

/**
 * The first `limit` runs of pixels in which `actual` differs from `reference`, by rows, each as a line such as
 * `row 105 from column 216: 2 not 3`: the row, the run's first column, and a digit for each of its pixels, as
 * ScreenshotRun writes them, of `actual` and then of `reference`.
 */
export function differingRuns(actual: Rgba, reference: Rgba, limit: number): string[] {
  const width = Math.max(actual.width, reference.width);
  const height = Math.max(actual.height, reference.height);
  const lines: string[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width && lines.length < limit) {
      const column = x;
      let ours = '';
      let theirs = '';
      while (x < width && !samePixel(actual, reference, x, y)) {
        ours += digitAt(actual, x, y);
        theirs += digitAt(reference, x, y);
        x++;
      }
      if (x === column) x++;
      else lines.push(`row ${y} from column ${column}: ${ours} not ${theirs}`);
    }
  }
  return lines;
}

/** Eight pixels of a screenshot that show one byte of graphics, bit 7 first, in two colours of SCREENSHOT_PALETTE. */
export interface ScreenshotByte {
  /** The row of the eight pixels. */
  readonly row: number;
  /** The column of the first pixel, bit 7's. */
  readonly column: number;
  /** The byte the pixels show. */
  readonly byte: number;
  /** The palette index of a set bit's pixel. */
  readonly foreground: number;
  /** The palette index of a clear bit's pixel. */
  readonly background: number;
}

/** A copy of `image` with the eight pixels of `drawn` over it; throws a RangeError where they leave the image. */
export function drawByte(image: Rgba, drawn: ScreenshotByte): Rgba {
  const { row, column, byte, foreground, background } = drawn;
  if (row < 0 || row >= image.height || column < 0 || column + BYTE_PIXELS > image.width) {
    throw new RangeError(
      `a byte at column ${column} of row ${row} leaves an image of ${image.width} by ${image.height}`,
    );
  }
  const rgb = PALETTES[SCREENSHOT_PALETTE].rgb;
  const pixels = image.pixels.slice();
  for (let bit = 0; bit < BYTE_PIXELS; bit++) {
    const set = (byte >> (BYTE_PIXELS - 1 - bit)) & 1;
    setPixel(pixels, row * image.width + column + bit, rgb[set === 1 ? foreground : background]!);
  }
  return { width: image.width, height: image.height, pixels };
}

/** A run of pixels in one row of a screenshot, in colours of SCREENSHOT_PALETTE. */
export interface ScreenshotRun {
  /** The row of the pixels. */
  readonly row: number;
  /** The column of the first pixel. */
  readonly column: number;
  /** One hexadecimal digit for each pixel, its palette index, such as `06e`. */
  readonly pixels: string;
}

/**
 * A copy of `image` with the pixels of `run` over it; throws a RangeError where its digits are no palette indexes or
 * its pixels leave the image.
 */
export function drawRun(image: Rgba, run: ScreenshotRun): Rgba {
  const { row, column, pixels: digits } = run;
  if (!RUN_DIGITS.test(digits)) throw new RangeError(`the run '${digits}' is not one palette index for each pixel`);
  if (row < 0 || row >= image.height || column < 0 || column + digits.length > image.width) {
    throw new RangeError(
      `${digits.length} pixels at column ${column} of row ${row} leave an image of ${image.width} by ${image.height}`,
    );
  }
  const rgb = PALETTES[SCREENSHOT_PALETTE].rgb;
  const pixels = image.pixels.slice();
  for (let i = 0; i < digits.length; i++) {
    setPixel(pixels, row * image.width + column + i, rgb[Number.parseInt(digits[i]!, HEX)]!);
  }
  return { width: image.width, height: image.height, pixels };
}

/** What a correction draws over a reference: a byte of graphics or a run of pixels. */
export type ScreenshotPatch = ScreenshotByte | ScreenshotRun;

/** `image` with each of `patches` drawn over it, in their order; `image` itself is left as it was. */
export function drawPatches(image: Rgba, patches: readonly ScreenshotPatch[]): Rgba {
  let drawn = image;
  for (const patch of patches) drawn = 'byte' in patch ? drawByte(drawn, patch) : drawRun(drawn, patch);
  return drawn;
}

/** A run of a program and the screenshot of the frame when it ended. */
export interface ViceScreenshot {
  readonly run: ViceRun;
  readonly image: Rgba;
}

/** Runs `prg` as `runVice` does and takes the screenshot of the frame at the cycle the run ended. */
export function runScreenshot(roms: RomSet, prg: Uint8Array, cia: ViceCia, limit: number): ViceScreenshot {
  const m = startVice(roms, prg, cia);
  const run = runStarted(m, limit);
  return { run, image: screenshotOf(m.vic.frame, m.vic.frameWidth) };
}
