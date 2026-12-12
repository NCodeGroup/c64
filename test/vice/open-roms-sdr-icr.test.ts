// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// VICE's programs of the serial port's flag, CIA/shiftregister/cia-sdr-icr/, on the Open ROMs, so every push runs
// them: the 48 lines of test/vice/programs.txt there whose limit is at most SHORT_LIMIT. The 40 lines of the _7f
// programs run more than 100 million cycles each, and test/vice/vice-cia.test.ts runs them on Commodore's ROMs
// (docs/references/cia-6526.md, "Serial port (SDR)"). docs/references/vice-testprogs.md, section "The CPU, CIA and
// interrupt programs", gives both sets' run times with the date they were measured.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { VICE_PROGRAMS } from './programs.ts';
import { runVice } from './runner.ts';

const FOLDER = 'CIA/shiftregister/cia-sdr-icr/';
const SHORT_LIMIT = 16_000_000;
const SHORT_PASSES = 36;
const SHORT_FAILS = 12; // the 4485 programs that VICE expects to fail
const TIMEOUT = 60_000;
const VICE_DATA = join(TEST_DATA, 'vice-testprogs');

const programs = VICE_PROGRAMS.filter((p) => p.path.startsWith(FOLDER) && p.limit <= SHORT_LIMIT);

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)("VICE's serial port flag programs on the Open ROMs", () => {
  it('runs the 48 short lines, 36 that pass and 12 that fail as VICE expects', () => {
    expect(programs.map((p) => p.expect).sort()).toEqual([
      ...Array<string>(SHORT_FAILS).fill('fail'),
      ...Array<string>(SHORT_PASSES).fill('pass'),
    ]);
  });

  for (const program of programs) {
    it(`${program.path} on the ${program.cia} CIA ends as the list expects`, { timeout: TIMEOUT }, (context) => {
      const file = join(VICE_DATA, program.path);
      if (!existsSync(file)) {
        if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: run node tools/fetch-test-data.mjs vice-testprogs`);
        context.skip(`${file} is missing: run node tools/fetch-test-data.mjs vice-testprogs`);
      }
      const run = runVice(readOpenRoms(), new Uint8Array(readFileSync(file)), program.cia, program.limit);
      const screen = run.screen.join('\n');
      expect(run.ended, screen).toBe('exit');
      if (program.expect === 'pass') expect(run.exit, screen).toBe(0x00);
      else expect([program.expect, run.exit === 0x00], screen).toEqual(['fail', false]);
    });
  }
});
