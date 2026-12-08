// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MAGIC } from '../../docs/lookups/opcodes.ts';
import { IRQ_CIA1, NMI_CIA2 } from '../../packages/core/src/clock/lines.ts';
import { CpuMachine, STOP_PC_LOOP, traceStart } from '../../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../../packages/core/src/headless/start-state.ts';
import type { PreparedStart } from '../../packages/core/src/headless/start-state.ts';
import { TraceWriter } from '../../packages/core/src/headless/trace-writer.ts';
import { STOP_BUDGET } from '../../packages/core/src/machine.ts';

interface StateOptions {
  vector?: number;
  inject?: { cycle: number; address: number; bytes: number[] }[];
  events?: { cycle: number; type: 'irq' | 'nmi'; asserted: boolean }[];
  cycles?: number;
  pcLoop?: boolean;
}

function prepare(options: StateOptions): PreparedStart {
  const state = {
    v: 1,
    scope: 'cpu',
    columns: ['bus', 'cpu'],
    ram: { pattern: 'blocks', period: 2, first: 0, second: 0 },
    vector: options.vector,
    inject: options.inject,
    events: options.events,
    stop: { cycles: options.cycles ?? 100, pcLoop: options.pcLoop },
  };
  return parseStartState(JSON.stringify(state), () => {
    throw new Error('no files');
  });
}

function started(options: StateOptions): CpuMachine {
  const machine = new CpuMachine(prepare(options));
  machine.powerOn();
  return machine;
}

