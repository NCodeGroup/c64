// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { LineState } from '../../packages/core/src/clock/lines.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import { VIC_FOURCC, VIC_SIZE, VIC_VERSION } from '../../packages/core/src/state/layout.ts';
import { CTRL1_RST8, REG_CTRL1, REG_RASTER, Vic, type VicMemory } from '../../packages/core/src/vic/vic.ts';

/** The byte every address holds in the tests' memory. */
export function byteAt(address: number): number {
  return (address ^ (address >> 8)) & 0xff;
}

export class FakeVicMemory implements VicMemory {
  /** Every address read, in order. */
  readonly addresses: number[] = [];

  vicRead(address: number): number {
    this.addresses.push(address);
    return byteAt(address);
  }
}

export interface VicRig {
  vic: Vic;
  lines: LineState;
  memory: FakeVicMemory;
}

/** A new `LineState`, `FakeVicMemory` and VIC block, and the `Vic` on them. */
export function createVic(): VicRig {
  const lines = new LineState();
  const memory = new FakeVicMemory();
  const vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), lines, memory);
  return { vic, lines, memory };
}

/** The raster counter as the registers give it: `$D012` and bit 7 of `$D011`. */
export function counter(vic: Vic): number {
  return vic.read(REG_RASTER) | ((vic.read(REG_CTRL1) & CTRL1_RST8) << 1);
}

/** Steps until the step just run was `lineCycle` of `line`; returns the steps. Always runs at least one step. */
export function runTo(vic: Vic, line: number, lineCycle: number): number {
  const limit = 2 * 312 * 63;
  for (let steps = 1; steps <= limit; steps++) {
    vic.cycle();
    if (vic.line === line && vic.lineCycle === lineCycle) return steps;
  }
  throw new Error(`line ${line}, cycle ${lineCycle} not reached in ${limit} steps`);
}
