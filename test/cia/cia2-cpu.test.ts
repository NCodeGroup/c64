// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BASIC_SIZE,
  C64Bus,
  CHARGEN_SIZE,
  CIA2_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  Cia2,
  Clock,
  CPU_FOURCC,
  CPU_SIZE,
  CPU_VERSION,
  Cpu6510,
  createBlock,
  FETCH,
  KERNAL_SIZE,
  MEM_FOURCC,
  MEM_SIZE,
  MEM_VERSION,
  NMI_CIA2,
  NMI_RESTORE,
  VIC_FOURCC,
  VIC_SIZE,
  VIC_VERSION,
  Vic,
} from '../../packages/core/src/index.ts';

const PROGRAM = [
  0xa9, 0x05, 0x8d, 0x04, 0xdd, 0xa9, 0x00, 0x8d, 0x05, 0xdd, 0xa9, 0x81, 0x8d, 0x0d, 0xdd, 0xa9, 0x01, 0x8d, 0x0e,
  0xdd, 0x4c, 0x14, 0xc1,
];
const HANDLER = [0xad, 0x0d, 0xdd, 0x85, 0x02, 0x4c, 0x05, 0xc0];

interface Rig {
  bus: C64Bus;
  clock: Clock;
  vic: Vic;
  cia2: Cia2;
  cpu: Cpu6510;
}

function createRig(): Rig {
  const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), {
    dispatch(): void {
      throw new Error('no event is due');
    },
  });
  const bus = new C64Bus(createBlock(MEM_FOURCC, MEM_VERSION, MEM_SIZE), clock);
  const vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), clock.lines, bus);
  bus.attachVic(vic);
  const cia2 = new Cia2(createBlock(CIA2_FOURCC, CIA_VERSION, CIA_SIZE), clock, bus);
  bus.attachCia2(cia2);
  const kernal = new Uint8Array(KERNAL_SIZE);
  kernal[0x1ffa] = 0x00;
  kernal[0x1ffb] = 0xc0;
  bus.setRoms(new Uint8Array(BASIC_SIZE), kernal, new Uint8Array(CHARGEN_SIZE));
  const cpu = new Cpu6510(bus, clock.lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
  cpu.pc = 0xc100;
  cpu.s = 0xff;
  cpu.p = 0x04;
  cpu.state = FETCH;
  bus.ram.set(PROGRAM, 0xc100);
  bus.ram.set(HANDLER, 0xc000);
  bus.ram[0x02] = 0;
  return { bus, clock, vic, cia2, cpu };
}

/** One master cycle in the loop's order (ADR-1022). */
function step(rig: Rig): void {
  rig.cia2.cycle();
  rig.vic.cycle();
  rig.cpu.cycle();
  rig.clock.cycle++;
}

describe('CIA 2 beside Cpu6510, C64Bus and Vic', () => {
  it('takes the timer A interrupt on the CPU through the NMI vector, with I set', () => {
    const rig = createRig();
    const { bus, clock, cpu } = rig;
    let steps = 0;
    while (!(cpu.pc === 0xc005 && cpu.state === FETCH)) {
      step(rig);
      steps++;
      if (steps > 200) throw new Error('the handler did not finish in 200 cycles');
    }

    expect(bus.ram[0x02]).toBe(0x81);
    expect(bus.ram[0x1fe]).toBe(0x14);
    expect(bus.ram[0x1ff]).toBe(0xc1);
    expect(bus.ram[0x1fd]! & 0x10).toBe(0);
    expect(clock.lines.nmiLine & NMI_CIA2).toBe(0);
  });

  it('takes no NMI when CIA 2 pulls the line while RESTORE, set by the test, holds it', () => {
    const rig = createRig();
    const { bus, clock, cpu } = rig;
    clock.lines.nmiLine = NMI_RESTORE;
    cpu.nmiLevel = 1;
    for (let i = 0; i < 200; i++) step(rig);

    expect(clock.lines.nmiLine).toBe(NMI_RESTORE | NMI_CIA2);
    expect(cpu.nmiSeen).toBe(0);
    expect(bus.ram[0x02]).toBe(0);
    expect(cpu.pc).toBeGreaterThanOrEqual(0xc114);
    expect(cpu.pc).toBeLessThanOrEqual(0xc116);
  });
});
