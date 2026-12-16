// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// VICE's programs of SHA, TAS, SHX and SHY while DMA holds the CPU, on the Open ROMs, so every push runs the held
// case of docs/designs/cpu.md, section 9.3: the 12 lines of test/vice/programs.txt among variants 2 to 5 of CPU/sha,
// CPU/shs and CPU/shxy whose programs run there. The other eight call $E536 in the KERNAL, where the Open ROMs jam
// the CPU, and test/vice/vice-cpu.test.ts runs all 20 on Commodore's ROMs (docs/references/vice-testprogs.md, "The
// CPU, CIA and interrupt programs").

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { VICE_PROGRAMS } from './programs.ts';
import { runVice } from './runner.ts';

/** The lines whose programs run on the Open ROMs, in the list's order: variants 2 and 3, and shxy4 and shyx4. */
const PATHS: readonly string[] = [
  'CPU/sha/shaabsy2.prg',
  'CPU/sha/shaabsy3.prg',
  'CPU/sha/shazpy2.prg',
  'CPU/sha/shazpy3.prg',
  'CPU/shs/shsabsy2.prg',
  'CPU/shs/shsabsy3.prg',
  'CPU/shxy/shxy2.prg',
  'CPU/shxy/shxy3.prg',
  'CPU/shxy/shxy4.prg',
  'CPU/shxy/shyx2.prg',
  'CPU/shxy/shyx3.prg',
  'CPU/shxy/shyx4.prg',
];
/**
 * Room for each test that runs one of the programs of PATHS on the Open ROMs until it writes $D7FF, while a full run
 * loads the machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const TIMEOUT = 120_000;
const VICE_DATA = join(TEST_DATA, 'vice-testprogs');
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
const SKIP = !OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA;

const programs = VICE_PROGRAMS.filter((p) => PATHS.includes(p.path));

describe.skipIf(SKIP)("VICE's programs of SHA, TAS, SHX and SHY under DMA on the Open ROMs", () => {
  it('finds the 12 lines in the list, each on the old CIA and expected to pass', () => {
    expect(programs.map((p) => [p.path, p.cia, p.expect])).toEqual(PATHS.map((path) => [path, 'old', 'pass']));
  });

  for (const program of programs) {
    it(`${program.path} on the ${program.cia} CIA writes $00 to $D7FF`, { timeout: TIMEOUT }, (context) => {
      const file = join(VICE_DATA, program.path);
      if (!existsSync(file)) {
        if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: ${FETCH}`);
        context.skip(`${file} is missing: ${FETCH}`);
      }
      const run = runVice(readOpenRoms(), new Uint8Array(readFileSync(file)), program.cia, program.limit);
      expect(run.exit, run.screen.join('\n')).toBe(0x00);
    });
  }
});
