// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BA_EXPANSION,
  IRQ_CIA1,
  IRQ_EXPANSION,
  LineState,
  NMI_CIA2,
  NMI_EXPANSION,
  NMI_RESTORE,
} from '../../packages/core/src/clock/lines.ts';
import type { Cpu6510 } from '../../packages/core/src/cpu/cpu.ts';
import { FETCH, KIND_FETCH, KIND_HELD, KIND_READ, OP_IRQ, OP_NMI } from '../../packages/core/src/cpu/cpu-states.ts';
import { createCpu, RecordingBus } from './helpers.ts';

/** A CPU at `at` over a `RecordingBus` whose handlers are NOPs: the IRQ vector is `$0300`, the NMI vector `$0400`. */
function boot(program: number[], at = 0x0200, p = 0) {
  const bus = new RecordingBus();
  const lines = new LineState();
  const cpu = createCpu(bus, lines);
  for (const base of [0x0300, 0x0400, 0x0500]) bus.ram.fill(0xea, base, base + 0x10);
  bus.ram[0xfffe] = 0x00;
  bus.ram[0xffff] = 0x03;
  bus.ram[0xfffa] = 0x00;
  bus.ram[0xfffb] = 0x04;
  bus.ram.set(program, at);
  cpu.pc = at;
  cpu.s = 0xfd;
  cpu.p = p;
  cpu.state = FETCH;
  return { bus, lines, cpu };
}

function run(cpu: Cpu6510, n: number): void {
  for (let i = 0; i < n; i++) cpu.cycle();
}

describe('IRQ and NMI', () => {
  it("takes an IRQ seen at the end of an instruction's second-to-last cycle", () => {
    const { bus, lines, cpu } = boot([0xad, 0x00, 0x10, 0xea, 0xea]);
    bus.ram[0x1000] = 0x01;
    run(cpu, 2);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 2);
    expect(cpu.state).toBe(FETCH);
    expect(cpu.doIrq).toBe(1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0203);
    expect(cpu.state).toBe(0x1012);
    run(cpu, 6);
    expect(cpu.pc).toBe(0x0300);
    expect(cpu.s).toBe(0xfa);
    expect(bus.ram[0x01fd]).toBe(0x02);
    expect(bus.ram[0x01fc]).toBe(0x03);
    expect(bus.ram[0x01fb]).toBe(0x20);
    expect(cpu.p & 0x04).toBe(0x04);
    expect(cpu.state).toBe(FETCH);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0300);
  });

  it('waits one instruction for an IRQ first seen in the last cycle', () => {
    const { bus, lines, cpu } = boot([0xad, 0x00, 0x10, 0xea, 0xea]);
    bus.ram[0x1000] = 0x01;
    run(cpu, 3);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 1);
    expect(cpu.doIrq).toBe(0);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0203);
    run(cpu, 1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0204);
    expect(cpu.state).toBe(0x1012);
  });

  it("lets an NMI seen in an IRQ's fourth cycle hijack it", () => {
    const { bus, lines, cpu } = boot([0xea, 0xea]);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 3);
    expect(cpu.state).toBe(0x1012);
    run(cpu, 2);
    lines.nmiLine = NMI_CIA2;
    run(cpu, 1);
    run(cpu, 3);
    expect(cpu.pc).toBe(0x0400);
    expect(cpu.addr).toBe(0xfffb);
    expect(cpu.nmiSeen).toBe(0);
    expect(bus.ram[0x01fb]).toBe(0x20);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0400);
    run(cpu, 1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0401);
  });

  it("takes an NMI seen in an IRQ's fifth cycle after the handler's first instruction", () => {
    const { lines, cpu } = boot([0xea, 0xea]);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 3);
    run(cpu, 3);
    lines.nmiLine = NMI_CIA2;
    run(cpu, 3);
    expect(cpu.pc).toBe(0x0300);
    expect(cpu.nmiSeen).toBe(1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0300);
    run(cpu, 1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0301);
    expect(cpu.state).toBe(0x1022);
  });

  it("lets an NMI seen in BRK's fourth cycle hijack it", () => {
    const { bus, lines, cpu } = boot([0x00, 0x00]);
    run(cpu, 3);
    lines.nmiLine = NMI_CIA2;
    run(cpu, 1);
    run(cpu, 3);
    expect(cpu.pc).toBe(0x0400);
    expect(bus.ram[0x01fd]).toBe(0x02);
    expect(bus.ram[0x01fc]).toBe(0x02);
    expect(bus.ram[0x01fb]).toBe(0x30);
    expect(cpu.nmiSeen).toBe(0);
  });

  it('makes no edge when a second source pulls the NMI line it already holds', () => {
    const { lines, cpu } = boot([0xea, 0xea, 0xea, 0xea, 0xea, 0xea, 0xea, 0xea]);
    lines.nmiLine = NMI_CIA2;
    run(cpu, 2);
    run(cpu, 7);
    expect(cpu.pc).toBe(0x0400);
    expect(cpu.state).toBe(FETCH);
    lines.nmiLine = NMI_CIA2 | NMI_RESTORE;
    run(cpu, 4);
    expect(cpu.pc).toBe(0x0402);
    expect(cpu.nmiSeen).toBe(0);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0402);
    lines.nmiLine = 0;
    run(cpu, 1);
    lines.nmiLine = NMI_RESTORE;
    run(cpu, 1);
    expect(cpu.nmiSeen).toBe(1);
  });
});

