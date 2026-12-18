// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The host's keys as the C64's keys, and the keyboard's words of the input block (docs/designs/emulator-design.md,
// section 4.3). The positional map, the default, reads `KeyboardEvent.code`; the symbolic map, the option, reads the
// character in `KeyboardEvent.key` and takes a key that types no character from the positional map
// (packages/web/src/lookups/keyboard.ts).

import {
  I_KEYS_HI,
  I_KEYS_LO,
  I_SPECIAL,
  ROW_BITS,
  ROWS_PER_WORD,
  SPECIAL_RESTORE,
  SPECIAL_SHIFT_LOCK,
} from '@ncode-c64/core/protocol';
import {
  type C64Key,
  KEY_MATRIX,
  type MatrixKey,
  POSITIONAL_KEY_MAP,
  SYMBOLIC_KEY_MAP,
  type SymbolicKey,
} from '../lookups/keyboard.ts';
import type { InputWord } from './input-block.ts';

/** The map a host key is read by: its position, the default, or the character it types. */
export type KeyMapName = 'positional' | 'symbolic';

/** The C64 keys one host key holds while it is down. */
export interface HeldKeys {
  readonly keys: readonly C64Key[];
  /**
   * The symbolic map's SHIFT for the character the key types: true holds LEFT SHIFT, and false lets go of both SHIFT
   * keys and SHIFT LOCK, whatever other keys hold. Without it, SHIFT is as the keys hold it.
   */
  readonly shift?: boolean;
}

const POSITIONAL: Readonly<Record<string, readonly C64Key[]>> = POSITIONAL_KEY_MAP;
const SYMBOLIC: Readonly<Record<string, SymbolicKey>> = SYMBOLIC_KEY_MAP;

/** A capital letter, which the symbolic map types as its small letter's key with SHIFT. */
const CAPITAL = /^[A-Z]$/;

/**
 * What the host key `code`, typing `key`, holds in `map`, or undefined where it holds nothing. In the symbolic map a
 * key that types one character holds the key of that character, a capital letter the key of its small letter with
 * SHIFT, and nothing for a character the map lacks; a key that types no character, such as Enter or an arrow, holds
 * what the positional map gives its position.
 */
export function mapKey(map: KeyMapName, code: string, key: string): HeldKeys | undefined {
  if (map === 'symbolic' && [...key].length === 1) {
    const symbol = key.toLowerCase();
    const entry = Object.hasOwn(SYMBOLIC, symbol) ? SYMBOLIC[symbol] : undefined;
    return entry === undefined ? undefined : { keys: [entry.key], shift: CAPITAL.test(key) || entry.shift };
  }
  const keys = Object.hasOwn(POSITIONAL, code) ? POSITIONAL[code] : undefined;
  return keys === undefined ? undefined : { keys };
}

/**
 * The keyboard's words of the input block while the host keys `held` are down, oldest first: each matrix key's bit
 * `pa * 8 + pb` of its position in I_KEYS_LO for PA0 to PA3 or I_KEYS_HI, `(pa - 4) * 8 + pb`, for PA4 to PA7;
 * RESTORE in I_SPECIAL; and SHIFT LOCK there while `shiftLock` is true. A SHIFT_LOCK among the keys holds nothing:
 * the keyboard holds SHIFT LOCK while the host's Caps Lock is on, not while its key is down. The newest held key with
 * a `shift` decides SHIFT: true holds LEFT SHIFT, false lets go of both SHIFT keys and SHIFT LOCK.
 */
export function keyWords(held: Iterable<HeldKeys>, shiftLock: boolean): InputWord[] {
  const keys = new Set<MatrixKey>();
  let special = shiftLock ? SPECIAL_SHIFT_LOCK : 0;
  let shift: boolean | undefined;
  for (const entry of held) {
    for (const key of entry.keys) {
      if (key === 'RESTORE') {
        special |= SPECIAL_RESTORE;
      } else if (key !== 'SHIFT_LOCK') {
        keys.add(key);
      }
    }
    if (entry.shift !== undefined) {
      shift = entry.shift;
    }
  }
  if (shift === true) {
    keys.add('LEFT_SHIFT');
  } else if (shift === false) {
    keys.delete('LEFT_SHIFT');
    keys.delete('RIGHT_SHIFT');
    special &= ~SPECIAL_SHIFT_LOCK;
  }
  let lo = 0;
  let hi = 0;
  for (const key of keys) {
    const [pa, pb] = KEY_MATRIX[key];
    const bit = 1 << ((pa % ROWS_PER_WORD) * ROW_BITS + pb);
    if (pa < ROWS_PER_WORD) {
      lo |= bit;
    } else {
      hi |= bit;
    }
  }
  return [
    [I_KEYS_LO, lo],
    [I_KEYS_HI, hi],
    [I_SPECIAL, special],
  ];
}
