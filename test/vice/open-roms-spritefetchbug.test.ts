// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// VICE's VICII/spritefetchbug/test-136-2a.prg on the Open ROMs, so every push runs it: eight multicolour sprites,
// expanded in X and Y, in 42 raster lines with the side border open. Sprite 0 is at X $136, so its last pair of bits
// shows while its shift register is frozen for its own data cycles: the 6569 shows both bits of the pair there, and
// VICE's reference the first bit alone, which ADR-1039 corrects in 160 pixels (docs/references/vice-testprogs.md,
// "VICII/spritefetchbug"; docs/designs/vic-ii.md, section 18 and Q20). The program writes its sprites' bytes itself,
// and its text lines show the ROM's characters, in which the Open ROMs differ from Commodore's: the test compares the
// rows the sprites show in below the screen's first text line, which hold no character. test/vice/vice-vicii.test.ts
// runs its line of test/vice/vicii.txt, the whole screen, on Commodore's ROMs.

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

const PATH = 'VICII/spritefetchbug/test-136-2a.prg';
const DATA = join(TEST_DATA, 'vice-testprogs');
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const TIMEOUT = 60_000;
const BYTES_PER_PIXEL = 4;
const FIRST_ROW = 43; // the row below the screen's first text line, which ends in row 42
const LAST_ROW = 82; // the sprites' last row: Y $38, and 21 lines of data on two raster lines each
const SHOWN_RUNS = 32; // the runs of differing pixels a failure names, more than the 20 that ADR-1039 corrects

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

/** `image` with the rows `first` to `last` of `from`, an image of the same size, in place of its own. */
function withRows(image: Rgba, from: Rgba, first: number, last: number): Rgba {
  const start = first * image.width * BYTES_PER_PIXEL;
  const end = (last + 1) * image.width * BYTES_PER_PIXEL;
  const pixels = image.pixels.slice();
  pixels.set(from.pixels.subarray(start, end), start);
  return { width: image.width, height: image.height, pixels };
}

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(`VICE's ${PATH} on the Open ROMs`, () => {
  it('writes $00 to $D7FF', { timeout: TIMEOUT }, (context) => {
    const { ended, exit, screen } = run(context).run;
    expect([ended, exit], screen.join('\n')).toEqual(['exit', 0x00]);
  });

  it(`shows rows ${FIRST_ROW} to ${LAST_ROW} of its reference as ADR-1039 corrects it`, {
    timeout: TIMEOUT,
  }, (context) => {
    const { image } = run(context);
    const reference = decodePng(fetched(context, viciiReference(PATH)));
    const correction = VICII_CORRECTIONS.get(PATH);
    if (correction === undefined) throw new Error(`${PATH} has no correction in test/vice/vicii-programs.ts: ADR-1039`);
    const corrected = drawPatches(reference, correction.drawn);
    const runs = differingRuns(withRows(corrected, image, FIRST_ROW, LAST_ROW), corrected, SHOWN_RUNS);
    expect(runs, runs.join('\n')).toEqual([]);
  });
});