describe('where the poll differs', () => {
  it("delays an IRQ first seen in a taken branch's second cycle by one instruction", () => {
    const { lines, cpu } = boot([0x90, 0x00, 0xea, 0xea]);
    run(cpu, 1);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 2);
    expect(cpu.state).toBe(FETCH);
    expect(cpu.doIrq).toBe(0);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0202);
    run(cpu, 1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0203);
  });

  it("takes an IRQ seen before a taken branch's second cycle after the branch", () => {
    const { lines, cpu } = boot([0x90, 0x00, 0xea, 0xea]);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 3);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0202);
    expect(cpu.state).toBe(0x1012);
  });

  it("polls again in a page-crossing branch's fourth cycle", () => {
    const { lines, cpu } = boot([0x90, 0x01], 0x02fd);
    run(cpu, 2);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 2);
    expect(cpu.addr).toBe(0x0200);
    expect(cpu.pc).toBe(0x0300);
    expect(cpu.doIrq).toBe(1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0300);
    expect(cpu.state).toBe(0x1012);
  });

  it('lets CLI take effect one instruction late', () => {
    const { lines, cpu } = boot([0x58, 0xea, 0xea], 0x0200, 0x04);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 2);
    expect(cpu.p & 0x04).toBe(0);
    expect(cpu.doIrq).toBe(0);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0201);
    run(cpu, 1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0202);
  });

  it('lets SEI take effect one instruction late', () => {
    const { bus, lines, cpu } = boot([0x78, 0xea], 0x0200, 0);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 2);
    expect(cpu.p & 0x04).toBe(0x04);
    expect(cpu.doIrq).toBe(1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0201);
    run(cpu, 6);
    expect(bus.ram[0x01fb]).toBe(0x24);
    expect(cpu.pc).toBe(0x0300);
  });

  it("polls in PLP's last cycle before P is pulled", () => {
    const first = boot([0x28, 0xea, 0xea], 0x0200, 0x04);
    first.bus.ram[0x01fe] = 0x00;
    first.lines.irqLine = IRQ_CIA1;
    run(first.cpu, 4);
    expect(first.cpu.p).toBe(0);
    expect(first.cpu.doIrq).toBe(0);
    run(first.cpu, 1);
    expect(first.cpu.kind).toBe(KIND_FETCH);
    expect(first.cpu.addr).toBe(0x0201);

    const second = boot([0x28, 0xea, 0xea], 0x0200, 0);
    second.bus.ram[0x01fe] = 0x04;
    second.lines.irqLine = IRQ_CIA1;
    run(second.cpu, 4);
    expect(second.cpu.p).toBe(0x04);
    expect(second.cpu.doIrq).toBe(1);
    run(second.cpu, 1);
    expect(second.cpu.kind).toBe(KIND_READ);
    expect(second.cpu.addr).toBe(0x0201);
  });

  it("polls in RTI's last cycle with the I it pulled", () => {
    const { bus, lines, cpu } = boot([0x40], 0x0200, 0x04);
    cpu.s = 0xfa;
    bus.ram[0x01fb] = 0x00;
    bus.ram[0x01fc] = 0x00;
    bus.ram[0x01fd] = 0x05;
    lines.irqLine = IRQ_CIA1;
    run(cpu, 6);
    expect(cpu.pc).toBe(0x0500);
    expect(cpu.p).toBe(0);
    expect(cpu.doIrq).toBe(1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0500);
    expect(cpu.state).toBe(0x1012);
  });
});

