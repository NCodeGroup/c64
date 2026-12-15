// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Registers one test for each line of test/vice/programs.txt in a folder of VICE's programs, on Commodore's ROMs from
// C64_ROMS: a program the list expects to pass must write $00 to $D7FF, one it expects to fail another byte, one it
// expects to time out no byte, and one with a Bug must not write $00; a program that needs what the machine lacks is
// listed as skipped and never runs (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs"). It also
// registers one test for each line of test/vice/vicii.txt, VICE's VIC-II programs, on the old CIA: a line of type
// exitcode that the list expects to pass must write $00 to $D7FF, and one with a Bug another byte; a line of type
// screenshot that the list expects to pass must show its reference screenshot pixel for pixel when the program writes
// $D7FF or reaches its limit, one that a decision record corrects must show the reference with the record's correction
// drawn over it (ADR-1037, ADR-1038), and one with a Bug must not show its reference; where they differ, the actual,
// reference and difference images go into a temporary folder that the test's message names
// (docs/references/vice-testprogs.md, "The VIC-II programs"). The programs come from the set vice-testprogs of
// test/data.lock.json, which tools/fetch-test-data.mjs fetches. Where ROMS_SHARD names a part, as in CI's ROM tests, a
// folder's tests that run are split between the parts by the seconds test/rom-seconds.ts expects each to take, and each
// part skips the others' (test/roms.ts).

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import type { RomSet } from '../../packages/core/src/index.ts';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { viceRomKey } from '../rom-seconds.ts';
import { assignRomShards, NEEDS_ROMS, OTHER_SHARD, ROMS_SHARD, requireRoms } from '../roms.ts';
import { decodePng } from './png.ts';
import { VICE_PROGRAMS, type ViceNeed, type ViceProgram, viceNeeds } from './programs.ts';
import { runVice, type ViceCia, type ViceEnd, type ViceRun } from './runner.ts';
import { compareScreenshot, differingRuns, drawPatches, runScreenshot, type ScreenshotPatch } from './screenshot.ts';
import { VICII_CORRECTIONS, VICII_PROGRAMS, type ViciiProgram, viciiReference } from './vicii-programs.ts';

const VICE_DATA = join(TEST_DATA, 'vice-testprogs');
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';
/**
 * The CIA of VICE's VIC-II programs: testbench/c64-testlist.in names none for them, so the old one, as for the others.
 */
const VICII_CIA: ViceCia = 'old';
/**
 * A floor under the cycles a run makes in a millisecond: a test's timeout is its limit over this. The slowest pass ran
 * 712,147,247 cycles in 38 s, about 18,700 a millisecond, on the planning PC on 2026-12-08
 * (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs").
 */
const CYCLES_PER_MS = 2_000;
const MIN_TIMEOUT = 60_000;
/** The runs of differing pixels a screenshot line's message names: the screen's palette indexes, then the reference's. */
const SHOWN_RUNS = 16;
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

