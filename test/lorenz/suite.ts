// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Registers one test for each program of Lorenz's suite on the disks given, as test/lorenz/programs.ts lists it: a
// program the list expects to pass runs on Commodore's ROMs from C64_ROMS and must write $00 to $D7FF; a program with
// a Bug must not; a program that needs the drive is listed as skipped and never runs (docs/references/lorenz-suite.md).
// The programs come from the set lorenz of test/data.lock.json, which tools/fetch-test-data.mjs fetches. Where
// ROMS_SHARD names a part, as in CI's ROM tests, a disk's tests that run are split between the parts by the seconds
// test/rom-seconds.ts expects each to take, and each part skips the others' (test/roms.ts).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import type { RomSet } from '../../packages/core/src/index.ts';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { lorenzRomKey } from '../rom-seconds.ts';
import { assignRomShards, NEEDS_ROMS, OTHER_SHARD, ROMS_SHARD, requireRoms } from '../roms.ts';
import { LORENZ_PROGRAMS, type LorenzProgram } from './programs.ts';
import { type LorenzRun, runLorenz } from './runner.ts';

const TIMEOUT = 120_000;
const LORENZ_DATA = join(TEST_DATA, 'lorenz');

let roms: RomSet | undefined;

/** Commodore's ROMs, read once per file; skips the test, or fails it under ROMS_REQUIRED, where C64_ROMS is unset. */
function commodoreRoms(context: TestContext): RomSet {
  if (roms === undefined) {
    const set = requireRoms(context);
    roms = { basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes };
  }
  return roms;
}

/** Runs `program` on Commodore's ROMs; skips where its file isn't fetched, unless CI requires the test data. */
function run(context: TestContext, program: LorenzProgram): LorenzRun {
  const set = commodoreRoms(context);
  const file = join(LORENZ_DATA, `${program.name}.prg`);
  if (!existsSync(file)) {
    if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: run node tools/fetch-test-data.mjs lorenz`);
    context.skip(`${file} is missing: run node tools/fetch-test-data.mjs lorenz`);
  }
  return runLorenz(set, new Uint8Array(readFileSync(file)));
}

/** How a run ended, with the screen, which shows a failed program's first failing check. */
function report(program: LorenzProgram, result: LorenzRun): string {
  const end = result.ended === 'exit' ? `wrote $${result.exit.toString(16)} to $D7FF` : `ended by ${result.ended}`;
  return `${program.name} ${end} after ${result.cycles} cycles:\n${result.screen.join('\n')}`;
}

/** Registers the tests of the programs on `disks`, one `describe` per disk. */
export function describeLorenz(disks: readonly number[]): void {
  for (const disk of disks) {
    describe(`Lorenz's suite, disk ${disk}`, () => {
      const programs = LORENZ_PROGRAMS.filter((p) => p.disk === disk);
      const parts = assignRomShards(
        programs.filter((p) => p.status !== 'drive').map((p) => lorenzRomKey(p.name)),
        ROMS_SHARD.count,
      );
      let position = 0;
      for (const program of programs) {
        const status = program.status;
        if (status === 'drive') {
          it.skip(`${program.name} needs the drive (#9)`, () => {});
        } else if (parts[position++] !== ROMS_SHARD.index) {
          it.skip(`${program.name} ${OTHER_SHARD}`, () => {});
        } else if (status === 'pass') {
          it(`${program.name} writes $00 to $D7FF ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
            const result = run(context, program);
            expect(result.exit, report(program, result)).toBe(0x00);
          });
        } else {
          it(`${program.name} fails as #${status.bug} records ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
            const result = run(context, program);
            expect(result.exit, `${report(program, result)}\nthe program passes: drop it from LORENZ_BUGS`).not.toBe(
              0x00,
            );
          });
        }
      }
    });
  }
}
