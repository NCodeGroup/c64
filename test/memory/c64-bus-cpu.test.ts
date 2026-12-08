// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BASIC_SIZE,
  C64Bus,
  CHARGEN_SIZE,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  Clock,
  CPU_FOURCC,
  CPU_SIZE,
  CPU_VERSION,
  Cpu6510,
  createBlock,
  FETCH,
  KERNAL_SIZE,
  KIND_FETCH,
  KIND_READ,
  KIND_WRITE,
  MEM_FOURCC,
  MEM_SIZE,
  MEM_VERSION,
  VIC_FOURCC,
  VIC_SIZE,
  VIC_VERSION,
  Vic,
} from '../../packages/core/src/index.ts';

interface Sample {
  kind: number;
  addr: number;
  data: number;
  lastPhi1: number;
}

describe('C64Bus beside Cpu6510 and Vic', () => {
  it('banks BASIC out from the access after the write to $01, and writes the last VIC byte under the port', () => {
    const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), {
      dispatch(): void {
        throw new Error('no event is due');
      },
    });
    const bus = new C64Bus(createBlock(MEM_FOURCC, MEM_VERSION, MEM_SIZE), clock);
    const vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), clock.lines, bus);
    bus.attachVic(vic);
    bus.setRoms(new Uint8Array(BASIC_SIZE).fill(0xbb), new Uint8Array(KERNAL_SIZE), new Uint8Array(CHARGEN_SIZE));
    const cpu = new Cpu6510(bus, clock.lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
    cpu.pc = 0x9ff0;
    cpu.s = 0xfd;
    cpu.p = 0;
    cpu.state = FETCH;

    const program = [0xa9, 0x2f, 0x85, 0x00, 0xad, 0x00, 0xa0, 0xa2, 0x36, 0xea, 0xea, 0xea, 0xea, 0xea, 0x86, 0x01];
    bus.ram.set(program, 0x9ff0);
    bus.ram[0xa000] = 0xa0;
    bus.ram[0xa001] = 0x42;

    const records: Sample[] = [];
    let steps = 0;
    while (!(cpu.pc === 0xa002 && cpu.state === FETCH)) {
      vic.cycle();
      cpu.cycle();
      records.push({ kind: cpu.kind, addr: cpu.addr, data: cpu.data, lastPhi1: vic.lastPhi1 });
      steps++;
      if (steps > 100) throw new Error('the program did not finish in 100 steps');
    }

    const basicRead = records.find((r) => r.kind === KIND_READ && r.addr === 0xa000)!;
    expect(basicRead.data).toBe(0xbb);

    const writeOne = records.findIndex((r) => r.kind === KIND_WRITE && r.addr === 0x0001);
    const writeZero = records.findIndex((r) => r.kind === KIND_WRITE && r.addr === 0x0000);
    expect(writeOne).toBeGreaterThanOrEqual(0);
    expect(writeZero).toBeGreaterThanOrEqual(0);
    const after = records[writeOne + 1]!;
    expect(after.kind).toBe(KIND_FETCH);
    expect(after.addr).toBe(0xa000);
    expect(after.data).toBe(0xa0);

    expect(bus.ram[1]).toBe(records[writeOne]!.lastPhi1);
    expect(bus.ram[0]).toBe(records[writeZero]!.lastPhi1);
    expect([cpu.a, cpu.x, cpu.y]).toEqual([0xbb, 0x36, 0x42]);
    expect([bus.read(0), bus.read(1)]).toEqual([0x2f, 0x36]);
  });
});
