// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { REG_BORDER } from '../../packages/core/src/vic/vic.ts';
import { LINE, ran, spriteRig } from './sprite-rig.ts';

// Sprite 0's second data cycle, whose second phase reads its third byte, and the address of the idle access.
const THIRD_BYTE_CYCLE = 59;
const IDLE_ADDRESS = 0x3fff;

/** Sprite 0's three bytes after its second data cycle, with $5A at the idle address and a write of $3C in that cycle. */
function spriteBytes(): number[] {
  const rig = spriteRig();
  rig.memory.bytes.set(IDLE_ADDRESS, 0x5a);
  ran(rig, LINE, THIRD_BYTE_CYCLE).write(REG_BORDER, 0x3c);
  return Array.from(ran(rig).spriteData.subarray(0, 3));
}

describe("Vic sprites' bytes while their DMA is off", () => {
  it('takes $FF as the first byte of a sprite while its DMA is off', () => {
    expect(spriteBytes()[0]).toBe(0xff);
  });

  it('takes the byte of the idle access as the second byte of a sprite while its DMA is off', () => {
    expect(spriteBytes()[1]).toBe(0x5a);
  });

  it('takes the byte of a register access in its cycle as the third byte of a sprite while its DMA is off', () => {
    expect(spriteBytes()[2]).toBe(0x3c);
  });
});
