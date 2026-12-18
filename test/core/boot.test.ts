// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The whole machine boots headless: Commodore's ROMs to READY, the Open ROMs to their start screen, and a line typed
// through the keyboard matrix reads back from screen RAM. Screen RAM is at $0400 and holds screen codes
// (docs/references/c64-screen.md).

import { describe, expect, it } from 'vitest';
import type { MatrixKey } from '../../packages/web/src/lookups/keyboard.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { bootToReady, machineOn, press, screen, screenRow } from '../machine-helpers.ts';
import { NEEDS_ROMS, OPEN_ROMS_FETCHED, requireRoms } from '../roms.ts';

/**
 * Room for each test that boots a set of ROMs to READY or to its start screen, the slowest of them typing each of
 * TYPED_KEYS and then RETURN on Commodore's KERNAL, while a full run loads the machine. A conservative bound, not a
 * measurement: see the test-timeout convention in AGENTS.md.
 */
const TIMEOUT = 150_000;

/**
 * The 50 matrix keys that print a character with no SHIFT, in the order typed, and the text `screenRow` reads back
 * once they are typed. Every port A line but 0 and every port B line is among them
 * (packages/web/src/lookups/keyboard.ts).
 */
const TYPED_KEYS = (
  'Q SPACE DIGIT_2 LEFT_ARROW DIGIT_1 SLASH UP_ARROW EQUALS SEMICOLON ASTERISK POUND COMMA AT COLON PERIOD MINUS L P ' +
  'PLUS N O K M DIGIT_0 J I DIGIT_9 V U H B DIGIT_8 G Y DIGIT_7 X T F C DIGIT_6 D R DIGIT_5 E S Z DIGIT_4 A W DIGIT_3'
).split(' ') as MatrixKey[];
const TYPED_TEXT = 'Q 2_1/^=;*\\,@:.-LP+NOKM0JI9VUHB8GY7XTFC6DR5ESZ4AW3';

describe('the machine boots headless', () => {
  it(`boots Commodore's ROMs to READY. ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
    const set = requireRoms(context);
    const m = machineOn({ basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes });
    expect(bootToReady(m)).toBe(5);
  });

  it(`types every printing key of the matrix on Commodore's KERNAL ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
    const set = requireRoms(context);
    const m = machineOn({ basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes });
    const ready = bootToReady(m);
    expect(ready).toBe(5);
    for (const key of TYPED_KEYS) press(m, key);
    const typed = (screenRow(m, ready + 1) + screenRow(m, ready + 2)).trimEnd();
    expect(TYPED_KEYS.length).toBe(50);
    expect(typed).toBe(TYPED_TEXT);
    press(m, 'RETURN');
    expect(bootToReady(m, ready + 2)).toBeGreaterThan(ready + 2);
  });

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'boots the Open ROMs to their start screen',
    { timeout: TIMEOUT },
    () => {
      const m = machineOn(readOpenRoms());
      expect(bootToReady(m)).toBe(10);
      const text = screen(m).join('\n');
      expect(text).toContain('RELEASE DEV.210823.FC.1');
      expect(text).toContain('51199 BASIC BYTES FREE');
    },
  );
});
