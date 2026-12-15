// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// VICE's VICII/spritevssprite/spritevssprite.prg on the Open ROMs, so every push runs it: two sprites at one place,
// whose collisions the program reads twice in each of 20 raster lines, four cycles apart, the second read showing the
// hold of $D01E (docs/references/vice-testprogs.md, "VICII/spritevssprite"; docs/designs/vic-ii.md, section 18 and
// D13). Its BASIC line starts with SYS(2080), which the Open ROMs' BASIC stops with ?SYNTAX ERROR IN 2019
// (docs/references/open-roms.md, "Where a program sees the Open ROMs differ"), so the run writes it as SYS 2080. The
// program installs no interrupt handler and turns interrupts off before it reads the raster, so the Open ROMs' longer
// IRQ entry doesn't move its reads. test/vice/vice-vicii.test.ts runs its line of test/vice/vicii.txt, as it is, on
// Commodore's ROMs.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { runVice, type ViceRun } from './runner.ts';
import { VICII_PROGRAMS } from './vicii-programs.ts';

const PATH = 'VICII/spritevssprite/spritevssprite.prg';
const FILE = join(TEST_DATA, 'vice-testprogs', PATH);
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const TIMEOUT = 60_000;
const SYS = 0x9e; // BASIC's token of SYS (docs/references/lorenz-suite.md)
const LINE_TEXT = 6; // the PRG's first byte of BASIC text, after its load address, next line's link and line number
const CALL: readonly number[] = [SYS, ...new TextEncoder().encode('(2080)')]; // as the program's source writes it
const CALL_WRITTEN: readonly number[] = [SYS, ...new TextEncoder().encode(' 2080 ')]; // SYS 2080, as long as CALL

let prg: Uint8Array | undefined;
let result: ViceRun | undefined;

/** The program's bytes, read once; skips where the program isn't fetched. */
function program(context: TestContext): Uint8Array {
  if (prg === undefined) {
    if (!existsSync(FILE)) {
      if (REQUIRE_TEST_DATA) throw new Error(`${FILE} is missing: ${FETCH}`);
      context.skip(`${FILE} is missing: ${FETCH}`);
    }
    prg = new Uint8Array(readFileSync(FILE));
  }
  return prg;
}

/** The program's run on the Open ROMs and the old CIA with its call written as SYS 2080, made once. */
function run(context: TestContext): ViceRun {
  if (result === undefined) {
    const written = program(context).slice();
    written.set(CALL_WRITTEN, LINE_TEXT);
    const limit = VICII_PROGRAMS.find((p) => p.path === PATH)?.limit;
    if (limit === undefined) throw new Error(`${PATH} has no line in test/vice/vicii.txt`);
    result = runVice(readOpenRoms(), written, 'old', limit);
  }
  return result;
}

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(`VICE's ${PATH} on the Open ROMs`, () => {
  it('starts its BASIC line with SYS(2080)', (context) => {
    expect([...program(context).subarray(LINE_TEXT, LINE_TEXT + CALL.length)]).toEqual(CALL);
  });

  it('writes $00 to $D7FF with its call written as SYS 2080', { timeout: TIMEOUT }, (context) => {
    const { ended, exit, screen } = run(context);
    expect([ended, exit], screen.join('\n')).toEqual(['exit', 0x00]);
  });
});
