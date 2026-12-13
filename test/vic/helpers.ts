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

/** The colour every colour RAM address holds in the tests' memory. */
export function colorAt(address: number): number {
  return (address ^ 0x05) & 0x0f;
}

/** The low four bits of the byte at the CPU's program counter in the tests' memory. */
export const OPCODE_NIBBLE = 0x0a;

// The tests' memory has the character ROM at VIC-II addresses $1000 to $1FFF, where bank 0 has it (Bauer 2.4): the
// address bits CHAR_ROM_BITS are CHAR_ROM_PAGES there.
export const CHAR_ROM_BITS = 0x3000;
export const CHAR_ROM_PAGES = 0x1000;

export class FakeVicMemory implements VicMemory {
  /** Every address read, in order. */
  readonly addresses: number[] = [];
  /** Every colour RAM address read, in order. */
  readonly colorAddresses: number[] = [];
  /** How many times the opcode's nibble was read. */
  opcodeReads = 0;
  /** The bytes single addresses hold in place of the pattern. */
  readonly bytes = new Map<number, number>();
  /** The byte every other address holds in place of the pattern; null keeps the pattern. */
  fill: number | null = null;
  /** The colour every colour RAM address holds in place of the pattern; null keeps the pattern. */
  color: number | null = null;

  vicRead(address: number): number {
    this.addresses.push(address);
    return this.bytes.get(address) ?? this.fill ?? byteAt(address);
  }

  vicColor(address: number): number {
    this.colorAddresses.push(address);
    return this.color ?? colorAt(address);
  }

  opcodeNibble(): number {
    this.opcodeReads++;
    return OPCODE_NIBBLE;
  }

  isCharRom(address: number): boolean {
    return (address & CHAR_ROM_BITS) === CHAR_ROM_PAGES;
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