describe('CpuMachine', () => {
  it('traces from the read of $FFFC', () => {
    const start = prepare({ vector: 512, inject: [{ cycle: 0, address: 512, bytes: [234, 76, 1, 2] }] });
    const texts: string[] = [];
    traceStart(start, 'abc', { write: (text) => texts.push(text) }, 3);
    const lines = texts.join('').split('\n');
    expect(lines[0]).toMatch(/^#ncode-c64-trace \{.*"start":"abc"\}$/);
    expect(lines.slice(1)).toEqual([
      '0 b r fffc 00 00',
      '1 b r fffd 02 00',
      '2 b s 0200 ea 00 c 0200 00 00 00 fd 34',
      '',
    ]);
  });

  it('sets the oracle magic constants', () => {
    const machine = started({});
    expect(machine.cpu.aneMagic).toBe(MAGIC.oracle);
    expect(machine.cpu.lxaMagic).toBe(MAGIC.oracle);
  });

  it('starts at cycle 0', () => {
    const machine = started({});
    expect(machine.clock.cycle).toBe(0);
  });

  it('lets an injection at cycle 0 override the vector', () => {
    const start = prepare({ vector: 512, inject: [{ cycle: 0, address: 65532, bytes: [0, 3] }] });
    const texts: string[] = [];
    traceStart(start, 'abc', { write: (text) => texts.push(text) }, 2);
    expect(texts.join('').split('\n')[2]).toBe('1 b r fffd 03 00');
  });

  it('applies an injection at its cycle', () => {
    const machine = started({ inject: [{ cycle: 10, address: 1000, bytes: [99] }] });
    machine.runPlain(10);
    expect(machine.bus.ram[1000]).toBe(0);
    machine.runPlain(1);
    expect(machine.bus.ram[1000]).toBe(99);
  });

  it('applies line events at their cycles', () => {
    const machine = started({
      events: [
        { cycle: 3, type: 'irq', asserted: true },
        { cycle: 4, type: 'nmi', asserted: true },
        { cycle: 6, type: 'irq', asserted: false },
      ],
    });
    const lines = machine.clock.lines;
    machine.runPlain(3);
    expect([lines.irqLine, lines.nmiLine]).toEqual([0, 0]);
    machine.runPlain(1);
    expect([lines.irqLine, lines.nmiLine]).toEqual([IRQ_CIA1, 0]);
    machine.runPlain(1);
    expect([lines.irqLine, lines.nmiLine]).toEqual([IRQ_CIA1, NMI_CIA2]);
    machine.runPlain(2);
    expect([lines.irqLine, lines.nmiLine]).toEqual([0, NMI_CIA2]);
  });

  const loop = [{ cycle: 0, address: 512, bytes: [76, 0, 2] }];

  it('stops runPlain on a pcLoop', () => {
    const plain = started({ vector: 512, inject: loop, pcLoop: true });
    expect(plain.runPlain(1000)).toBe(STOP_PC_LOOP);
    expect(plain.clock.cycle).toBe(5);
    expect(plain.cpu.pc).toBe(0x0200);
  });

  it('stops runTraced on a pcLoop', () => {
    const traced = started({ vector: 512, inject: loop, pcLoop: true });
    const texts: string[] = [];
    expect(traced.runTraced(1000, new TraceWriter({ write: (text) => texts.push(text) }))).toBe(STOP_PC_LOOP);
    expect(traced.clock.cycle).toBe(5);
    expect(traced.cpu.pc).toBe(0x0200);
  });

  it('reports the budget with a pcLoop on its last cycle and alone without one', () => {
    const inject = loop;
    expect(started({ vector: 512, inject, pcLoop: true }).runPlain(5)).toBe(STOP_PC_LOOP | STOP_BUDGET);
    expect(started({ vector: 512, inject }).runPlain(1000)).toBe(STOP_BUDGET);
  });

  it('does not stop runPlain on a pcLoop before the first opcode fetch', () => {
    // The RAM is zero, so the reset vector is $0000, the pc0 that power-on leaves.
    const machine = started({ inject: [{ cycle: 0, address: 0, bytes: [234, 76, 1, 0] }], pcLoop: true });
    expect(machine.runPlain(1000)).toBe(STOP_PC_LOOP);
    expect(machine.clock.cycle).toBe(7);
    expect(machine.cpu.pc).toBe(0x0001);
  });

  it('does not stop runTraced on a pcLoop before the first opcode fetch', () => {
    const machine = started({ inject: [{ cycle: 0, address: 0, bytes: [234, 76, 1, 0] }], pcLoop: true });
    expect(machine.runTraced(1000, new TraceWriter({ write: () => {} }))).toBe(STOP_PC_LOOP);
    expect(machine.clock.cycle).toBe(7);
    expect(machine.cpu.pc).toBe(0x0001);
  });

  it('runs the same with runPlain and runTraced', () => {
    const options: StateOptions = {
      vector: 512,
      inject: [
        { cycle: 0, address: 512, bytes: [88, 232, 200, 234, 76, 1, 2] },
        { cycle: 0, address: 65534, bytes: [0, 3] },
        { cycle: 0, address: 768, bytes: [230, 16, 64] },
        { cycle: 30, address: 600, bytes: [1, 2, 3] },
      ],
      events: [
        { cycle: 10, type: 'irq', asserted: true },
        { cycle: 20, type: 'irq', asserted: false },
        { cycle: 40, type: 'nmi', asserted: true },
        { cycle: 45, type: 'nmi', asserted: false },
      ],
    };
    const plain = started(options);
    const traced = started(options);
    plain.runPlain(60);
    traced.runTraced(60, new TraceWriter({ write: () => {} }));
    for (const field of ['pc', 'pc0', 'state', 'a', 'x', 'y', 's', 'p'] as const) {
      expect(traced.cpu[field]).toBe(plain.cpu[field]);
    }
    expect(traced.bus.ram).toEqual(plain.bus.ram);
    expect(plain.cpu.x).toBeGreaterThan(0);
    expect(plain.bus.ram[600]).toBe(1);
  });

  it.each([-1, 1.5, Number.NaN])('throws a RangeError for the budget %s', (budget) => {
    const machine = started({});
    expect(() => machine.runPlain(budget)).toThrow(RangeError);
    expect(() => machine.runTraced(budget, new TraceWriter({ write: () => {} }))).toThrow(RangeError);
  });

  it('has no handler for a slot but its own', () => {
    expect(() => started({}).dispatch(3, 0)).toThrow(/slot 3/);
  });

  it('traces stop.cycles lines after the header', () => {
    const texts: string[] = [];
    expect(traceStart(prepare({ cycles: 20 }), 'abc', { write: (text) => texts.push(text) })).toBe(STOP_BUDGET);
    const lines = texts.join('').split('\n');
    expect(lines.length).toBe(1 + 20 + 1);
    expect(lines[21]).toBe('');
  });
});
