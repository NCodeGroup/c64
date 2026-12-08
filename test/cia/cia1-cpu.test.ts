// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BASIC_SIZE,
  C64Bus,
  CHARGEN_SIZE,
  CIA1_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  Cia1,
  Clock,
  CPU_FOURCC,
  CPU_SIZE,
  CPU_VERSION,
  Cpu6510,
  createBlock,
  FETCH,
  IRQ_CIA1,
  KERNAL_SIZE,
  MEM_FOURCC,
  MEM_SIZE,
  MEM_VERSION,
  VIC_FOURCC,
  VIC_SIZE,
  VIC_VERSION,
  Vic,
} from '../../packages/core/src/index.ts';

const PROGRAM = [
  0xa9, 0x05, 0x8d, 0x04, 0xdc, 0xa9, 0x00, 0x8d, 0x05, 0xdc, 0xa9, 0x81, 0x8d, 0x0d, 0xdc, 0xa9, 0x01, 0x8d, 0x0e,
  0xdc, 0x58, 0x4c, 0x15, 0xc1,
];
const HANDLER = [0xad, 0x0d, 0xdc, 0x85, 0x02, 0x4c, 0x05, 0xc0];

describe('CIA 1 beside Cpu6510, C64Bus and Vic', () => {
  it('takes the timer A interrupt on the CPU through the IRQ vector', () => {
    const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), {
      dispatch(): void {
        throw new Error('no event is due');
      },
    });
    const bus = new C64Bus(createBlock(MEM_FOURCC, MEM_VERSION, MEM_SIZE), clock);
    const vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), clock.lines, bus);
    bus.attachVic(vic);
    const cia1 = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock);
    bus.attachCia1(cia1);
    const kernal = new Uint8Array(KERNAL_SIZE);
    kernal[0x1ffe] = 0x00;
    kernal[0x1fff] = 0xc0;
    bus.setRoms(new Uint8Array(BASIC_SIZE), kernal, new Uint8Array(CHARGEN_SIZE));
    const cpu = new Cpu6510(bus, clock.lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
    cpu.pc = 0xc100;
    cpu.s = 0xff;
    cpu.p = 0x04;
    cpu.state = FETCH;
    bus.ram.set(PROGRAM, 0xc100);
    bus.ram.set(HANDLER, 0xc000);

    let steps = 0;
    while (!(cpu.pc === 0xc005 && cpu.state === FETCH)) {
      cia1.cycle();
      vic.cycle();
      cpu.cycle();
      clock.cycle++;
      steps++;
      if (steps > 200) throw new Error('the handler did not finish in 200 cycles');
    }

    expect(bus.ram[0x02]).toBe(0x81);
    expect(bus.ram[0x1fe]).toBe(0x15);
    expect(bus.ram[0x1ff]).toBe(0xc1);
    expect(bus.ram[0x1fd]! & 0x10).toBe(0);
    expect(clock.lines.irqLine & IRQ_CIA1).toBe(0);
  });
});
