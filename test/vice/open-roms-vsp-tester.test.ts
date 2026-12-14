// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// VICE's VICII/vsp-tester/vsp-tester.prg on the Open ROMs, so every push runs it: the program turns the ROMs off,
// triggers a DMA delay and reads, through the sprites' collisions with the graphics, the address of the idle byte the
// VIC-II reads in the cycle that triggers it (docs/references/vice-testprogs.md, "VICII/vsp-tester";
// docs/designs/vic-ii.md, Q17). test/vice/vice-vicii.test.ts runs its line of test/vice/vicii.txt on Commodore's ROMs.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { runVice, type ViceRun } from './runner.ts';
import { VICII_PROGRAMS } from './vicii-programs.ts';

const PATH = 'VICII/vsp-tester/vsp-tester.prg';
const FILE = join(TEST_DATA, 'vice-testprogs', PATH);
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const TIMEOUT = 60_000;
const ADDRESS_ROW = 0; // the program prints the address's four digits at $0424: row 0, columns 36 to 39
const ADDRESS_COLUMN = 36;
const DMA_DELAY_ADDRESS = '38FF'; // the 6569's; the program also passes an 8565's 3807, 3837 or 38D7

let result: ViceRun | undefined;

/** The program's run on the Open ROMs and the old CIA, made once; skips where the program isn't fetched. */
function run(context: TestContext): ViceRun {
  if (result === undefined) {
    if (!existsSync(FILE)) {
      if (REQUIRE_TEST_DATA) throw new Error(`${FILE} is missing: ${FETCH}`);
      context.skip(`${FILE} is missing: ${FETCH}`);
    }
    const limit = VICII_PROGRAMS.find((p) => p.path === PATH)?.limit ?? 0;
    result = runVice(readOpenRoms(), new Uint8Array(readFileSync(FILE)), 'old', limit);
  }
  return result;
}

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(`VICE's ${PATH} on the Open ROMs`, () => {
  it('writes $00 to $D7FF', { timeout: TIMEOUT }, (context) => {
    const { ended, exit, screen } = run(context);
    expect([ended, exit], screen.join('\n')).toEqual(['exit', 0x00]);
  });

  it('shows $38FF as the address of the idle byte it found', { timeout: TIMEOUT }, (context) => {
    const { screen } = run(context);
    expect(screen[ADDRESS_ROW]?.slice(ADDRESS_COLUMN)).toBe(DMA_DELAY_ADDRESS);
  });
});
