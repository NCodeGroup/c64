// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { COLUMN_OF_X0 } from '../../packages/core/src/protocol/video.ts';
import * as V from '../../packages/core/src/vic/vic.ts';
import { createVic, runTo, type VicRig } from './helpers.ts';

/** The line of a placed sprite's first row: the second line of a text row of the 25-line window. */
export const LINE = 100;
export const LAST_CYCLE = 63;
export const BORDER = 14;
export const BACKGROUND = 6;
export const FOREGROUND = 5;
export const MC0 = 11;
export const MC1 = 12;
/** Each sprite's own colour. */
export const COLORS = [1, 2, 3, 4, 7, 8, 9, 10] as const;
// The video matrix is at $0400 and the character base at $0000: sprite n's pointer, at $07F8 + n, is $80 + n, so its
// data is at $2000 + 64 * n.
const MEMPTR = 0x10;
const POINTERS = 0x07f8;
const FIRST_POINTER = 0x80;
const YSCROLL = 3;

/** A VIC-II with the 25-line window of 40 columns open, whose every cell shows `char` in each of its eight lines. */
export function spriteRig(char = 0): VicRig {
  const rig = createVic();
  const { vic, memory } = rig;
  memory.fill = 0;
  memory.color = FOREGROUND;
  for (let row = 0; row < 8; row++) memory.bytes.set(row, char);
  for (let n = 0; n < COLORS.length; n++) {
    memory.bytes.set(POINTERS + n, FIRST_POINTER + n);
    vic.write(V.REG_SPRITE_COLOR + n, COLORS[n]!);
  }
  vic.write(V.REG_CTRL1, V.CTRL1_DEN | V.CTRL1_RSEL | YSCROLL);
  vic.write(V.REG_CTRL2, V.CTRL2_CSEL);
  vic.write(V.REG_MEMPTR, MEMPTR);
  vic.write(V.REG_BORDER, BORDER);
  vic.write(V.REG_BACKGROUND0, BACKGROUND);
  vic.write(V.REG_SPRITE_MC0, MC0);
  vic.write(V.REG_SPRITE_MC1, MC1);
  return rig;
}

/** Enables sprite `n` at X `x` with `rows` as its first rows, 24 bits each, the first in `line`. Returns `rig`. */
export function place(rig: VicRig, n: number, x: number, rows: readonly number[], line = LINE): VicRig {
  const { vic, memory } = rig;
  const data = (FIRST_POINTER + n) << 6;
  rows.forEach((row, i) => {
    for (let j = 0; j < 3; j++) memory.bytes.set(data + 3 * i + j, (row >> (16 - 8 * j)) & 0xff);
  });
  vic.write(V.REG_SPRITE_X + 2 * n, x & 0xff);
  vic.write(V.REG_SPRITE_Y + 2 * n, line - 1);
  if (x > 0xff) vic.write(V.REG_SPRITE_X_MSB, vic.peek(V.REG_SPRITE_X_MSB) | (1 << n));
  vic.write(V.REG_SPRITE_ENABLE, vic.peek(V.REG_SPRITE_ENABLE) | (1 << n));
  return rig;
}

/** Opens the border in `line`, a line above the window, where the frame logic keeps it closed. Returns `rig`. */
export function openBorder(rig: VicRig, line: number): VicRig {
  runTo(rig.vic, line - 1, LAST_CYCLE);
  rig.vic.borderVertical = 0;
  return rig;
}

/** Runs `rig` to the end of `cycle` of `line` and returns its VIC-II. */
export function ran(rig: VicRig, line = LINE, cycle = LAST_CYCLE): V.Vic {
  runTo(rig.vic, line, cycle);
  return rig.vic;
}

/** `count` pixels of the frame from X coordinate `x` of `line`. */
export function pixels(vic: V.Vic, x: number, count: number, line = LINE): number[] {
  const from = line * vic.frameWidth + COLUMN_OF_X0 + x;
  return Array.from(vic.frame.subarray(from, from + count));
}
