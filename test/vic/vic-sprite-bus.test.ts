// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { REG_BORDER } from '../../packages/core/src/vic/vic.ts';
import { LINE, ran, spriteRig } from './sprite-rig.ts';

// Sprite 0's second data cycle, whose second phase reads its third byte, and the address of the idle access.
const THIRD_BYTE_CYCLE = 59;
const IDLE_ADDRESS = 0x3fff;

describe("Vic sprites' bytes while their DMA is off", () => {
  it("takes $FF, the idle access's byte and the byte of a register access in its cycle as a sprite's bytes", () => {
    const rig = spriteRig();
    rig.memory.bytes.set(IDLE_ADDRESS, 0x5a);
    ran(rig, LINE, THIRD_BYTE_CYCLE).write(REG_BORDER, 0x3c);
    expect(Array.from(ran(rig).spriteData.subarray(0, 3))).toEqual([0xff, 0x5a, 0x3c]);
  });
});
