// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The bits are each key's position in packages/web/src/lookups/keyboard.ts: bit pa * 8 + pb of I_KEYS_LO for PA0 to
// PA3, bit (pa - 4) * 8 + pb of I_KEYS_HI for PA4 to PA7 (docs/designs/emulator-design.md, section 4.3).

import { describe, expect, it } from 'vitest';
import { SPECIAL_RESTORE, SPECIAL_SHIFT_LOCK } from '../../packages/core/src/protocol/input.ts';
import { I_KEYS_HI, I_KEYS_LO, I_SPECIAL } from '../../packages/core/src/protocol/layout.ts';
import type { InputWord } from '../../packages/web/src/input/input-block.ts';
import { keyWords, mapKey } from '../../packages/web/src/input/keymap.ts';

/** A, at PA1 and PB2, in I_KEYS_LO. */
const A = 1 << 10;
/** LEFT SHIFT, at PA1 and PB7, in I_KEYS_LO. */
const LEFT_SHIFT = 1 << 15;
/** CURSOR DOWN, at PA0 and PB7, in I_KEYS_LO. */
const CURSOR_DOWN = 1 << 7;
/** RUN/STOP, at PA7 and PB7, the top bit of I_KEYS_HI. */
const RUN_STOP = 1 << 31;
/** RIGHT SHIFT, at PA6 and PB4, in I_KEYS_HI. */
const RIGHT_SHIFT = 1 << 20;
/** 2, at PA7 and PB3, in I_KEYS_HI. */
const DIGIT_2 = 1 << 27;
/** The colon, at PA5 and PB5, in I_KEYS_HI. */
const COLON = 1 << 13;

function words(lo: number, hi: number, special: number): InputWord[] {
  return [
    [I_KEYS_LO, lo],
    [I_KEYS_HI, hi],
    [I_SPECIAL, special],
  ];
}

describe('mapKey', () => {
  it('maps a host key by its position in the positional map', () => {
    expect(mapKey('positional', 'KeyA', 'q')).toEqual({ keys: ['A'] });
  });

  it('holds the C64 keys that make a host key the C64 lacks', () => {
    expect(mapKey('positional', 'ArrowUp', 'ArrowUp')).toEqual({ keys: ['RIGHT_SHIFT', 'CURSOR_DOWN'] });
  });

  it('holds nothing for a host key the positional map lacks', () => {
    expect(mapKey('positional', 'NumLock', 'NumLock')).toBeUndefined();
  });

  it.each([
    ['PageUp', 'RESTORE'],
    ['Escape', 'RUN_STOP'],
    ['ControlLeft', 'COMMODORE'],
    ['CapsLock', 'SHIFT_LOCK'],
  ])('holds %s as %s in the positional map', (code, key) => {
    expect(mapKey('positional', code, code)).toEqual({ keys: [key] });
  });

  it('maps a character by its symbol in the symbolic map', () => {
    expect(mapKey('symbolic', 'Semicolon', ':')).toEqual({ keys: ['COLON'], shift: false });
  });

  it('types a character with SHIFT where the C64 types it so', () => {
    expect(mapKey('symbolic', 'Quote', '"')).toEqual({ keys: ['DIGIT_2'], shift: true });
  });

  it('types a capital letter as its small letter with SHIFT', () => {
    expect(mapKey('symbolic', 'KeyA', 'A')).toEqual({ keys: ['A'], shift: true });
  });

  it('types a small letter without SHIFT', () => {
    expect(mapKey('symbolic', 'KeyA', 'a')).toEqual({ keys: ['A'], shift: false });
  });

  it('holds nothing for a character the symbolic map lacks', () => {
    expect(mapKey('symbolic', 'Digit2', 'é')).toBeUndefined();
  });

  it('takes a key that types no character from the positional map', () => {
    expect(mapKey('symbolic', 'Enter', 'Enter')).toEqual({ keys: ['RETURN'] });
  });
});

describe('keyWords', () => {
  it('sets the bit of a key of PA0 to PA3 in I_KEYS_LO', () => {
    expect(keyWords([{ keys: ['A'] }], false)).toEqual(words(A, 0, 0));
  });

  it('sets the bit of a key of PA4 to PA7 in I_KEYS_HI', () => {
    expect(keyWords([{ keys: ['RUN_STOP'] }], false)).toEqual(words(0, RUN_STOP, 0));
  });

  it('holds every key of a host key', () => {
    expect(keyWords([{ keys: ['RIGHT_SHIFT', 'CURSOR_DOWN'] }], false)).toEqual(words(CURSOR_DOWN, RIGHT_SHIFT, 0));
  });

  it('holds RESTORE in I_SPECIAL', () => {
    expect(keyWords([{ keys: ['RESTORE'] }], false)).toEqual(words(0, 0, SPECIAL_RESTORE));
  });

  it('holds SHIFT LOCK while the lock is on', () => {
    expect(keyWords([], true)).toEqual(words(0, 0, SPECIAL_SHIFT_LOCK));
  });

  it('holds nothing for the SHIFT LOCK key while it is down', () => {
    expect(keyWords([{ keys: ['SHIFT_LOCK'] }], false)).toEqual(words(0, 0, 0));
  });

  it('holds LEFT SHIFT for a character typed with SHIFT', () => {
    expect(keyWords([{ keys: ['DIGIT_2'], shift: true }], false)).toEqual(words(LEFT_SHIFT, DIGIT_2, 0));
  });

  it('lets go of both SHIFT keys and SHIFT LOCK for a character typed without SHIFT', () => {
    const held = [{ keys: ['LEFT_SHIFT'] }, { keys: ['RIGHT_SHIFT'] }, { keys: ['COLON'], shift: false }] as const;
    expect(keyWords(held, true)).toEqual(words(0, COLON, 0));
  });

  it('lets the newest key with a SHIFT decide it', () => {
    const held = [
      { keys: ['DIGIT_2'], shift: true },
      { keys: ['COLON'], shift: false },
    ] as const;
    expect(keyWords(held, false)).toEqual(words(0, DIGIT_2 | COLON, 0));
  });
});