describe('CLI and SEI in cycles RDY holds', () => {
  const IRQ_SECOND_CYCLE = (OP_IRQ << 4) | 2;
  const NMI_SECOND_CYCLE = (OP_NMI << 4) | 2;

  it('takes a pending IRQ right after a CLI that RDY held', () => {
    const { bus, lines, cpu } = boot([0x58, 0xea, 0xea], 0x0200, 0x04);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 1);
    lines.baLow = BA_EXPANSION;
    run(cpu, 2);
    lines.baLow = 0;
    run(cpu, 2);
    expect(cpu.state).toBe(IRQ_SECOND_CYCLE);
    expect(cpu.addr).toBe(0x0201);
    run(cpu, 6);
    expect(bus.ram[0x01fc]).toBe(0x01);
    expect(bus.ram[0x01fb]).toBe(0x20);
    expect(cpu.pc).toBe(0x0300);
  });

  it('takes no IRQ after a SEI that first saw it in a held cycle', () => {
    const { lines, cpu } = boot([0x78, 0xea, 0xea]);
    run(cpu, 1);
    lines.baLow = BA_EXPANSION;
    lines.irqLine = IRQ_CIA1;
    run(cpu, 2);
    lines.baLow = 0;
    run(cpu, 2);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0201);
    expect(cpu.p & 0x04).toBe(0x04);
  });

  it('takes an IRQ seen before the hold after a SEI that RDY held', () => {
    const { bus, lines, cpu } = boot([0x78, 0xea, 0xea]);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 1);
    lines.baLow = BA_EXPANSION;
    run(cpu, 2);
    lines.baLow = 0;
    run(cpu, 2);
    expect(cpu.state).toBe(IRQ_SECOND_CYCLE);
    expect(cpu.addr).toBe(0x0201);
    run(cpu, 6);
    expect(bus.ram[0x01fb]).toBe(0x24);
    expect(cpu.pc).toBe(0x0300);
  });

  it('takes an NMI first seen in a held cycle after a SEI that RDY held', () => {
    const { lines, cpu } = boot([0x78, 0xea, 0xea]);
    run(cpu, 1);
    lines.baLow = BA_EXPANSION;
    lines.nmiLine = NMI_CIA2;
    run(cpu, 2);
    lines.baLow = 0;
    run(cpu, 2);
    expect(cpu.state).toBe(NMI_SECOND_CYCLE);
    expect(cpu.addr).toBe(0x0201);
  });
});

