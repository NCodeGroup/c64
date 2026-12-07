// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { BA_VIC, LineState } from '../../packages/core/src/clock/lines.ts';
import type { Cpu6510 } from '../../packages/core/src/cpu/cpu.ts';
import { FETCH, KIND_HELD, KIND_READ } from '../../packages/core/src/cpu/cpu-states.ts';
import { createCpu, RecordingBus } from './helpers.ts';

/** A CPU over a `RecordingBus` whose reset vector is `$1234`. */
function boot() {
  const bus = new RecordingBus();
  const lines = new LineState();
  const cpu = createCpu(bus, lines);
  bus.ram[0xfffc] = 0x34;
  bus.ram[0xfffd] = 0x12;
  return { bus, lines, cpu };
}

function run(cpu: Cpu6510, n: number): void {
  for (let i = 0; i < n; i++) cpu.cycle();
}

describe('reset', () => {
  it('powers on into the reset sequence', () => {
    const { bus, cpu } = boot();
    cpu.a = 0x11;
    cpu.x = 0x22;
    cpu.y = 0x33;
    cpu.s = 0x44;
    cpu.p = 0x0c;
    cpu.pc = 0x0200;
    cpu.jammed = 1;
    cpu.powerOn();
    expect(cpu.state).toBe(0x1001);
    expect(cpu.a).toBe(0);
    expect(cpu.x).toBe(0);
    expect(cpu.y).toBe(0);
    expect(cpu.s).toBe(0);
    expect(cpu.p).toBe(0);
    expect(cpu.pc).toBe(0);
    bus.clear();
    run(cpu, 7);
    expect(bus.count).toBe(7);
    expect(Array.from(bus.addresses.subarray(0, 7))).toEqual([0x0000, 0x0000, 0x0100, 0x01ff, 0x01fe, 0xfffc, 0xfffd]);
    expect(Array.from(bus.isWrite.subarray(0, 7))).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(cpu.pc).toBe(0x1234);
    expect(cpu.s).toBe(0xfd);
    expect(cpu.p).toBe(0x04);
    expect(cpu.state).toBe(FETCH);
    expect(cpu.kind).toBe(KIND_READ);
  });

  it('keeps A, X, Y and D through a reset', () => {
    const { bus, cpu } = boot();
    cpu.a = 0x11;
    cpu.x = 0x22;
    cpu.y = 0x33;
    cpu.p = 0x08;
    cpu.s = 0x50;
    cpu.pc = 0x0200;
    cpu.reset();
    bus.clear();
    run(cpu, 7);
    expect(cpu.a).toBe(0x11);
    expect(cpu.x).toBe(0x22);
    expect(cpu.y).toBe(0x33);
    expect(cpu.p).toBe(0x0c);
    expect(cpu.s).toBe(0x4d);
    expect(cpu.pc).toBe(0x1234);
    expect(Array.from(bus.addresses.subarray(0, 5))).toEqual([0x0200, 0x0200, 0x0150, 0x014f, 0x014e]);
  });

  it('clears the jam, the interrupt latches and the hold', () => {
    const { cpu } = boot();
    cpu.jammed = 1;
    cpu.doIrq = 1;
    cpu.doNmi = 1;
    cpu.nmiSeen = 1;
    cpu.held = 1;
    cpu.reset();
    expect(cpu.jammed).toBe(0);
    expect(cpu.doIrq).toBe(0);
    expect(cpu.doNmi).toBe(0);
    expect(cpu.nmiSeen).toBe(0);
    expect(cpu.held).toBe(0);
    expect(cpu.state).toBe(0x1001);
  });

  it('lets RDY hold any step of the reset', () => {
    const { bus, lines, cpu } = boot();
    cpu.reset();
    lines.baLow = BA_VIC;
    bus.clear();
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_HELD);
    expect(cpu.state).toBe(0x1001);
    expect(bus.count).toBe(0);
  });
});
