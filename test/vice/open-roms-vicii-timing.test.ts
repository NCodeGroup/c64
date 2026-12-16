// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// VICE's three VICII/vicii_timing programs on the Open ROMs, so every push proves the corrections of ADR-1039: each
// screenshot differs from its reference in the 45 pixels the decision record names and in no other, and equals the
// reference with ADR-1039's correction drawn over it. The programs draw with a font of their own at $3000, so the
// screen does not depend on the character generator, and each writes $00 to $D7FF with the same screen on Commodore's
// ROMs and the Open ROMs. Their BASIC line starts with SYS(2080), which the Open ROMs' BASIC stops with ?SYNTAX ERROR
// IN 2019 (docs/references/open-roms.md, "Where a program sees the Open ROMs differ"), so the run writes it as SYS
// 2080. test/vice/vice-vicii.test.ts runs their lines of test/vice/vicii.txt, as they are, on Commodore's ROMs.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { decodePng, type Rgba } from './png.ts';
import { compareScreenshot, drawPatches, runScreenshot } from './screenshot.ts';
import { VICII_CORRECTIONS, VICII_PROGRAMS, viciiReference } from './vicii-programs.ts';

const FOLDER = 'VICII/vicii_timing/';
const NAMES = ['vicii_reg_timing.prg', 'vicii_reg_timing-a5.prg', 'vicii_reg_timing-ff.prg'];
const VICE_DATA = join(TEST_DATA, 'vice-testprogs');
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const TIMEOUT = 60_000;
const DIFFERING_PIXELS = 45;
const SYS = 0x9e; // BASIC's token of SYS (docs/references/lorenz-suite.md)
const LINE_TEXT = 6; // the PRG's first byte of BASIC text, after its load address, next line's link and line number
const CALL: readonly number[] = [SYS, ...new TextEncoder().encode('(2080)')]; // as the program's source writes it
const CALL_WRITTEN: readonly number[] = [SYS, ...new TextEncoder().encode(' 2080 ')]; // SYS 2080, as long as CALL

/** The bytes of a file of the set vice-testprogs; skips where it isn't fetched. */
function fetched(context: TestContext, path: string): Uint8Array {
  const file = join(VICE_DATA, path);
  if (!existsSync(file)) {
    if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: ${FETCH}`);
    context.skip(`${file} is missing: ${FETCH}`);
  }
  return new Uint8Array(readFileSync(file));
}

const shots = new Map<string, Rgba>();

/**
 * The screenshot of the program `path` on the Open ROMs and the old CIA with its call written as SYS 2080, made once.
 */
function shot(context: TestContext, path: string): Rgba {
  let image = shots.get(path);
  if (image === undefined) {
    const written = fetched(context, path).slice();
    written.set(CALL_WRITTEN, LINE_TEXT);
    const limit = VICII_PROGRAMS.find((p) => p.path === path)?.limit;
    if (limit === undefined) throw new Error(`${path} has no line in test/vice/vicii.txt`);
    image = runScreenshot(readOpenRoms(), written, 'old', limit).image;
    shots.set(path, image);
  }
  return image;
}

/** The number of pixels in which `image` differs from `reference`. */
function differences(image: Rgba, reference: Rgba): number {
  const folder = mkdtempSync(join(tmpdir(), 'vice-vicii-timing-'));
  try {
    return compareScreenshot(image, reference, folder, 'vicii_timing').differences;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
  "VICE's programs of VICII/vicii_timing on the Open ROMs",
  () => {
    describe.each(NAMES)('%s', (name) => {
      const path = FOLDER + name;

      it('starts its BASIC line with SYS(2080)', (context) => {
        expect([...fetched(context, path).subarray(LINE_TEXT, LINE_TEXT + CALL.length)]).toEqual(CALL);
      });

      it('shows its screen in 45 pixels other than its reference', { timeout: TIMEOUT }, (context) => {
        const reference = decodePng(fetched(context, viciiReference(path)));
        expect(differences(shot(context, path), reference)).toBe(DIFFERING_PIXELS);
      });

      it('shows its reference as ADR-1039 corrects it in every pixel', { timeout: TIMEOUT }, (context) => {
        const reference = decodePng(fetched(context, viciiReference(path)));
        const corrected = drawPatches(reference, VICII_CORRECTIONS.get(path)?.drawn ?? []);
        expect(differences(shot(context, path), corrected)).toBe(0);
      });
    });
  },
);
