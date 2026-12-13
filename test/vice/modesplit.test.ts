// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs VICE's VICII/split-tests/modesplit/modesplit.prg on Commodore's ROMs from C64_ROMS through the screenshot
// harness and compares its whole screen with the program's reference screenshot: the mixed address of the oracle's
// gAccessAddr65x, ECM in the g-access after a write that clears it, the pixel a cleared BMM shows from and a held
// pair's colour (docs/designs/vic-ii.md, sections 14 and 15, Q11, Q13 and Q14; docs/references/vice-testprogs.md,
// "VICII/split-tests/modesplit"). The program and its reference come from the set vice-testprogs of
// test/data.lock.json, which tools/fetch-test-data.mjs fetches.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';
import { decodePng } from './png.ts';
import { compareScreenshot, runScreenshot } from './screenshot.ts';

const TIMEOUT = 60_000;
/** The program's folder in the fetched set. */
const FOLDER = join(TEST_DATA, 'vice-testprogs', 'VICII', 'split-tests', 'modesplit');
const PROGRAM = join(FOLDER, 'modesplit.prg');
const REFERENCE = join(FOLDER, 'references', 'modesplit.prg.png');
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const LIMIT = 20_000_000; // the timeout testbench/c64-testlist.in gives the program, in cycles

it(`modesplit shows the reference's whole screen ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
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
  const result = compareScreenshot(shot.image, reference, folder, 'modesplit');
  if (result.differences === 0) rmSync(folder, { recursive: true, force: true });
  expect(result.differences, `the images are in ${folder}`).toBe(0);
});