describe('the sample after a later step of the cycle', () => {
  it('lets a poll see an IRQ pulled after the CPU step of the cycle before', () => {
    const { bus, lines, cpu } = boot([0xad, 0x00, 0x10, 0xea, 0xea]);
    bus.ram[0x1000] = 0x01;
    run(cpu, 3);
    lines.irqLine = IRQ_EXPANSION;
    cpu.sampleLines();
    expect(cpu.irqSeen).toBe(1);
    run(cpu, 1);
    expect(cpu.state).toBe(FETCH);
    expect(cpu.doIrq).toBe(1);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_READ);
    expect(cpu.addr).toBe(0x0203);
    expect(cpu.state).toBe(0x1012);
    run(cpu, 6);
    expect(cpu.pc).toBe(0x0300);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0300);
  });

  it('hides an IRQ released after the CPU step of the cycle before from the poll', () => {
    const { bus, lines, cpu } = boot([0xad, 0x00, 0x10, 0xea, 0xea]);
    bus.ram[0x1000] = 0x01;
    lines.irqLine = IRQ_EXPANSION;
    run(cpu, 3);
    expect(cpu.irqSeen).toBe(1);
    lines.irqLine = 0;
    cpu.sampleLines();
    expect(cpu.irqSeen).toBe(0);
    run(cpu, 1);
    expect(cpu.state).toBe(FETCH);
    expect(cpu.doIrq).toBe(0);
    run(cpu, 1);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0203);
  });

  it('latches an NMI edge once and lets the next poll see it', () => {
    const { bus, lines, cpu } = boot([0xad, 0x00, 0x10, 0xea, 0xea]);
    bus.ram[0x1000] = 0x01;
    run(cpu, 3);
    lines.nmiLine = NMI_EXPANSION;
    cpu.sampleLines();
    expect(cpu.nmiSeen).toBe(1);
    expect(cpu.nmiLevel).toBe(1);
    run(cpu, 1);
    expect(cpu.doNmi).toBe(1);
    run(cpu, 7);
    expect(cpu.pc).toBe(0x0400);
    expect(cpu.nmiSeen).toBe(0);
    cpu.sampleLines();
    expect(cpu.nmiSeen).toBe(0);
    expect(cpu.nmiLevel).toBe(1);
  });

  it('makes a new NMI edge after a release it sampled', () => {
    const { lines, cpu } = boot([0xea, 0xea, 0xea]);
    lines.nmiLine = NMI_EXPANSION;
    run(cpu, 1);
    cpu.nmiSeen = 0;
    lines.nmiLine = 0;
    cpu.sampleLines();
    expect(cpu.nmiLevel).toBe(0);
    expect(cpu.nmiSeen).toBe(0);
    lines.nmiLine = NMI_EXPANSION;
    cpu.sampleLines();
    expect(cpu.nmiSeen).toBe(1);
  });

  it("lets an NMI it finds in an IRQ's fourth cycle hijack the IRQ", () => {
    const { bus, lines, cpu } = boot([0xea, 0xea]);
    lines.irqLine = IRQ_CIA1;
    run(cpu, 3);
    expect(cpu.state).toBe(0x1012);
    run(cpu, 3);
    lines.nmiLine = NMI_EXPANSION;
    cpu.sampleLines();
    run(cpu, 3);
    expect(cpu.pc).toBe(0x0400);
    expect(cpu.addr).toBe(0xfffb);
    expect(cpu.nmiSeen).toBe(0);
    expect(bus.ram[0x01fb]).toBe(0x20);
  });

  it('takes the sample the end of a cycle takes', () => {
    for (const nmiLevel of [0, 1]) {
      for (const nmiSeen of [0, 1]) {
        for (const nmiLine of [0, NMI_EXPANSION]) {
          for (const irqLine of [0, IRQ_EXPANSION]) {
            const cycled = boot([0xea]);
            const sampled = boot([0xea]);
            for (const { lines, cpu } of [cycled, sampled]) {
              lines.baLow = BA_EXPANSION;
              lines.nmiLine = nmiLine;
              lines.irqLine = irqLine;
              cpu.nmiLevel = nmiLevel;
              cpu.nmiSeen = nmiSeen;
            }
            cycled.cpu.cycle();
            sampled.cpu.sampleLines();
            expect(cycled.cpu.kind).toBe(KIND_HELD);
            expect([sampled.cpu.nmiSeen, sampled.cpu.nmiLevel, sampled.cpu.irqSeen]).toEqual([
              cycled.cpu.nmiSeen,
              cycled.cpu.nmiLevel,
              cycled.cpu.irqSeen,
            ]);
          }
        }
      }
    }
  });
});
