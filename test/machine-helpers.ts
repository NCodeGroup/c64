// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Drives the whole machine from a test: frames, screen RAM read as text, keys typed through the keyboard matrix, and
// the boot to READY. Screen RAM is at $0400 and holds screen codes (docs/references/c64-screen.md).

import { KEY_MATRIX, type MatrixKey } from '../packages/web/src/lookups/keyboard.ts';
import {
  C64Machine,
  INP_WORD_COUNT,
  INPUT_KEYS_HI,
  INPUT_KEYS_LO,
  type RomSet,
  STOP_DEBUG_CART,
  STOP_JAM,
  VIC_GEOMETRY,
} from '../packages/core/src/index.ts';

// The 6569's lines times its cycles per line (packages/core/src/lookups/vic-cycles.ts).
export const CYCLES_PER_FRAME = VIC_GEOMETRY['6569'].lines * VIC_GEOMETRY['6569'].cyclesPerLine;
const SCREEN = 0x0400; // screen RAM at power-on (c64-screen.md)
const COLUMNS = 40;
const ROWS = 25;
const SCREEN_CODE = 0x7f; // a screen code without bit 7, reverse video and the blinking cursor
const BOOT_FRAMES = 300; // Commodore's ROMs show READY. after about 110 frames, the Open ROMs after about 10
const HOLD_FRAMES = 4; // a key is held, then released, for this many frames: several KERNAL scans each

/** The stop bits that end `runFrames` and `press` early: the debug cartridge was written, or the CPU jammed. */
export const EARLY_STOPS = STOP_DEBUG_CART | STOP_JAM;

/** Runs `frames` frames, or until a run stops with a bit of EARLY_STOPS; returns those bits, or 0. */
export function runFrames(m: C64Machine, frames: number): number {
  const end = m.cycle + frames * CYCLES_PER_FRAME;
  while (m.cycle < end) {
    const stop = m.run(end - m.cycle) & EARLY_STOPS;
    if (stop !== 0) return stop;
  }
  return 0;
}

/** The screen code at `row` and `column` of screen RAM, without bit 7: reverse video and the blinking cursor. */
export function screenCode(m: C64Machine, row: number, column: number): number {
  return m.bus.ram[SCREEN + row * COLUMNS + column]! & SCREEN_CODE;
}

/**
 * A row of screen RAM as text. Bit 7, reverse video and the blinking cursor, is dropped; screen codes `$00` to `$1F`
 * read as ASCII `@` to `_` and `$20` to `$3F` as themselves, so `£` reads `\`, `↑` `^` and `←` `_`; any other code
 * reads `?` (c64-screen.md).
 */
export function screenRow(m: C64Machine, row: number): string {
  let text = '';
  for (let column = 0; column < COLUMNS; column++) {
    const code = screenCode(m, row, column);
    text += code < 0x20 ? String.fromCharCode(code + 0x40) : code < 0x40 ? String.fromCharCode(code) : '?';
  }
  return text;
}

/** Every row of screen RAM as text. */
export function screen(m: C64Machine): string[] {
  return Array.from({ length: ROWS }, (_, row) => screenRow(m, row));
}

/** Runs frame by frame until a row after `after` starts with `READY.`; returns that row's index. */
export function bootToReady(m: C64Machine, after = -1): number {
  for (let frame = 0; frame < BOOT_FRAMES; frame++) {
    const row = screen(m).findIndex((text, index) => index > after && text.startsWith('READY.'));
    if (row >= 0) return row;
    runFrames(m, 1);
  }
  throw new Error(`no READY. after ${BOOT_FRAMES} frames:\n${screen(m).join('\n')}`);
}

/**
 * Holds `key` for HOLD_FRAMES frames, then releases it for as many. Returns the EARLY_STOPS bits that ended a run
 * early, or 0; the key is released either way, and after an early stop no further frame runs.
 */
export function press(m: C64Machine, key: MatrixKey): number {
  const [pa, pb] = KEY_MATRIX[key];
  const words = new Int32Array(INP_WORD_COUNT);
  if (pa < 4) words[INPUT_KEYS_LO] = 1 << (pa * 8 + pb);
  else words[INPUT_KEYS_HI] = 1 << ((pa - 4) * 8 + pb);
  return pressWords(m, words);
}

/**
 * Holds the keys of the input block `words` for HOLD_FRAMES frames, then lets go of every key for as many. Returns the
 * EARLY_STOPS bits that ended a run early, or 0; the keys are let go either way, and after an early stop no further
 * frame runs.
 */
export function pressWords(m: C64Machine, words: Int32Array): number {
  m.setInput(words);
  const held = runFrames(m, HOLD_FRAMES);
  m.setInput(new Int32Array(INP_WORD_COUNT));
  return held !== 0 ? held : runFrames(m, HOLD_FRAMES);
}

/** A machine with `roms`, powered on. */
export function machineOn(roms: RomSet): C64Machine {
  const m = new C64Machine();
  m.setRoms(roms);
  m.powerOn();
  return m;
}
