// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// VICE's VICII/colorfetchbug/main.prg on the Open ROMs, so every push runs it: the program's first bad line starts in
// idle state, in the cycle that triggers a DMA delay, so the VIC-II shows an idle byte in row 32, columns 40 to 47:
// VICE's reference the byte at $3FFF, $55, and the 6569 the byte at $38FF, $8A, in black over the blue background,
// which ADR-1037 corrects (docs/references/vice-testprogs.md, "VICII/vsp-tester"; docs/designs/vic-ii.md, Q17). The
// Open ROMs leave the side borders blue where the reference shows light blue, and the rest of the screen shows the
// ROM's characters, in which the Open ROMs differ from Commodore's: the test compares the eight pixels the correction
// draws, which neither changes. test/vice/vice-vicii.test.ts runs its line of test/vice/vicii.txt, the whole screen, on
// Commodore's ROMs.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { decodePng, type Rgba } from './png.ts';
import { differingRuns, drawPatches, runScreenshot, type ViceScreenshot } from './screenshot.ts';
import { VICII_CORRECTIONS, VICII_PROGRAMS, viciiReference } from './vicii-programs.ts';

const PATH = 'VICII/colorfetchbug/main.prg';
const DATA = join(TEST_DATA, 'vice-testprogs');
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const TIMEOUT = 60_000;
const BYTES_PER_PIXEL = 4;
const ROW = 32; // the row of the idle byte that ADR-1037 corrects
const FIRST_COLUMN = 40; // the byte's eight pixels, the X coordinates 32 to 39
const LAST_COLUMN = 47;
const SHOWN_RUNS = 8; // the runs of differing pixels a failure names: eight pixels hold no more

let shot: ViceScreenshot | undefined;

/** The file `path` of the set; skips where it isn't fetched, unless CI requires the test data. */
function fetched(context: TestContext, path: string): Uint8Array {
  const file = join(DATA, path);
  if (!existsSync(file)) {
    if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: ${FETCH}`);
    context.skip(`${file} is missing: ${FETCH}`);
  }
  return new Uint8Array(readFileSync(file));
}

/** The program's run on the Open ROMs and the old CIA, with the screenshot at its end, made once. */
function run(context: TestContext): ViceScreenshot {
  if (shot === undefined) {
    const limit = VICII_PROGRAMS.find((p) => p.path === PATH)?.limit;
    if (limit === undefined) throw new Error(`${PATH} has no line in test/vice/vicii.txt`);
    shot = runScreenshot(readOpenRoms(), fetched(context, PATH), 'old', limit);
  }
  return shot;
}

/** `image` with the pixels of row `row` from column `first` to `last` of `from`, an image of the same size. */
function withPixels(image: Rgba, from: Rgba, row: number, first: number, last: number): Rgba {
  const start = (row * image.width + first) * BYTES_PER_PIXEL;
  const end = (row * image.width + last + 1) * BYTES_PER_PIXEL;
  const pixels = image.pixels.slice();
  pixels.set(from.pixels.subarray(start, end), start);
  return { width: image.width, height: image.height, pixels };
}

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(`VICE's ${PATH} on the Open ROMs`, () => {
  it('writes $00 to $D7FF', { timeout: TIMEOUT }, (context) => {
    const { ended, exit, screen } = run(context).run;
    expect([ended, exit], screen.join('\n')).toEqual(['exit', 0x00]);
  });

  it(`shows row ${ROW}, columns ${FIRST_COLUMN} to ${LAST_COLUMN}, of its reference as ADR-1037 corrects it`, {
    timeout: TIMEOUT,
  }, (context) => {
    const { image } = run(context);
    const reference = decodePng(fetched(context, viciiReference(PATH)));
    const correction = VICII_CORRECTIONS.get(PATH);
    if (correction === undefined) throw new Error(`${PATH} has no correction in test/vice/vicii-programs.ts: ADR-1037`);
    const corrected = drawPatches(reference, correction.drawn);
    const runs = differingRuns(withPixels(corrected, image, ROW, FIRST_COLUMN, LAST_COLUMN), corrected, SHOWN_RUNS);
    expect(runs, runs.join('\n')).toEqual([]);
  });
});
