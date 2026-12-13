// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { REG_SPRITE_ENABLE, REG_SPRITE_X, REG_SPRITE_X_MSB, REG_SPRITE_Y } from '../../packages/core/src/vic/vic.ts';
import { createVic } from './helpers.ts';
import { BACKGROUND, BORDER, FOREGROUND, LINE, pixels, place, ran, spriteRig } from './sprite-rig.ts';

const [E, F, B] = [BORDER, FOREGROUND, BACKGROUND];

describe("the sprite tests' rig", () => {
  it('reads a chosen byte at its address and the fill byte elsewhere', () => {
    const { memory } = createVic();
    memory.fill = 0x11;
    memory.bytes.set(0x1234, 0x99);
    expect([memory.vicRead(0x1234), memory.vicRead(0x1235)]).toEqual([0x99, 0x11]);
  });

  it("shows each cell's character in the chosen colour in the window, under the border outside it", () => {
    expect(pixels(ran(spriteRig(0xf0)), 20, 14)).toEqual([E, E, E, E, F, F, F, F, B, B, B, B, F, F]);
  });

  it('places a sprite with its ninth X bit, its Y a line above its first row and its data at its pointer', () => {
    const { vic, memory } = place(spriteRig(), 3, 300, [0x123456]);
    const registers = [REG_SPRITE_X + 6, REG_SPRITE_Y + 6, REG_SPRITE_X_MSB, REG_SPRITE_ENABLE].map((r) => vic.peek(r));
    const data = [0x20c0, 0x20c1, 0x20c2].map((address) => memory.vicRead(address));
    expect([registers, data]).toEqual([
      [300 - 256, LINE - 1, 0x08, 0x08],
      [0x12, 0x34, 0x56],
    ]);
  });
});
