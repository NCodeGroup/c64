// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The runner of Lorenz's suite, on the Open ROMs, with programs made in the suite's shape: the BASIC line
// `2016 SYS02062` at $0801 and the code at $080E (docs/references/lorenz-suite.md, "The programs in src/").

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BASIC_SIZE, CHARGEN_SIZE, KERNAL_SIZE, NO_DEBUG_EXIT, type RomSet } from '../../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { LORENZ_CYCLE_LIMIT, LORENZ_LOAD_ADDRESS, runLorenz } from './runner.ts';

const TIMEOUT = 60_000;
/**
 * Room for each test that runs Lorenz's programs on the Open ROMs, start.prg and ldab.prg, while a full run loads the
 * machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const PROGRAMS_TIMEOUT = 240_000;
const LORENZ_DATA = join(TEST_DATA, 'lorenz');
const LORENZ_FETCHED = existsSync(join(LORENZ_DATA, 'ldab.prg'));
const JAM = 0x02; // a JAM opcode (docs/lookups/opcodes.ts)
// The load address $0801, then the suite's BASIC line 2016 SYS02062 and the end of the program (lorenz-suite.md).
const STUB = [0x01, 0x08, 0x0b, 0x08, 0xe0, 0x07, 0x9e, 0x30, 0x32, 0x30, 0x36, 0x32, 0x00, 0x00, 0x00];

/** A PRG of the suite's shape whose code, at $080E, is `code`. */
function prg(...code: number[]): Uint8Array {
  return Uint8Array.from([...STUB, ...code]);
}

// LDA #$00; STA $D7FF; JMP $0813: passes, then loops on its own JMP.
const PASSES = prg(0xa9, 0x00, 0x8d, 0xff, 0xd7, 0x4c, 0x13, 0x08);
// LDA #$FF; STA $D7FF; LDA #$00; STA $D7FF; JMP $0818: fails, then writes $00 as start.s does after a failed block.
const FAILS_FIRST = prg(0xa9, 0xff, 0x8d, 0xff, 0xd7, 0xa9, 0x00, 0x8d, 0xff, 0xd7, 0x4c, 0x18, 0x08);
// JMP $080E: never writes $D7FF.
const LOOPS = prg(0x4c, 0x0e, 0x08);
// Images of zeros: a refusal comes before the machine starts.
const BLANK_ROMS: RomSet = {
  basic: new Uint8Array(BASIC_SIZE),
  kernal: new Uint8Array(KERNAL_SIZE),
  chargen: new Uint8Array(CHARGEN_SIZE),
};

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)("the runner of Lorenz's suite", () => {
  it('stops at a write of $00 to $D7FF', { timeout: TIMEOUT }, () => {
    const run = runLorenz(readOpenRoms(), PASSES);
    expect(run.ended).toBe('exit');
    expect(run.exit).toBe(0x00);
    expect(run.screen.some((row) => row.startsWith('RUN '))).toBe(true);
  });

  it('keeps the first byte written to $D7FF', { timeout: TIMEOUT }, () => {
    const run = runLorenz(readOpenRoms(), FAILS_FIRST);
    expect(run.ended).toBe('exit');
    expect(run.exit).toBe(0xff);
  });

  it('ends at the cycle limit when the program never writes $D7FF', { timeout: TIMEOUT }, () => {
    const run = runLorenz(readOpenRoms(), LOOPS, 1_000_000);
    expect(run.ended).toBe('limit');
    expect(run.exit).toBe(NO_DEBUG_EXIT);
    expect(run.cycles).toBe(1_000_000);
  });

  it('ends when the CPU jams', { timeout: TIMEOUT }, () => {
    const run = runLorenz(readOpenRoms(), prg(JAM));
    expect(run.ended).toBe('jam');
    expect(run.exit).toBe(NO_DEBUG_EXIT);
    expect(run.cycles).toBeLessThan(LORENZ_CYCLE_LIMIT);
  });
});

describe("the runner of Lorenz's suite refuses", () => {
  it('a PRG that loads anywhere but $0801', () => {
    const elsewhere = PASSES.slice();
    elsewhere[1] = 0x10;
    expect(LORENZ_LOAD_ADDRESS).toBe(0x0801);
    expect(() => runLorenz(BLANK_ROMS, elsewhere)).toThrow(/loads at \$1001, not at \$0801/);
  });

  it('a PRG of fewer than 3 bytes', () => {
    expect(() => runLorenz(BLANK_ROMS, Uint8Array.of(0x01, 0x08))).toThrow(/2 bytes holds no program/);
  });
});

describe.skipIf(!(OPEN_ROMS_FETCHED && LORENZ_FETCHED) && !REQUIRE_TEST_DATA)(
  "Lorenz's programs on the Open ROMs",
  () => {
    it('runs start and ldab to $00', { timeout: PROGRAMS_TIMEOUT }, () => {
      for (const name of ['start', 'ldab']) {
        const file = join(LORENZ_DATA, `${name}.prg`);
        expect(existsSync(file), 'run node tools/fetch-test-data.mjs lorenz').toBe(true);
        const run = runLorenz(readOpenRoms(), new Uint8Array(readFileSync(file)));
        expect(run.exit, `${name}:\n${run.screen.join('\n')}`).toBe(0x00);
      }
    });

    it('reads the line ldab prints when it passes', { timeout: PROGRAMS_TIMEOUT }, () => {
      const run = runLorenz(readOpenRoms(), new Uint8Array(readFileSync(join(LORENZ_DATA, 'ldab.prg'))));
      expect(run.screen).toContain('LDAB - OK'.padEnd(40));
    });
  },
);
