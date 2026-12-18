// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's symbolic map types each of its characters on Commodore's KERNAL: `mapKey` gives the C64 keys of the
// character, `keyWords` the input block that holds them, and screen RAM reads each character back. It settles the
// characters the map types with SHIFT (packages/web/src/lookups/keyboard.ts). Screen RAM holds screen codes
// (docs/references/c64-screen.md).

import { describe, expect, it } from 'vitest';
import { CTL_INPUT_FIRST, CTL_INPUT_WORDS } from '../../packages/core/src/protocol/layout.ts';
import { keyWords, mapKey } from '../../packages/web/src/input/keymap.ts';
import { SYMBOLIC_KEY_MAP } from '../../packages/web/src/lookups/keyboard.ts';
import { bootToReady, machineOn, pressWords, screenCode, screenRow } from '../machine-helpers.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';

/**
 * Room for each test, which boots Commodore's ROMs to READY and types up to 64 characters, while a full run loads the
 * machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const TIMEOUT = 240_000;

/**
 * The text `screenRow` reads back once each character of SYMBOLIC_KEY_MAP is typed, in the order of its keys, which
 * puts the digits first: `£` reads `\`, and each small letter reads as the capital the KERNAL's first character set
 * shows for it.
 */
const TYPED_TEXT = '0123456789!"#$%&\'()+-\\@*^_:;=[],./<>? ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The capital letters, which the symbolic map types as the small letters' keys with SHIFT. */
const CAPITALS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The screen code of A typed with SHIFT, the first of 26 in a row (docs/references/c64-screen.md). */
const SHIFTED_A = 0x41;

/** The input block that holds the keys the symbolic map gives the character `symbol`. */
function symbolWords(symbol: string): Int32Array {
  const held = mapKey('symbolic', '', symbol);
  if (held === undefined) throw new Error(`the symbolic map types no ${symbol}`);
  const words = new Int32Array(CTL_INPUT_WORDS);
  for (const [word, value] of keyWords([held], false)) words[word - CTL_INPUT_FIRST] = value;
  return words;
}

describe('the symbolic map on the KERNAL', () => {
  it(`types each character of the symbolic map on Commodore's KERNAL ${NEEDS_ROMS}`, {
    timeout: TIMEOUT,
  }, (context) => {
    const set = requireRoms(context);
    const m = machineOn({ basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes });
    const ready = bootToReady(m);
    for (const symbol of Object.keys(SYMBOLIC_KEY_MAP)) pressWords(m, symbolWords(symbol));
    expect((screenRow(m, ready + 1) + screenRow(m, ready + 2)).trimEnd()).toBe(TYPED_TEXT);
  });

  it(`types each capital letter with SHIFT on Commodore's KERNAL ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
    const set = requireRoms(context);
    const m = machineOn({ basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes });
    const ready = bootToReady(m);
    for (const letter of CAPITALS) pressWords(m, symbolWords(letter));
    const codes = Array.from(CAPITALS, (_, column) => screenCode(m, ready + 1, column));
    expect(codes).toEqual(Array.from(CAPITALS, (_, index) => SHIFTED_A + index));
  });
});
