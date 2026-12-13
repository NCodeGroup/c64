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
const BYTES_PER_PIXEL = 4;
const OPAQUE = 0xff;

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