/** The file `path` of the set; skips where it isn't fetched, unless CI requires the test data. */
function fetched(context: TestContext, path: string): Uint8Array {
  const file = join(VICE_DATA, path);
  if (!existsSync(file)) {
    if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: ${FETCH}`);
    context.skip(`${file} is missing: ${FETCH}`);
  }
  return new Uint8Array(readFileSync(file));
}

/** Runs `program` on Commodore's ROMs; skips where its file isn't fetched, unless CI requires the test data. */
function run(context: TestContext, program: ViceProgram): ViceRun {
  const set = commodoreRoms(context);
  return runVice(set, fetched(context, program.path), program.cia, program.limit);
}

/** How the run of `path` on the `cia` CIA ended, and after how many cycles. */
function ending(path: string, cia: ViceCia, result: ViceRun): string {
  const end = result.ended === 'exit' ? `wrote $${result.exit.toString(16)} to $D7FF` : `ended by ${result.ended}`;
  return `${path} on the ${cia} CIA ${end} after ${result.cycles} cycles`;
}

/** How a run ended, with the screen, which shows a failed program's first failing check. */
function report(program: ViceProgram, result: ViceRun): string {
  return `${ending(program.path, program.cia, result)}:\n${result.screen.join('\n')}`;
}

/** Registers the tests of the programs in `folder`. */
export function describeVice(folder: 'CPU' | 'CIA' | 'interrupts'): void {
  describe(`VICE's ${folder} programs`, () => {
    const programs = VICE_PROGRAMS.filter((p) => p.path.startsWith(`${folder}/`));
    const parts = assignRomShards(
      programs.filter((p) => !viceNeeds(p.expect)).map((p) => viceRomKey(p.path, p.cia)),
      ROMS_SHARD.count,
    );
    let position = 0;
    for (const program of programs) {
      const expected = program.expect;
      const name = `${program.path} on the ${program.cia} CIA`;
      const timeout = Math.max(MIN_TIMEOUT, Math.ceil(program.limit / CYCLES_PER_MS));
      if (viceNeeds(expected)) {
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

/** The screenshot of a run of a VIC-II program against its reference, and the folder that holds the images. */
interface ViciiShot {
  readonly differences: number;
  readonly folder: string;
  readonly message: string;
}

/**
 * Runs the screenshot line `program` on Commodore's ROMs and compares its screen with its reference, with `drawn`
 * drawn over the reference where it is given, writing the images into a new temporary folder where they differ and
 * removing the folder where they agree.
 */
function viciiShot(context: TestContext, program: ViciiProgram, drawn: readonly ScreenshotPatch[] = []): ViciiShot {
  const set = commodoreRoms(context);
  const prg = fetched(context, program.path);
  const decoded = decodePng(fetched(context, viciiReference(program.path)));
  const reference = drawPatches(decoded, drawn);
  const shot = runScreenshot(set, prg, VICII_CIA, program.limit);
  const folder = mkdtempSync(join(tmpdir(), 'vice-vicii-'));
  const { differences } = compareScreenshot(shot.image, reference, folder, basename(program.path, '.prg'));
  if (differences === 0) rmSync(folder, { recursive: true, force: true });
  const end = ending(program.path, VICII_CIA, shot.run);
  const runs = differingRuns(shot.image, reference, SHOWN_RUNS);
  const message = [`${end}; ${differences} pixels differ, the images are in ${folder}`, ...runs].join('\n');
  return { differences, folder, message };
}

/** Runs the exitcode line `program` on Commodore's ROMs: its byte at $D7FF, and how its run ended, with the screen. */
function viciiExit(context: TestContext, program: ViciiProgram): { exit: number; ended: ViceEnd; message: string } {
  const set = commodoreRoms(context);
  const result = runVice(set, fetched(context, program.path), VICII_CIA, program.limit);
  const message = `${ending(program.path, VICII_CIA, result)}:\n${result.screen.join('\n')}`;
  return { exit: result.exit, ended: result.ended, message };
}

/** Registers the tests of the lines of test/vice/vicii.txt. */
export function describeVicii(): void {
  describe("VICE's VICII programs", () => {
    const parts = assignRomShards(
      VICII_PROGRAMS.map((p) => viceRomKey(p.path, VICII_CIA)),
      ROMS_SHARD.count,
    );
    for (const [index, program] of VICII_PROGRAMS.entries()) {
      const expected = program.expect;
      const name = `${program.path} on the ${VICII_CIA} CIA`;
      const timeout = Math.max(MIN_TIMEOUT, Math.ceil(program.limit / CYCLES_PER_MS));
      if (parts[index] !== ROMS_SHARD.index) {
        it.skip(`${name} ${OTHER_SHARD}`, () => {});
      } else if (expected === 'pass') {
        if (program.check === 'exitcode') {
          it(`${name} writes $00 to $D7FF ${NEEDS_ROMS}`, { timeout }, (context) => {
            const result = viciiExit(context, program);
            expect(result.exit, result.message).toBe(0x00);
          });
        } else {
          it(`${name} shows its reference screenshot ${NEEDS_ROMS}`, { timeout }, (context) => {
            const shot = viciiShot(context, program);
            expect(shot.differences, shot.message).toBe(0);
          });
        }
      } else if ('adr' in expected) {
        it(`${name} shows its reference screenshot as ADR-${expected.adr} corrects it ${NEEDS_ROMS}`, {
          timeout,
        }, (context) => {
          const shot = viciiShot(context, program, VICII_CORRECTIONS.get(program.path)?.drawn);
          expect(shot.differences, shot.message).toBe(0);
        });
      } else if (program.check === 'exitcode') {
        it(`${name} fails as #${expected.bug} records ${NEEDS_ROMS}`, { timeout }, (context) => {
          const result = viciiExit(context, program);
          expect(result.ended, result.message).toBe('exit');
          expect(result.exit, `${result.message}\nthe program passes: mark it pass in test/vice/vicii.txt`).not.toBe(
            0x00,
          );
        });
      } else {
        it(`${name} differs from its reference screenshot, as #${expected.bug} records ${NEEDS_ROMS}`, {
          timeout,
        }, (context) => {
          const shot = viciiShot(context, program);
          expect(
            shot.differences,
            `${shot.message}\nthe program shows its reference: mark it pass in test/vice/vicii.txt`,
          ).toBeGreaterThan(0);
          rmSync(shot.folder, { recursive: true, force: true });
        });
      }
    }
  });
}
