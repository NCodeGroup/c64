// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The runner of VICE's programs, on the Open ROMs, with programs of the list's shape: a BASIC line with SYS at $0801 and
// the code after it (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs").

import { describe, expect, it } from 'vitest';
import { BASIC_SIZE, CHARGEN_SIZE, KERNAL_SIZE, NO_DEBUG_EXIT, type RomSet } from '../../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import {
  KEYBOARD_BUFFER,
  KEYBOARD_COUNT,
  RUN_COMMAND,
  runVice,
  startVice,
  VARTAB,
  VICE_LOAD_ADDRESS,
} from './runner.ts';

const TIMEOUT = 60_000;
const LIMIT = 4_000_000; // cycles from power-on, the boot included: the first test checks READY comes well before it
const JAM = 0x02; // a JAM opcode (docs/lookups/opcodes.ts)
// The load address $0801, then the suite's BASIC line 2016 SYS02062 and the end of the program (lorenz-suite.md).
const STUB = [0x01, 0x08, 0x0b, 0x08, 0xe0, 0x07, 0x9e, 0x30, 0x32, 0x30, 0x36, 0x32, 0x00, 0x00, 0x00];

/** A PRG whose code, at $080E, is `code`. */
function prg(...code: number[]): Uint8Array {
  return Uint8Array.from([...STUB, ...code]);
}

// LDA #$00; STA $D7FF; JMP $0813: passes, then loops on its own JMP.
const PASSES = prg(0xa9, 0x00, 0x8d, 0xff, 0xd7, 0x4c, 0x13, 0x08);
// LDA #$FF; STA $D7FF; LDA #$00; STA $D7FF; JMP $0818: fails, then writes $00.
const FAILS_FIRST = prg(0xa9, 0xff, 0x8d, 0xff, 0xd7, 0xa9, 0x00, 0x8d, 0xff, 0xd7, 0x4c, 0x18, 0x08);
// JMP $080E: never writes $D7FF.
const LOOPS = prg(0x4c, 0x0e, 0x08);
// Images of zeros: a refusal comes before the machine starts.
const BLANK_ROMS: RomSet = {
  basic: new Uint8Array(BASIC_SIZE),
  kernal: new Uint8Array(KERNAL_SIZE),
  chargen: new Uint8Array(CHARGEN_SIZE),
};

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)("the runner of VICE's programs", () => {
  it('puts the program at $0801, VARTAB one past it and RUN in the keyboard buffer', { timeout: TIMEOUT }, () => {
    const m = startVice(readOpenRoms(), PASSES, 'old');
    expect(m.cycle).toBeLessThan(LIMIT / 10);
    const ram = m.bus.ram;
    const end = VICE_LOAD_ADDRESS + PASSES.length - 2;
    expect(Array.from(ram.subarray(VICE_LOAD_ADDRESS, end))).toEqual(Array.from(PASSES.subarray(2)));
    expect([ram[VARTAB], ram[VARTAB + 1]]).toEqual([end & 0xff, end >> 8]);
    expect(Array.from(ram.subarray(KEYBOARD_BUFFER, KEYBOARD_BUFFER + 4))).toEqual([0x52, 0x55, 0x4e, 0x0d]);
    expect(ram[KEYBOARD_COUNT]).toBe(RUN_COMMAND.length);
    expect([m.cia1.model, m.cia2.model, m.cia1.timerBBug, m.cia2.timerBBug]).toEqual(['6526', '6526', true, true]);
  });

  it('makes both CIAs 8521s without the timer B bug for the new CIA', { timeout: TIMEOUT }, () => {
    const m = startVice(readOpenRoms(), PASSES, 'new');
    expect([m.cia1.model, m.cia2.model, m.cia1.timerBBug, m.cia2.timerBBug]).toEqual(['8521', '8521', false, false]);
  });

  it('stops at a write of $00 to $D7FF', { timeout: TIMEOUT }, () => {
    const run = runVice(readOpenRoms(), PASSES, 'old', LIMIT);
    expect(run.ended).toBe('exit');
    expect(run.exit).toBe(0x00);
    expect(run.cycles).toBeLessThan(LIMIT);
  });

  it('keeps the first byte written to $D7FF', { timeout: TIMEOUT }, () => {
    const run = runVice(readOpenRoms(), FAILS_FIRST, 'new', LIMIT);
    expect(run.ended).toBe('exit');
    expect(run.exit).toBe(0xff);
  });

  it('ends when the master counter reaches the limit', { timeout: TIMEOUT }, () => {
    const run = runVice(readOpenRoms(), LOOPS, 'old', LIMIT);
    expect(run.ended).toBe('limit');
    expect(run.exit).toBe(NO_DEBUG_EXIT);
    expect(run.cycles).toBe(LIMIT);
  });

  it('ends when the CPU jams', { timeout: TIMEOUT }, () => {
    const run = runVice(readOpenRoms(), prg(JAM), 'old', LIMIT);
    expect(run.ended).toBe('jam');
    expect(run.exit).toBe(NO_DEBUG_EXIT);
    expect(run.cycles).toBeLessThan(LIMIT);
  });
});

describe("the runner of VICE's programs refuses", () => {
  it('a PRG that loads anywhere but $0801', () => {
    const elsewhere = PASSES.slice();
    elsewhere[1] = 0x10;
    expect(() => runVice(BLANK_ROMS, elsewhere, 'old', LIMIT)).toThrow(/loads at \$1001, not at \$0801/);
  });

  it('a PRG of fewer than 3 bytes', () => {
    expect(() => runVice(BLANK_ROMS, Uint8Array.of(0x01, 0x08), 'old', LIMIT)).toThrow(/2 bytes holds no program/);
  });
});
