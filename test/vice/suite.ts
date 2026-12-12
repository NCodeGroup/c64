// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Registers one test for each line of test/vice/programs.txt in a folder of VICE's programs, on Commodore's ROMs from
// C64_ROMS: a program the list expects to pass must write $00 to $D7FF, one it expects to fail another byte, one it
// expects to time out no byte, and one with a Bug must not write $00; a program that needs what the machine lacks is
// listed as skipped and never runs (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs"). The
// programs come from the set vice-testprogs of test/data.lock.json, which tools/fetch-test-data.mjs fetches. Where
// ROMS_SHARD names a part, as in CI's ROM tests, a folder's tests that run are split between the parts by the seconds
// test/rom-seconds.ts expects each to take, and each part skips the others' (test/roms.ts).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import type { RomSet } from '../../packages/core/src/index.ts';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { viceRomKey } from '../rom-seconds.ts';
import { assignRomShards, NEEDS_ROMS, OTHER_SHARD, ROMS_SHARD, requireRoms } from '../roms.ts';
import { VICE_PROGRAMS, type ViceNeed, type ViceProgram } from './programs.ts';
import { runVice, type ViceRun } from './runner.ts';

const VICE_DATA = join(TEST_DATA, 'vice-testprogs');
/**
 * A floor under the cycles a run makes in a millisecond: a test's timeout is its limit over this. The slowest pass ran
 * 712,147,247 cycles in 38 s, about 18,700 a millisecond, on the planning PC on 2026-12-08
 * (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs").
 */
const CYCLES_PER_MS = 2_000;
const MIN_TIMEOUT = 60_000;
const NEEDED: Readonly<Record<ViceNeed, string>> = {
  ntsc: 'an NTSC VIC-II',
  drive: 'the drive (#9)',
  sprites: "the VIC-II's sprites (#6)",
};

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
function run(context: TestContext, program: ViceProgram): ViceRun {
  const set = commodoreRoms(context);
  const file = join(VICE_DATA, program.path);
  if (!existsSync(file)) {
    if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: run node tools/fetch-test-data.mjs vice-testprogs`);
    context.skip(`${file} is missing: run node tools/fetch-test-data.mjs vice-testprogs`);
  }
  return runVice(set, new Uint8Array(readFileSync(file)), program.cia, program.limit);
}

/** How a run ended, with the screen, which shows a failed program's first failing check. */
function report(program: ViceProgram, result: ViceRun): string {
  const end = result.ended === 'exit' ? `wrote $${result.exit.toString(16)} to $D7FF` : `ended by ${result.ended}`;
  return `${program.path} on the ${program.cia} CIA ${end} after ${result.cycles} cycles:\n${result.screen.join('\n')}`;
}

/** Registers the tests of the programs in `folder`. */
export function describeVice(folder: 'CPU' | 'CIA' | 'interrupts'): void {
  describe(`VICE's ${folder} programs`, () => {
    const programs = VICE_PROGRAMS.filter((p) => p.path.startsWith(`${folder}/`));
    const parts = assignRomShards(
      programs
        .filter((p) => !(typeof p.expect === 'object' && 'needs' in p.expect))
        .map((p) => viceRomKey(p.path, p.cia)),
      ROMS_SHARD.count,
    );
    let position = 0;
    for (const program of programs) {
      const expected = program.expect;
      const name = `${program.path} on the ${program.cia} CIA`;
      const timeout = Math.max(MIN_TIMEOUT, Math.ceil(program.limit / CYCLES_PER_MS));
      if (typeof expected === 'object' && 'needs' in expected) {
        it.skip(`${name} needs ${NEEDED[expected.needs]}`, () => {});
      } else if (parts[position++] !== ROMS_SHARD.index) {
        it.skip(`${name} ${OTHER_SHARD}`, () => {});
      } else if (typeof expected === 'object') {
        it(`${name} fails as #${expected.bug} records ${NEEDS_ROMS}`, { timeout }, (context) => {
          const result = run(context, program);
          expect(
            result.exit,
            `${report(program, result)}\nthe program passes: mark it pass in test/vice/programs.txt`,
          ).not.toBe(0x00);
        });
      } else if (expected === 'pass') {
        it(`${name} writes $00 to $D7FF ${NEEDS_ROMS}`, { timeout }, (context) => {
          const result = run(context, program);
          expect(result.exit, report(program, result)).toBe(0x00);
        });
      } else if (expected === 'fail') {
        it(`${name} writes a failure to $D7FF, as VICE expects ${NEEDS_ROMS}`, { timeout }, (context) => {
          const result = run(context, program);
          expect(result.ended, report(program, result)).toBe('exit');
          expect(result.exit, report(program, result)).not.toBe(0x00);
        });
      } else {
        it(`${name} never writes $D7FF, as VICE expects ${NEEDS_ROMS}`, { timeout }, (context) => {
          const result = run(context, program);
          expect(result.ended, report(program, result)).not.toBe('exit');
        });
      }
    }
  });
}
