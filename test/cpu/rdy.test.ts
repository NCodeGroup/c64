// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { BA_VIC, IRQ_CIA1, LineState } from '../../packages/core/src/clock/lines.ts';
import type { Cpu6510 } from '../../packages/core/src/cpu/cpu.ts';
import {
  FETCH,
  KIND_HELD,
  KIND_READ,
  KIND_WRITE,
  LAST_CYCLE,
  STATE_COUNT,
  WRITE_STEP,
} from '../../packages/core/src/cpu/cpu-states.ts';
import { createCpu, RecordingBus } from './helpers.ts';
import { runPaths } from './paths.ts';

function run(cpu: Cpu6510, n: number): void {
  for (let i = 0; i < n; i++) cpu.cycle();
}

describe('RDY', () => {
  it('names in WRITE_STEP exactly the steps that write', () => {
    const wrong: string[] = [];
    const wrote = new Uint8Array(STATE_COUNT);
    const visited = new Uint8Array(0x104);
    runPaths((opcode, state, didWrite) => {
      visited[opcode] = 1;
      if (didWrite) wrote[state] = 1;
      if ((WRITE_STEP[state] === 1) !== didWrite) {
        wrong.push(`state 0x${state.toString(16)} of opcode 0x${opcode.toString(16)}: wrote ${didWrite}`);
      }
    });
    expect(wrong).toEqual([]);
    const unseen: number[] = [];
    for (let state = 0; state < STATE_COUNT; state++) {
      if (WRITE_STEP[state] === 1 && wrote[state] === 0) unseen.push(state);
    }
    expect(unseen).toEqual([]);
    const skipped: number[] = [];
    for (let opcode = 0; opcode < 0x100; opcode++) {
      if (LAST_CYCLE[opcode] !== 0 && visited[opcode] === 0) skipped.push(opcode);
    }
    expect(skipped).toEqual([]);
  });

  it('holds a read while BA is low and lets writes proceed', () => {
    const bus = new RecordingBus();
    const lines = new LineState();
    const cpu = createCpu(bus, lines);
    bus.ram.set([0x20, 0x00, 0x03], 0x0200);
    cpu.pc = 0x0200;
    cpu.s = 0xfd;
    cpu.state = FETCH;
    run(cpu, 3);
    lines.baLow = BA_VIC;
    const noted = bus.count;
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_WRITE);
    expect(bus.ram[0x01fd]).toBe(0x02);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_WRITE);
    expect(bus.ram[0x01fc]).toBe(0x02);
    for (let i = 0; i < 3; i++) {
      run(cpu, 1);
      expect(cpu.kind).toBe(KIND_HELD);
      expect(cpu.held).toBe(1);
      expect(cpu.state).toBe(0x206);
      expect(bus.count).toBe(noted + 2);
    }
    lines.baLow = 0;
    run(cpu, 1);
    expect(cpu.held).toBe(0);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0202);
    expect(cpu.pc).toBe(0x0300);
    expect(cpu.state).toBe(FETCH);
    expect(bus.count).toBe(noted + 3);
  });

  it('samples the interrupt lines in a held cycle', () => {
    const bus = new RecordingBus();
    const lines = new LineState();
    const cpu = createCpu(bus, lines);
    bus.ram[0x0200] = 0xea;
    cpu.pc = 0x0200;
    cpu.state = FETCH;
    lines.baLow = BA_VIC;
    lines.irqLine = IRQ_CIA1;
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_HELD);
    expect(cpu.irqSeen).toBe(1);
    expect(bus.count).toBe(0);
    expect(cpu.state).toBe(FETCH);
  });
});
