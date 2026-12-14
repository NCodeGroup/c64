// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BUS_IDLE,
  COLLISION_HOLD_SPRITE,
  REG_DATA_COLLISION,
  REG_IMR,
  REG_SPRITE_COLLISION,
  REG_SPRITE_EXPAND_Y,
} from '../../packages/core/src/vic/vic.ts';
import { createVic } from './helpers.ts';

describe("Vic sprites' registers", () => {
  it.each([
    ['$D01E', REG_SPRITE_COLLISION, 0x05, [0, 0x0a, COLLISION_HOLD_SPRITE]],
    ['$D01F', REG_DATA_COLLISION, 0x0a, [0x05, 0, 0]],
  ])('returns %s on a read and clears it at the end of the next step', (_name, register, value, after) => {
    const { vic } = createVic();
    vic.spriteCollision = 0x05;
    vic.dataCollision = 0x0a;
    expect(vic.read(register)).toBe(value);
    expect([vic.spriteCollision, vic.dataCollision]).toEqual([0x05, 0x0a]);
    vic.cycle();
    expect([vic.spriteCollision, vic.dataCollision, vic.collisionClear]).toEqual(after);
  });

  it('ends the hold of $D01E at the end of the step after its clear', () => {
    const { vic } = createVic();
    vic.read(REG_SPRITE_COLLISION);
    vic.cycle();
    vic.cycle();
    expect(vic.collisionClear).toBe(0);
  });

  it('ignores a write to a collision register', () => {
    const { vic } = createVic();
    vic.spriteCollision = 0x05;
    vic.dataCollision = 0x0a;
    vic.write(REG_SPRITE_COLLISION, 0);
    vic.write(REG_DATA_COLLISION, 0);
    vic.cycle();
    expect([vic.spriteCollision, vic.dataCollision]).toEqual([0x05, 0x0a]);
  });

  it('peeks a collision register without clearing it', () => {
    const { vic } = createVic();
    vic.spriteCollision = 0x05;
    expect(vic.peek(REG_SPRITE_COLLISION)).toBe(0x05);
    vic.cycle();
    expect(vic.spriteCollision).toBe(0x05);
  });

  it('leaves the byte of a read on the data bus, and not the byte of a peek', () => {
    const { vic } = createVic();
    expect(vic.peek(REG_IMR)).toBe(0xf0);
    expect(vic.busPhi2).toBe(0);
    expect(vic.read(REG_IMR)).toBe(0xf0);
    expect(vic.busPhi2).toBe(0xf0);
  });

  it('leaves the byte of a write on the data bus until the step ends', () => {
    const { vic } = createVic();
    vic.write(REG_SPRITE_COLLISION, 0x35);
    expect(vic.busPhi2).toBe(0x35);
    vic.cycle();
    expect(vic.busPhi2).toBe(BUS_IDLE);
  });

  it('sets the expansion flip-flops of the bits a write to $D017 clears, and remembers those that were clear', () => {
    const { vic } = createVic();
    vic.spriteExp = 0x32;
    vic.write(REG_SPRITE_EXPAND_Y, 0xf5);
    expect([vic.spriteExp, vic.spriteCrunch, vic.read(REG_SPRITE_EXPAND_Y)]).toEqual([0x3a, 0x08, 0xf5]);
  });
});
