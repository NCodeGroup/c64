// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BA_EXPANSION,
  BA_VIC,
  IRQ_CIA1,
  IRQ_EXPANSION,
  IRQ_VIC,
  LineState,
  NMI_CIA2,
  NMI_EXPANSION,
  NMI_RESTORE,
} from '../../packages/core/src/clock/lines.ts';
import { type Bus, FlatBus } from '../../packages/core/src/cpu/bus.ts';

describe('FlatBus', () => {
  it('has 65,536 bytes of zeroed RAM', () => {
    const bus = new FlatBus();
    expect(bus.ram.length).toBe(65536);
    expect(bus.read(0x0000)).toBe(0);
    expect(bus.read(0xffff)).toBe(0);
  });

  it('returns the byte written at the same address', () => {
    const bus = new FlatBus();
    bus.write(0x1234, 0x56);
    expect(bus.read(0x1234)).toBe(0x56);
  });

  it('keeps the low 8 bits of a written value', () => {
    const bus = new FlatBus();
    bus.write(0x1234, 0x1ff);
    expect(bus.read(0x1234)).toBe(0xff);
  });

  it('masks the address to 16 bits', () => {
    const bus = new FlatBus();
    bus.ram[0x0000] = 9;
    expect(bus.read(0x10000)).toBe(9);
    bus.write(0x1ffff, 7);
    expect(bus.ram[0xffff]).toBe(7);
  });

  it('reads a byte put into ram directly', () => {
    const bus = new FlatBus();
    bus.ram[0x4000] = 0xa5;
    expect(bus.read(0x4000)).toBe(0xa5);
  });

  it('is assignable to Bus', () => {
    const bus: Bus = new FlatBus();
    bus.write(1, 2);
    expect(bus.read(1)).toBe(2);
  });
});

describe('LineState', () => {
  it('starts with every line at 0', () => {
    const lines = new LineState();
    expect(lines.irqLine).toBe(0);
    expect(lines.nmiLine).toBe(0);
    expect(lines.baLow).toBe(0);
  });

  it('has the source bits of the design', () => {
    expect([IRQ_VIC, IRQ_CIA1, IRQ_EXPANSION]).toEqual([1, 2, 4]);
    expect([NMI_CIA2, NMI_RESTORE, NMI_EXPANSION]).toEqual([1, 2, 4]);
    expect([BA_VIC, BA_EXPANSION]).toEqual([1, 2]);
  });

  it('keeps the constants of each line distinct single bits', () => {
    for (const group of [
      [IRQ_VIC, IRQ_CIA1, IRQ_EXPANSION],
      [NMI_CIA2, NMI_RESTORE, NMI_EXPANSION],
      [BA_VIC, BA_EXPANSION],
    ]) {
      for (const bit of group) {
        expect(bit & (bit - 1)).toBe(0);
        expect(bit).toBeGreaterThan(0);
      }
      expect(new Set(group).size).toBe(group.length);
    }
  });
});
