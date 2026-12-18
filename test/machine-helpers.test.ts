// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The helpers that drive the whole machine from a test: a screen code read from screen RAM, and the keys of an input
// block typed on the Open ROMs. Screen RAM is at $0400 (docs/references/c64-screen.md).

import { describe, expect, it } from 'vitest';
import { C64Machine, INP_WORD_COUNT, INPUT_KEYS_LO } from '../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from './cpu/harte-runner.ts';
import { bootToReady, machineOn, pressWords, screenCode, screenRow } from './machine-helpers.ts';
import { OPEN_ROMS_FETCHED } from './roms.ts';

/** Screen RAM's byte of row 1, column 1 (40 columns a row). */
const ROW_1_COLUMN_1 = 0x0400 + 41;
/** The screen code of `A`, and of `A` in reverse video, with bit 7 set. */
const SCREEN_A = 0x01;
const REVERSE_A = 0x80 | SCREEN_A;
/** The input block's I_KEYS_LO bit of A, at PA1 and PB2: bit 1 * 8 + 2 (docs/references/c64-keyboard-matrix.md). */
const KEY_A = 1 << 10;
/** Room for the Open ROMs' boot to their start screen and a key typed after it. */
const TIMEOUT = 30_000;

describe('the machine helpers', () => {
  it('reads a screen code without bit 7', () => {
    const m = new C64Machine();
    m.bus.ram[ROW_1_COLUMN_1] = REVERSE_A;
    expect(screenCode(m, 1, 1)).toBe(SCREEN_A);
  });

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'types the key an input block holds on the Open ROMs',
    { timeout: TIMEOUT },
    () => {
      const m = machineOn(readOpenRoms());
      const ready = bootToReady(m);
      const words = new Int32Array(INP_WORD_COUNT);
      words[INPUT_KEYS_LO] = KEY_A;
      pressWords(m, words);
      expect(screenRow(m, ready + 1).trimEnd()).toBe('A');
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'lets go of every key once it has typed them',
    { timeout: TIMEOUT },
    () => {
      const m = machineOn(readOpenRoms());
      bootToReady(m);
      const words = new Int32Array(INP_WORD_COUNT);
      words[INPUT_KEYS_LO] = KEY_A;
      pressWords(m, words);
      expect(Array.from(m.input.words)).toEqual(Array.from(new Int32Array(INP_WORD_COUNT)));
    },
  );
});
