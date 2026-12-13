// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs VICE's VICII/split-tests/modesplit/modesplit.prg on Commodore's ROMs from C64_ROMS through the screenshot
// harness and compares, with the program's reference screenshot, the cells whose g-access reads the mixed address of
// the oracle's gAccessAddr65x (docs/designs/vic-ii.md, section 14 and Q11; docs/references/vice-testprogs.md,
// "VICII/split-tests/modesplit"). The screen's other pixels are not this test's. The program and its reference come
// from the set vice-testprogs of test/data.lock.json, which tools/fetch-test-data.mjs fetches.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';
import { decodePng, type Rgba } from './png.ts';
import { compareScreenshot, runScreenshot } from './screenshot.ts';

const TIMEOUT = 60_000;
/** The program's folder in the fetched set. */
const FOLDER = join(TEST_DATA, 'vice-testprogs', 'VICII', 'split-tests', 'modesplit');
const PROGRAM = join(FOLDER, 'modesplit.prg');
const REFERENCE = join(FOLDER, 'references', 'modesplit.prg.png');
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const LIMIT = 20_000_000; // the timeout testbench/c64-testlist.in gives the program, in cycles
// The cells of the mixed address (vice-testprogs.md): in group g, 0 to 7, whose XSCROLL is g, the CELL_WIDTH pixels
// from column FIRST_COLUMN + g of the CELL_ROWS rows from FIRST_ROW + GROUP_ROWS * g.
const GROUPS = 8;
const FIRST_ROW = 44;
const GROUP_ROWS = 8;
const CELL_ROWS = 6;
const FIRST_COLUMN = 304;
const CELL_WIDTH = 8;
const BYTES_PER_PIXEL = 4;

/** The cells of `image`, group after group, as one image CELL_WIDTH pixels wide and GROUPS * CELL_ROWS high. */
function cellsOf(image: Rgba): Rgba {
  const row = CELL_WIDTH * BYTES_PER_PIXEL;
  const pixels = new Uint8Array(GROUPS * CELL_ROWS * row);
  for (let g = 0; g < GROUPS; g++) {
    for (let r = 0; r < CELL_ROWS; r++) {
      const from = ((FIRST_ROW + GROUP_ROWS * g + r) * image.width + FIRST_COLUMN + g) * BYTES_PER_PIXEL;
      pixels.set(image.pixels.subarray(from, from + row), (g * CELL_ROWS + r) * row);
    }
  }
  return { width: CELL_WIDTH, height: GROUPS * CELL_ROWS, pixels };
}

it(`modesplit shows the reference's pixels where the g-access reads the mixed address ${NEEDS_ROMS}`, {
  timeout: TIMEOUT,
}, (context) => {
  const set = requireRoms(context);
  for (const file of [PROGRAM, REFERENCE]) {
    if (!existsSync(file)) {
      if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: ${FETCH}`);
      context.skip(`${file} is missing: ${FETCH}`);
    }
  }
  const roms = { basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes };
  // testbench/c64-testlist.in runs it with vicii-pal and vicii-old, and names no CIA, so the old one.
  const shot = runScreenshot(roms, new Uint8Array(readFileSync(PROGRAM)), 'old', LIMIT);
  const reference = decodePng(new Uint8Array(readFileSync(REFERENCE)));
  const folder = mkdtempSync(join(tmpdir(), 'modesplit-'));
  const result = compareScreenshot(cellsOf(shot.image), cellsOf(reference), folder, 'modesplit-cells');
  if (result.differences === 0) rmSync(folder, { recursive: true, force: true });
  expect(result.differences, `the cells' images are in ${folder}`).toBe(0);
});
