// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The C64's keyboard matrix, and the default maps from a browser's keys to it.
//
// Sources, each summarized in docs/references/:
// - c64-keyboard-matrix.md: the matrix table from C64-Wiki "Keyboard", https://www.c64-wiki.com/wiki/Keyboard. The
//   order of the PB columns is confirmed by test/core/boot.test.ts, which types each key that prints a character through
//   it on Commodore's KERNAL. RESTORE is on the NMI line and SHIFT LOCK on LEFT SHIFT's wire, so neither has a position.
// - The positional and symbolic maps are this project's own choice, not a fact about the hardware. The keys the
//   C64 prints with SHIFT, which the symbolic map relies on, are in no summary: test/web/symbolic-kernal.test.ts types
//   each character of the symbolic map through it on Commodore's KERNAL, and screen RAM reads each one back.
//
// A position is [pa, pb]: the CIA1 port A line that selects the key and the port B line that reads it. The input
// block of docs/designs/emulator-design.md, section 4.3, holds the key as bit `pa * 8 + pb`.

export const KEY_MATRIX = {
  RUN_STOP: [7, 7],
  Q: [7, 6],
  COMMODORE: [7, 5],
  SPACE: [7, 4],
  DIGIT_2: [7, 3],
  CONTROL: [7, 2],
  LEFT_ARROW: [7, 1],
  DIGIT_1: [7, 0],
  SLASH: [6, 7],
  UP_ARROW: [6, 6],
  EQUALS: [6, 5],
  RIGHT_SHIFT: [6, 4],
  HOME: [6, 3],
  SEMICOLON: [6, 2],
  ASTERISK: [6, 1],
  POUND: [6, 0],
  COMMA: [5, 7],
  AT: [5, 6],
  COLON: [5, 5],
  PERIOD: [5, 4],
  MINUS: [5, 3],
  L: [5, 2],
  P: [5, 1],
  PLUS: [5, 0],
  N: [4, 7],
  O: [4, 6],
  K: [4, 5],
  M: [4, 4],
  DIGIT_0: [4, 3],
  J: [4, 2],
  I: [4, 1],
  DIGIT_9: [4, 0],
  V: [3, 7],
  U: [3, 6],
  H: [3, 5],
  B: [3, 4],
  DIGIT_8: [3, 3],
  G: [3, 2],
  Y: [3, 1],
  DIGIT_7: [3, 0],
  X: [2, 7],
  T: [2, 6],
  F: [2, 5],
  C: [2, 4],
  DIGIT_6: [2, 3],
  D: [2, 2],
  R: [2, 1],
  DIGIT_5: [2, 0],
  LEFT_SHIFT: [1, 7],
  E: [1, 6],
  S: [1, 5],
  Z: [1, 4],
  DIGIT_4: [1, 3],
  A: [1, 2],
  W: [1, 1],
  DIGIT_3: [1, 0],
  CURSOR_DOWN: [0, 7],
  F5: [0, 6],
  F3: [0, 5],
  F1: [0, 4],
  F7: [0, 3],
  CURSOR_RIGHT: [0, 2],
  RETURN: [0, 1],
  DELETE: [0, 0],
} as const satisfies Record<string, readonly [number, number]>;

export type MatrixKey = keyof typeof KEY_MATRIX;

/** RESTORE is bit 0 and SHIFT LOCK bit 1 of the input block's `I_SPECIAL` word. */
export type SpecialKey = 'RESTORE' | 'SHIFT_LOCK';

export type C64Key = MatrixKey | SpecialKey;

/**
 * The joystick lines, which share CIA1's port lines with the matrix: control port 2 is read on port A and control
 * port 1 on port B. The bit numbers are the same on both ports and in the input block's `I_JOY1` and `I_JOY2`.
 */
export const JOYSTICK_BITS = { up: 0, down: 1, left: 2, right: 3, fire: 4 } as const;

/**
 * The positional map, the default: `KeyboardEvent.code` to the C64 keys held while that key is down. A key sits
 * where the C64's key of the same row and column sits, on any host layout. A host key the C64 lacks presses the
 * C64's key combination for it.
 */
