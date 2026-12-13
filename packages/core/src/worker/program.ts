// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The program loader's pure functions: reading a PRG, the keys that start it and the READY. check on the screen.

/** Start of the BASIC program text (docs/references/c64-memory-map.md). */
export const BASIC_START = 0x0801;
/** Zero-page pointer to the start of the BASIC variables, the end of the program (docs/references/c64-memory-map.md). */
export const VARTAB = 0x2d;
/** The KERNAL's keyboard buffer, ten bytes (docs/references/c64-memory-map.md). */
export const KEYBOARD_BUFFER = 0x0277;
/** The number of characters in the keyboard buffer (docs/references/c64-memory-map.md). */
export const KEYBOARD_COUNT = 0xc6;
/** Default screen RAM (docs/references/c64-screen.md). */
export const SCREEN_RAM = 0x0400;
/** Screen columns (docs/references/c64-screen.md). */
export const SCREEN_COLUMNS = 40;
/** Screen rows (docs/references/c64-screen.md). */
export const SCREEN_ROWS = 25;
/** The screen codes of `READY.` (docs/references/c64-screen.md). */
export const READY_CODES = [0x12, 0x05, 0x01, 0x04, 0x19, 0x2e];

const ADDRESS_SPACE = 0x10000;
const PRG_HEADER_BYTES = 2;
const BYTE_BITS = 8;
const SCREEN_CODE_MASK = 0x7f;
const RETURN = 0x0d;

/** Splits a PRG into its load address and its body. */
export function parsePrg(data: Uint8Array): { load: number; body: Uint8Array } {
  if (data.length < PRG_HEADER_BYTES + 1) {
    throw new RangeError(`a PRG needs at least 3 bytes, got ${data.length}`);
  }
  const load = (data[0] as number) | ((data[1] as number) << BYTE_BITS);
  const body = data.subarray(PRG_HEADER_BYTES);
  if (load + body.length > ADDRESS_SPACE) {
    throw new RangeError(`a PRG of ${body.length} bytes at $${load.toString(16)} runs past $ffff`);
  }
  return { load, body };
}

/** The keys that start a program loaded at `load`: `RUN` for BASIC, else `SYS <load>`. */
export function startKeys(load: number): Uint8Array {
  const text = load === BASIC_START ? 'RUN' : `SYS${load}`;
  const keys = new Uint8Array(text.length + 1);
  for (let i = 0; i < text.length; i++) {
    keys[i] = text.charCodeAt(i);
  }
  keys[text.length] = RETURN;
  return keys;
}

/** True when some screen row starts with `READY.`, reverse video or not. */
export function screenShowsReady(ram: Uint8Array): boolean {
  for (let row = 0; row < SCREEN_ROWS; row++) {
    const base = SCREEN_RAM + row * SCREEN_COLUMNS;
    let match = true;
    for (let i = 0; i < READY_CODES.length; i++) {
      if (((ram[base + i] as number) & SCREEN_CODE_MASK) !== READY_CODES[i]) {
        match = false;
        break;
      }
    }
    if (match) {
      return true;
    }
  }
  return false;
}
