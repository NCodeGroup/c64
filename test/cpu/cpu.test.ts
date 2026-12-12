// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MAGIC } from '../../docs/lookups/opcodes.ts';
import { FlatBus } from '../../packages/core/src/cpu/bus.ts';
import { ANE_MAGIC_DEFAULT, Cpu6510, LXA_MAGIC_DEFAULT } from '../../packages/core/src/cpu/cpu.ts';
import { FETCH, KIND_FETCH, KIND_HELD, KIND_JAM, VALID_STEP } from '../../packages/core/src/cpu/cpu-states.ts';
import { BA_VIC, IRQ_CIA1, LineState, NMI_CIA2, NMI_RESTORE } from '../../packages/core/src/clock/lines.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  BLOCK_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  CPU_A,
  CPU_AD,
  CPU_ADDR,
  CPU_CROSS,
  CPU_D,
  CPU_DATA,
  CPU_DO_IRQ,
  CPU_DO_NMI,
  CPU_FOURCC,
  CPU_HELD,
  CPU_IRQ_SEEN,
  CPU_JAMMED,
  CPU_KIND,
  CPU_NMI_LEVEL,
  CPU_NMI_SEEN,
  CPU_P,
  CPU_PC,
  CPU_PC0,
  CPU_PTR,
  CPU_S,
  CPU_SIZE,
  CPU_STATE,
  CPU_VERSION,
  CPU_X,
  CPU_Y,
} from '../../packages/core/src/state/layout.ts';

const FIELDS = [
  'pc',
  'pc0',
  'state',
  'ad',
  'addr',
  'a',
  'x',
  'y',
  's',
  'p',
  'd',
  'ptr',
  'cross',
  'irqSeen',
  'nmiSeen',
  'nmiLevel',
  'doIrq',
  'doNmi',
  'held',
  'jammed',
  'kind',
  'data',
] as const;

type Field = (typeof FIELDS)[number];

// Each field's offset in the block and whether it is a Uint16 (true) or a Uint8.
const OFFSETS: Record<Field, [number, boolean]> = {
  pc: [CPU_PC, true],
  pc0: [CPU_PC0, true],
  state: [CPU_STATE, true],
  ad: [CPU_AD, true],
  addr: [CPU_ADDR, true],
  a: [CPU_A, false],
  x: [CPU_X, false],
  y: [CPU_Y, false],
  s: [CPU_S, false],
  p: [CPU_P, false],
  d: [CPU_D, false],
  ptr: [CPU_PTR, false],
  cross: [CPU_CROSS, false],
  irqSeen: [CPU_IRQ_SEEN, false],
  nmiSeen: [CPU_NMI_SEEN, false],
  nmiLevel: [CPU_NMI_LEVEL, false],
  doIrq: [CPU_DO_IRQ, false],
  doNmi: [CPU_DO_NMI, false],
  held: [CPU_HELD, false],
  jammed: [CPU_JAMMED, false],
  kind: [CPU_KIND, false],
  data: [CPU_DATA, false],
};

const FLAGS: Field[] = ['cross', 'irqSeen', 'nmiSeen', 'nmiLevel', 'doIrq', 'doNmi', 'held', 'jammed'];