export const POSITIONAL_KEY_MAP = {
  Backquote: ['LEFT_ARROW'],
  Digit1: ['DIGIT_1'],
  Digit2: ['DIGIT_2'],
  Digit3: ['DIGIT_3'],
  Digit4: ['DIGIT_4'],
  Digit5: ['DIGIT_5'],
  Digit6: ['DIGIT_6'],
  Digit7: ['DIGIT_7'],
  Digit8: ['DIGIT_8'],
  Digit9: ['DIGIT_9'],
  Digit0: ['DIGIT_0'],
  Minus: ['PLUS'],
  Equal: ['MINUS'],
  Insert: ['POUND'],
  Home: ['HOME'],
  Backspace: ['DELETE'],
  Delete: ['DELETE'],
  Tab: ['CONTROL'],
  KeyQ: ['Q'],
  KeyW: ['W'],
  KeyE: ['E'],
  KeyR: ['R'],
  KeyT: ['T'],
  KeyY: ['Y'],
  KeyU: ['U'],
  KeyI: ['I'],
  KeyO: ['O'],
  KeyP: ['P'],
  BracketLeft: ['AT'],
  BracketRight: ['ASTERISK'],
  Backslash: ['UP_ARROW'],
  PageUp: ['RESTORE'],
  Escape: ['RUN_STOP'],
  CapsLock: ['SHIFT_LOCK'],
  KeyA: ['A'],
  KeyS: ['S'],
  KeyD: ['D'],
  KeyF: ['F'],
  KeyG: ['G'],
  KeyH: ['H'],
  KeyJ: ['J'],
  KeyK: ['K'],
  KeyL: ['L'],
  Semicolon: ['COLON'],
  Quote: ['SEMICOLON'],
  End: ['EQUALS'],
  IntlBackslash: ['EQUALS'],
  Enter: ['RETURN'],
  ControlLeft: ['COMMODORE'],
  ShiftLeft: ['LEFT_SHIFT'],
  KeyZ: ['Z'],
  KeyX: ['X'],
  KeyC: ['C'],
  KeyV: ['V'],
  KeyB: ['B'],
  KeyN: ['N'],
  KeyM: ['M'],
  Comma: ['COMMA'],
  Period: ['PERIOD'],
  Slash: ['SLASH'],
  ShiftRight: ['RIGHT_SHIFT'],
  Space: ['SPACE'],
  ArrowDown: ['CURSOR_DOWN'],
  ArrowUp: ['RIGHT_SHIFT', 'CURSOR_DOWN'],
  ArrowRight: ['CURSOR_RIGHT'],
  ArrowLeft: ['RIGHT_SHIFT', 'CURSOR_RIGHT'],
  F1: ['F1'],
  F2: ['RIGHT_SHIFT', 'F1'],
  F3: ['F3'],
  F4: ['RIGHT_SHIFT', 'F3'],
  F5: ['F5'],
  F6: ['RIGHT_SHIFT', 'F5'],
  F7: ['F7'],
  F8: ['RIGHT_SHIFT', 'F7'],
} as const satisfies Record<string, readonly C64Key[]>;

export interface SymbolicKey {
  readonly key: MatrixKey;
  /** Whether the C64's SHIFT is held for this character, whatever the host's own SHIFT key does. */
  readonly shift: boolean;
}

function plain(key: MatrixKey): SymbolicKey {
  return { key, shift: false };
}

function shifted(key: MatrixKey): SymbolicKey {
  return { key, shift: true };
}

/**
 * The symbolic map, the option: the character in `KeyboardEvent.key` to the C64 key that types it. A letter is
 * looked up in lower case and typed without SHIFT; a capital letter is typed with it. A key that produces no
 * character, such as Enter or an arrow, is taken from the positional map.
 */
export const SYMBOLIC_KEY_MAP = {
  '1': plain('DIGIT_1'),
  '2': plain('DIGIT_2'),
  '3': plain('DIGIT_3'),
  '4': plain('DIGIT_4'),
  '5': plain('DIGIT_5'),
  '6': plain('DIGIT_6'),
  '7': plain('DIGIT_7'),
  '8': plain('DIGIT_8'),
  '9': plain('DIGIT_9'),
  '0': plain('DIGIT_0'),
  '!': shifted('DIGIT_1'),
  '"': shifted('DIGIT_2'),
  '#': shifted('DIGIT_3'),
  $: shifted('DIGIT_4'),
  '%': shifted('DIGIT_5'),
  '&': shifted('DIGIT_6'),
  "'": shifted('DIGIT_7'),
  '(': shifted('DIGIT_8'),
  ')': shifted('DIGIT_9'),
  '+': plain('PLUS'),
  '-': plain('MINUS'),
  '£': plain('POUND'),
  '@': plain('AT'),
  '*': plain('ASTERISK'),
  '^': plain('UP_ARROW'),
  _: plain('LEFT_ARROW'),
  ':': plain('COLON'),
  ';': plain('SEMICOLON'),
  '=': plain('EQUALS'),
  '[': shifted('COLON'),
  ']': shifted('SEMICOLON'),
  ',': plain('COMMA'),
  '.': plain('PERIOD'),
  '/': plain('SLASH'),
  '<': shifted('COMMA'),
  '>': shifted('PERIOD'),
  '?': shifted('SLASH'),
  ' ': plain('SPACE'),
  a: plain('A'),
  b: plain('B'),
  c: plain('C'),
  d: plain('D'),
  e: plain('E'),
  f: plain('F'),
  g: plain('G'),
  h: plain('H'),
  i: plain('I'),
  j: plain('J'),
  k: plain('K'),
  l: plain('L'),
  m: plain('M'),
  n: plain('N'),
  o: plain('O'),
  p: plain('P'),
  q: plain('Q'),
  r: plain('R'),
  s: plain('S'),
  t: plain('T'),
  u: plain('U'),
  v: plain('V'),
  w: plain('W'),
  x: plain('X'),
  y: plain('Y'),
  z: plain('Z'),
} as const satisfies Record<string, SymbolicKey>;
