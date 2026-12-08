// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The whole machine boots headless: Commodore's ROMs to READY, the Open ROMs to their start screen, and a line typed
// through the keyboard matrix reads back from screen RAM. Screen RAM is at $0400 and holds screen codes
// (docs/references/c64-screen.md).

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KEY_MATRIX, type MatrixKey } from '../../docs/lookups/keyboard.ts';
import {
  C64Machine,
  INP_WORD_COUNT,
  INPUT_KEYS_HI,
  INPUT_KEYS_LO,
  type RomSet,
} from '../../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { ASSETS_FOLDER, readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';

const CYCLES_PER_FRAME = 312 * 63; // the 6569's lines times its cycles per line (docs/lookups/vic-cycles.ts)
const SCREEN = 0x0400; // screen RAM at power-on (c64-screen.md)
const COLUMNS = 40;
const ROWS = 25;
const BOOT_FRAMES = 300; // Commodore's ROMs show READY. after about 110 frames, the Open ROMs after about 10
const HOLD_FRAMES = 4; // a key is held, then released, for this many frames: several KERNAL scans each
const TIMEOUT = 60_000;

/**
 * The 50 matrix keys that print a character with no SHIFT, in the order typed, and the text `screenRow` reads back
 * once they are typed. Every port A line but 0 and every port B line is among them (docs/lookups/keyboard.ts).
 */
const TYPED_KEYS = (
  'Q SPACE DIGIT_2 LEFT_ARROW DIGIT_1 SLASH UP_ARROW EQUALS SEMICOLON ASTERISK POUND COMMA AT COLON PERIOD MINUS L P ' +
  'PLUS N O K M DIGIT_0 J I DIGIT_9 V U H B DIGIT_8 G Y DIGIT_7 X T F C DIGIT_6 D R DIGIT_5 E S Z DIGIT_4 A W DIGIT_3'
).split(' ') as MatrixKey[];
const TYPED_TEXT = 'Q 2_1/^=;*\\,@:.-LP+NOKM0JI9VUHB8GY7XTFC6DR5ESZ4AW3';

function runFrames(m: C64Machine, frames: number): void {
  const end = m.cycle + frames * CYCLES_PER_FRAME;
  while (m.cycle < end) m.run(end - m.cycle);
}

/**
 * A row of screen RAM as text. Bit 7, reverse video and the blinking cursor, is dropped; screen codes `$00` to `$1F`
 * read as ASCII `@` to `_` and `$20` to `$3F` as themselves, so `£` reads `\`, `↑` `^` and `←` `_`; any other code
 * reads `?` (c64-screen.md).
 */
function screenRow(m: C64Machine, row: number): string {
  let text = '';
  for (let column = 0; column < COLUMNS; column++) {
    const code = m.bus.ram[SCREEN + row * COLUMNS + column]! & 0x7f;
    text += code < 0x20 ? String.fromCharCode(code + 0x40) : code < 0x40 ? String.fromCharCode(code) : '?';
  }
  return text;
}

function screen(m: C64Machine): string[] {
  return Array.from({ length: ROWS }, (_, row) => screenRow(m, row));
}

/** Runs frame by frame until a row starts with `READY.`; returns that row's index. */
function bootToReady(m: C64Machine, after = -1): number {
  for (let frame = 0; frame < BOOT_FRAMES; frame++) {
    const row = screen(m).findIndex((text, index) => index > after && text.startsWith('READY.'));
    if (row >= 0) return row;
    runFrames(m, 1);
  }
  throw new Error(`no READY. after ${BOOT_FRAMES} frames:\n${screen(m).join('\n')}`);
}

function press(m: C64Machine, key: MatrixKey): void {
  const [pa, pb] = KEY_MATRIX[key];
  const words = new Int32Array(INP_WORD_COUNT);
  if (pa < 4) words[INPUT_KEYS_LO] = 1 << (pa * 8 + pb);
  else words[INPUT_KEYS_HI] = 1 << ((pa - 4) * 8 + pb);
  m.setInput(words);
  runFrames(m, HOLD_FRAMES);
  m.setInput(new Int32Array(INP_WORD_COUNT));
  runFrames(m, HOLD_FRAMES);
}

function machineOn(roms: RomSet): C64Machine {
  const m = new C64Machine();
  m.setRoms(roms);
  m.powerOn();
  return m;
}

const OPEN_ROMS_FETCHED = existsSync(join(ASSETS_FOLDER, 'roms', 'open-roms', 'kernal_generic.rom'));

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
