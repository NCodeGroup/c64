// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  type Bus,
  CPU_FOURCC,
  CPU_SIZE,
  CPU_VERSION,
  Cpu6510,
  createBlock,
  FETCH,
  IRQ_VIC,
  KIND_FETCH,
  KIND_HELD,
  LineState,
  VIC_FOURCC,
  VIC_SIZE,
  VIC_VERSION,
  Vic,
  type VicMemory,
} from '../../packages/core/src/index.ts';

class TestMachine implements Bus, VicMemory {
  readonly ram = new Uint8Array(0x10000);
  readonly colorRam = new Uint8Array(0x400);
  readonly lines = new LineState();
  readonly vic: Vic;
  readonly cpu: Cpu6510;

  constructor() {
    this.ram.fill(0xea);
    this.vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), this.lines, this);
    this.cpu = new Cpu6510(this, this.lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
    this.cpu.pc = 0x1000;
    this.cpu.s = 0xfd;
    this.cpu.p = 0;
    this.cpu.state = FETCH;
  }

  read(address: number): number {
    if (address >= 0xd000 && address < 0xd400) return this.vic.read(address & 0x3f);
    return this.ram[address & 0xffff]!;
  }

  write(address: number, value: number): void {
    if (address >= 0xd000 && address < 0xd400) this.vic.write(address & 0x3f, value);
    else this.ram[address & 0xffff] = value;
  }

  vicRead(address: number): number {
    return this.ram[address & 0x3fff]!;
  }

  vicColor(address: number): number {
    return this.colorRam[address & 0x3ff]! & 0x0f;
  }

  opcodeNibble(): number {
    return this.ram[this.cpu.pc & 0xffff]! & 0x0f;
  }

  /** This machine's VIC-II reads RAM alone, as `vicRead` does: no address is the character ROM's. */
  isCharRom(_address: number): boolean {
    return false;
  }

  /** The loop's order: the VIC-II, then the CPU. */
  step(): void {
    this.vic.cycle();
    this.cpu.cycle();
  }
}

describe('Vic beside Cpu6510', () => {
  it('holds the CPU for 43 cycles of a bad line', () => {
    const m = new TestMachine();
    m.vic.write(0x11, 0x1b);
    const before: number[] = [];
    const held: number[] = [];
    let steps = 0;
    while (!(m.vic.line === 0x33 && m.vic.lineCycle === 63)) {
      m.step();
      steps++;
      expect(steps).toBeLessThan(30000);
      if (m.cpu.kind === KIND_HELD) {
        if (m.vic.line === 0x33) held.push(m.vic.lineCycle);
        else if (m.vic.line === 0x32) before.push(m.vic.lineCycle);
      }
    }
    expect(before).toEqual([]);
    const expected: number[] = [];
    for (let c = 12; c <= 54; c++) expected.push(c);
    expect(held).toEqual(expected);
    expect(expected.length).toBe(43);
  });

  it('delivers the raster interrupt to the handler', () => {
    const m = new TestMachine();
    m.ram[0xfffe] = 0x00;
    m.ram[0xffff] = 0x20;
    m.vic.write(0x12, 100);
    m.vic.write(0x1a, 1);
    let first = -1;
    let handler = -1;
    let kindAtFirst = -1;
    let flagAtHandler = -1;
    for (let i = 0; i < 30000 && handler < 0; i++) {
      m.step();
      if (first < 0 && (m.lines.irqLine & IRQ_VIC) !== 0) {
        first = i;
        kindAtFirst = m.cpu.kind;
        expect(m.vic.line).toBe(100);
        expect(m.vic.lineCycle).toBe(1);
      }
      if (first >= 0 && m.cpu.kind === KIND_FETCH && m.cpu.addr === 0x2000) {
        handler = i;
        flagAtHandler = m.cpu.p & 0x04;
      }
    }
    expect(first).toBeGreaterThanOrEqual(0);
    expect(handler).toBe(first + (kindAtFirst === KIND_FETCH ? 9 : 10));
    expect(flagAtHandler).toBe(0x04);
  });
});