function newCpu(): { cpu: Cpu6510; bus: FlatBus; lines: LineState } {
  const bus = new FlatBus();
  const lines = new LineState();
  const cpu = new Cpu6510(bus, lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
  return { cpu, bus, lines };
}

function setAll(cpu: Cpu6510): void {
  cpu.pc = 0x1234;
  cpu.pc0 = 0x1233;
  cpu.state = VALID_STEP.lastIndexOf(1);
  cpu.ad = 0xbeef;
  cpu.addr = 0xcafe;
  cpu.a = 0x11;
  cpu.x = 0x22;
  cpu.y = 0x33;
  cpu.s = 0x44;
  cpu.p = 0xcf;
  cpu.d = 0x55;
  cpu.ptr = 0x66;
  cpu.cross = 1;
  cpu.irqSeen = 1;
  cpu.nmiSeen = 1;
  cpu.nmiLevel = 1;
  cpu.doIrq = 1;
  cpu.doNmi = 1;
  cpu.held = 1;
  cpu.jammed = 1;
  cpu.kind = KIND_JAM;
  cpu.data = 0x77;
}

function poke(cpu: Cpu6510, offset: number, wide: boolean, value: number): void {
  if (wide) {
    new Uint16Array(cpu.block)[offset / 2] = value;
  } else {
    new Uint8Array(cpu.block)[offset] = value;
  }
}

describe('Cpu6510 frame', () => {
  it('restores every field through flush, a copy of the block and adopt', () => {
    const a = newCpu().cpu;
    setAll(a);
    a.flush();
    const b = newCpu().cpu;
    new Uint8Array(b.block).set(new Uint8Array(a.block));
    b.adopt();
    for (const field of FIELDS) {
      expect(b[field], field).toBe(a[field]);
    }
  });

  it('writes each field at its offset in the CPU block', () => {
    const { cpu } = newCpu();
    setAll(cpu);
    cpu.flush();
    const u16 = new Uint16Array(cpu.block);
    const u8 = new Uint8Array(cpu.block);
    for (const field of FIELDS) {
      const [offset, wide] = OFFSETS[field];
      const stored = wide ? u16[offset / 2] : u8[offset];
      expect(stored, field).toBe(cpu[field]);
    }
  });

  it('refuses a state no instruction reaches and changes no field', () => {
    const { cpu } = newCpu();
    cpu.pc = 0x4321;
    for (const state of [0x0a1, 0x1040, 0xffff]) {
      poke(cpu, CPU_STATE, true, state);
      expect(() => cpu.adopt(), `state ${state}`).toThrow(/state/);
      expect(cpu.pc).toBe(0x4321);
    }
  });

  it('refuses a kind above KIND_JAM', () => {
    const { cpu } = newCpu();
    cpu.pc = 0x4321;
    poke(cpu, CPU_KIND, false, KIND_JAM + 1);
    expect(() => cpu.adopt()).toThrow(/kind/);
    expect(cpu.pc).toBe(0x4321);
  });

  it('refuses a block of another FourCC, version or size', () => {
    const bus = new FlatBus();
    const lines = new LineState();
    expect(() => new Cpu6510(bus, lines, createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE))).toThrow();
    expect(() => new Cpu6510(bus, lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE + 8))).toThrow();
    const { cpu } = newCpu();
    new Uint16Array(cpu.block)[BLOCK_VERSION / 2] = 2;
    expect(() => cpu.adopt()).toThrow();
  });

  it("keeps P's bits 4 and 5 clear and each latch to one bit", () => {
    const { cpu } = newCpu();
    poke(cpu, CPU_P, false, 0xff);
    for (const field of FLAGS) {
      const [offset] = OFFSETS[field];
      poke(cpu, offset, false, 0xff);
    }
    cpu.adopt();
    expect(cpu.p).toBe(0xcf);
    for (const field of FLAGS) {
      expect(cpu[field], field).toBe(1);
    }
  });

  it('sets the magic constants to its two defaults, which are those of MAGIC', () => {
    const { cpu } = newCpu();
    expect(cpu.aneMagic).toBe(ANE_MAGIC_DEFAULT);
    expect(cpu.lxaMagic).toBe(LXA_MAGIC_DEFAULT);
    expect(ANE_MAGIC_DEFAULT).toBe(MAGIC.aneDefault);
    expect(LXA_MAGIC_DEFAULT).toBe(MAGIC.lxaDefault);
  });

  it('fetches an opcode in its first cycle', () => {
    const { cpu, bus } = newCpu();
    bus.ram[0x0200] = 0xea;
    cpu.pc = 0x0200;
    cpu.cycle();
    expect(cpu.pc0).toBe(0x0200);
    expect(cpu.pc).toBe(0x0201);
    expect(cpu.state).toBe(0xea2);
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.addr).toBe(0x0200);
    expect(cpu.data).toBe(0xea);
  });

  it('holds a reading step while BA is low', () => {
    const { cpu, lines } = newCpu();
    cpu.pc = 0x0200;
    lines.baLow = BA_VIC;
    cpu.cycle();
    expect(cpu.kind).toBe(KIND_HELD);
    expect(cpu.held).toBe(1);
    expect(cpu.state).toBe(FETCH);
    expect(cpu.pc).toBe(0x0200);
    lines.baLow = 0;
    cpu.cycle();
    expect(cpu.kind).toBe(KIND_FETCH);
    expect(cpu.held).toBe(0);
  });

  it('samples the lines at the end of every cycle, a held one included', () => {
    const { cpu, lines } = newCpu();
    lines.baLow = BA_VIC;
    lines.irqLine = IRQ_CIA1;
    lines.nmiLine = NMI_CIA2;
    cpu.cycle();
    expect(cpu.irqSeen).toBe(1);
    expect(cpu.nmiSeen).toBe(1);
    expect(cpu.nmiLevel).toBe(1);
    cpu.nmiSeen = 0;
    cpu.cycle();
    expect(cpu.nmiSeen).toBe(0);
    lines.nmiLine = 0;
    cpu.cycle();
    expect(cpu.nmiLevel).toBe(0);
    lines.nmiLine = NMI_RESTORE;
    cpu.cycle();
    expect(cpu.nmiSeen).toBe(1);
    lines.irqLine = 0;
    cpu.cycle();
    expect(cpu.irqSeen).toBe(0);
  });

  it('throws on a state that is no step', () => {
    const { cpu } = newCpu();
    cpu.state = 0x0a1;
    expect(() => cpu.cycle()).toThrow(/0xa1/);
  });
});
