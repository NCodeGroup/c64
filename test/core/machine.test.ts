// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { TOD_POWER_PHASE } from '../../packages/core/src/cia/cia.ts';
import { C64TraceWriter } from '../../packages/core/src/headless/c64-trace-writer.ts';
import type { Bus, EventHandler, Machine, RomSet } from '../../packages/core/src/index.ts';
import { BUS_IDLE } from '../../packages/core/src/vic/vic.ts';
import {
  BASIC_SIZE,
  C64Machine,
  CHARGEN_SIZE,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  Clock,
  CPU_SIZE,
  createBlock,
  DEBUG_CART_ADDRESS,
  FlatBus,
  INP_WORD_COUNT,
  INPUT_KEYS_LO,
  INPUT_SPECIAL,
  Input,
  KERNAL_SIZE,
  LineState,
  NMI_RESTORE,
  NO_DEBUG_EXIT,
  SLOT_COUNT,
  SLOT_INJECT,
  SLOT_INPUT_LATCH,
  SLOT_TOD1,
  SLOT_TOD2,
  SPECIAL_RESTORE,
  STOP_AUDIO,
  STOP_BREAKPOINT,
  STOP_BUDGET,
  STOP_DEBUG_CART,
  STOP_FRAME,
  STOP_JAM,
} from '../../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { CYCLES_PER_FRAME, machineOn } from '../machine-helpers.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';

const JAM = 0x02; // a JAM opcode (docs/lookups/opcodes.ts)
const PROGRAM = 0x1000;
// LDA #$1B; STA $D011; JMP $1005: switches the display on with YSCROLL 3, then loops on its own JMP.
const DISPLAY_PROGRAM = Uint8Array.of(0xa9, 0x1b, 0x8d, 0x11, 0xd0, 0x4c, 0x05, 0x10);
// With YSCROLL 3 the first bad line is raster line $33, and BA is low from its cycle 12 to its cycle 54
// (docs/references/vic-ii-bauer.md, sections 3.5 and 3.6.3). The counter's cycle 0 is cycle 1 of line 0
// (docs/designs/vic-ii.md, section 12), and a line of the 6569 has 63 cycles.
const BAD_LINE = 0x33;
const CYCLES_PER_LINE = 63;
const BA_FIRST = BAD_LINE * CYCLES_PER_LINE + 11;
const BA_LAST = BAD_LINE * CYCLES_PER_LINE + 53;
// LDA #$2A; STA $D7FF; JMP $1005: writes $2A to the debug cartridge, then loops on its own JMP.
const DEBUG_PROGRAM = Uint8Array.of(0xa9, 0x2a, 0x8d, 0xff, 0xd7, 0x4c, 0x05, 0x10);

class Probe extends C64Machine {
  readonly fired: number[][] = [];
  stopOn = -1;
  override dispatch(slot: number, cycle: number): void {
    this.fired.push([slot, cycle, this.clock.cycle]);
    if (slot === this.stopOn) this.stop |= STOP_AUDIO;
  }
}

/** ROM images of zeros, with the KERNAL's reset vector at `$FFFC` pointing to `vector` and its first byte `first`. */
function roms(vector: number, first = 0): RomSet {
  const kernal = new Uint8Array(KERNAL_SIZE);
  kernal[0] = first;
  kernal[KERNAL_SIZE - 4] = vector & 0xff;
  kernal[KERNAL_SIZE - 3] = vector >> 8;
  return { basic: new Uint8Array(BASIC_SIZE), kernal, chargen: new Uint8Array(CHARGEN_SIZE) };
}

/** A machine past its first cycle, which moves the VIC-II from the end of the power-on frame to line 0. */
function started<T extends C64Machine>(machine: T): T {
  expect(machine.run(1)).toBe(STOP_FRAME | STOP_BUDGET);
  return machine;
}

describe('C64Machine', () => {
  it('starts at cycle 0 and run(0) spends the budget at once', () => {
    const m = new C64Machine();
    expect(m.cycle).toBe(0);
    expect(m.run(0)).toBe(STOP_BUDGET);
    expect(m.cycle).toBe(0);
  });

  it('powers the VIC-II on at the end of a frame, so the first cycle completes it', () => {
    const m = new C64Machine();
    expect([m.vic.raster, m.vic.line, m.vic.lineCycle]).toEqual([312, 311, 63]);
    expect(m.run(1000)).toBe(STOP_FRAME);
    expect(m.cycle).toBe(1);
    expect([m.vic.line, m.vic.lineCycle]).toEqual([0, 1]);
  });

  it('stops with the frame-complete bit when the VIC-II moves to line 0', () => {
    const m = started(new C64Machine());
    expect(m.run(100_000)).toBe(STOP_FRAME);
    expect(m.cycle).toBe(1 + CYCLES_PER_FRAME);
    expect([m.vic.line, m.vic.lineCycle]).toEqual([0, 1]);
  });

  it('runs the budget and continues from where it stopped', () => {
    const m = started(new C64Machine());
    expect(m.run(1000)).toBe(STOP_BUDGET);
    expect(m.cycle).toBe(1001);
    m.run(5);
    expect(m.cycle).toBe(1006);
  });

  it('fires an event in its cycle, before the increment', () => {
    const m = started(new Probe());
    m.clock.schedule(SLOT_INJECT, 10);
    m.run(20);
    expect(m.fired).toEqual([[7, 10, 10]]);
    expect(m.cycle).toBe(21);
  });

  it('fires slots in ascending order through the loop', () => {
    const m = started(new Probe());
    m.clock.schedule(11, 3);
    m.clock.schedule(2, 3);
    m.clock.schedule(6, 3);
    m.run(4);
    expect(m.fired.map((f) => f[0])).toEqual([2, 6, 11]);
    expect(m.fired.map((f) => f[1])).toEqual([3, 3, 3]);
  });

  it('fires an event scheduled at a completed cycle in the next cycle run', () => {
    const m = started(new Probe());
    m.run(10);
    m.clock.schedule(1, 4);
    m.run(1);
    expect(m.fired).toEqual([[1, 11, 11]]);
  });

  it('stops after the cycle in which a handler asks', () => {
    const m = started(new Probe());
    m.stopOn = 0;
    m.clock.schedule(0, 4);
    m.clock.schedule(1, 50);
    expect(m.run(100)).toBe(STOP_AUDIO);
    expect(m.cycle).toBe(5);
    expect(m.clock.due[1]).toBe(50);
    expect(m.run(1)).toBe(STOP_BUDGET);
    expect(m.cycle).toBe(6);
  });

  it('returns both bits for a stop on the budget\u2019s last cycle', () => {
    const m = started(new Probe());
    m.stopOn = 0;
    m.clock.schedule(0, 4);
    expect(m.run(4)).toBe(STOP_AUDIO | STOP_BUDGET);
  });

  it('throws for a scheduled slot nobody handles', () => {
    const m = new C64Machine();
    m.clock.schedule(12, 0);
    expect(() => m.run(1)).toThrow(/slot 12/);
  });

  it('rejects a budget that is not a cycle count', () => {
    const m = new C64Machine();
    expect(() => m.run(-1)).toThrow(RangeError);
    expect(() => m.run(1.5)).toThrow(RangeError);
    expect(() => m.run(Number.NaN)).toThrow(RangeError);
    expect(() => m.runTraced(-1, new C64TraceWriter({ write: () => {} }))).toThrow(RangeError);
  });

  it("powers on to cycle 0 with nothing scheduled but both CIAs' first pulse of the mains", () => {
    const m = started(new C64Machine());
    m.run(7);
    m.clock.schedule(SLOT_INJECT, 50);
    m.powerOn();
    expect(m.cycle).toBe(0);
    const due = [...m.clock.due].map((cycle, slot) => (cycle === Number.POSITIVE_INFINITY ? -1 : slot));
    expect(due.filter((slot) => slot >= 0)).toEqual([SLOT_TOD1, SLOT_TOD2]);
    expect(m.clock.nextDue).toBe(TOD_POWER_PHASE);
  });

  it('keeps the counter, the scheduled events and the VIC-II through a reset, and restarts the CPU', () => {
    const m = started(new C64Machine());
    m.run(7);
    m.clock.schedule(SLOT_INJECT, 50);
    const vic = [m.vic.raster, m.vic.line, m.vic.lineCycle];
    m.reset();
    expect(m.cycle).toBe(8);
    expect(m.clock.due[SLOT_INJECT]).toBe(50);
    expect([m.vic.raster, m.vic.line, m.vic.lineCycle]).toEqual(vic);
    expect(m.cpu.ad).toBe(0xfffc);
  });

  it('powers on with the reset read of $FFFC in cycle 0, where the VIC-II takes its first step', () => {
    const m = new C64Machine();
    expect(m.cycle).toBe(0);
    m.runPlain(1);
    expect(m.cpu.addr).toBe(0xfffc);
    expect(m.vic.lineCycle).toBe(1);
    expect(m.vic.raster).toBe(312);
  });

  it('powers on with the processor port\u2019s data register at $FF and zeroes it in a reset', () => {
    const m = new C64Machine();
    expect(m.bus.data).toBe(0xff);
    expect(m.bus.read(0x0001)).toBe(0x17);
    m.reset();
    expect(m.bus.data).toBe(0);
  });

  it('latches the input block at the next cycle and holds RESTORE on bit 1 of the NMI line', () => {
    const m = started(new C64Machine());
    m.run(2);
    const words = new Int32Array(INP_WORD_COUNT);
    words[INPUT_KEYS_LO] = 0x20;
    words[INPUT_SPECIAL] = SPECIAL_RESTORE;
    m.setInput(words);
    expect(m.clock.due[SLOT_INPUT_LATCH]).toBe(3);
    expect(m.clock.lines.nmiLine).toBe(0);
    m.run(1);
    expect(m.input.words[INPUT_KEYS_LO]).toBe(0x20);
    expect(m.clock.lines.nmiLine).toBe(NMI_RESTORE);
    m.setInput(new Int32Array(INP_WORD_COUNT));
    m.run(1);
    expect(m.clock.lines.nmiLine).toBe(0);
    expect(m.cycle).toBe(5);
  });

  it('powers on with no input latched', () => {
    const m = new C64Machine();
    const words = new Int32Array(INP_WORD_COUNT);
    words[INPUT_KEYS_LO] = 0x20;
    words[INPUT_SPECIAL] = SPECIAL_RESTORE;
    m.setInput(words);
    m.run(1);
    m.powerOn();
    expect([...m.input.words]).toEqual(new Array(INP_WORD_COUNT).fill(0));
    expect(m.clock.lines.nmiLine).toBe(0);
    expect(m.input).toBeInstanceOf(Input);
    expect(m.cia1.input).toBe(m.input);
  });

  it('maps the ROM images it is given', () => {
    const m = new C64Machine();
    m.setRoms(roms(0xe000, 0x5a));
    expect(m.bus.read(0xe000)).toBe(0x5a);
    expect(m.bus.read(0xfffd)).toBe(0xe0);
  });

  it('stops with the jam bit once the CPU jams, in every run after', () => {
    const m = new C64Machine();
    m.setRoms(roms(0xe000, JAM));
    m.powerOn();
    started(m);
    expect(m.run(100)).toBe(STOP_JAM);
    expect(m.cycle).toBe(4);
    expect(m.cpu.jammed).toBe(1);
    expect(m.run(100)).toBe(STOP_JAM);
    expect(m.cycle).toBe(5);
  });

  it('writes RAM with poke and refuses bytes outside it', () => {
    const m = new C64Machine();
    m.poke(0xfffe, Uint8Array.of(0x12, 0x34));
    expect([m.bus.ram[0xfffe], m.bus.ram[0xffff]]).toEqual([0x12, 0x34]);
    expect(() => m.poke(0xffff, Uint8Array.of(1, 2))).toThrow(RangeError);
    expect(() => m.poke(-1, Uint8Array.of(1))).toThrow(RangeError);
    expect(() => m.poke(1.5, Uint8Array.of(1))).toThrow(RangeError);
  });

  it('stops with the debug cartridge bit and keeps the value written to $D7FF', () => {
    const m = new C64Machine();
    m.setRoms(roms(PROGRAM));
    m.setDebugCartridge(true);
    m.powerOn();
    m.poke(PROGRAM, DEBUG_PROGRAM);
    expect(m.debugExit).toBe(NO_DEBUG_EXIT);
    started(m);
    expect(m.run(1000)).toBe(STOP_DEBUG_CART);
    expect(m.cycle).toBe(8);
    expect(m.debugExit).toBe(0x2a);
    expect(DEBUG_CART_ADDRESS).toBe(0xd7ff);
  });

  it('runs on past a write to $D7FF without the debug cartridge', () => {
    const m = new C64Machine();
    m.setRoms(roms(PROGRAM));
    m.setDebugCartridge(true);
    m.setDebugCartridge(false);
    m.powerOn();
    m.poke(PROGRAM, DEBUG_PROGRAM);
    started(m);
    expect(m.run(1000)).toBe(STOP_BUDGET);
    expect(m.debugExit).toBe(NO_DEBUG_EXIT);
  });

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'traces one line per cycle, as the oracle writes the first three, and runs as runPlain does',
    () => {
      const roms = readOpenRoms();
      const traced = machineOn(roms);
      const plain = machineOn(roms);
      const texts: string[] = [];
      const writer = new C64TraceWriter({ write: (text) => texts.push(text) });
      expect(traced.runTraced(1, writer)).toBe(STOP_FRAME | STOP_BUDGET);
      expect(traced.runTraced(49, writer)).toBe(STOP_BUDGET);
      writer.end();
      expect(plain.runPlain(1)).toBe(STOP_FRAME | STOP_BUDGET);
      expect(plain.runPlain(49)).toBe(STOP_BUDGET);
      const lines = texts.join('').trimEnd().split('\n');
      expect(lines.length).toBe(50);
      expect(lines.slice(0, 3)).toEqual([
        '0 b r fffc e2 00 v 138 01 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
        '1 b r fffd fc 00 v 000 02 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
        '2 b s fce2 78 00 c fce2 00 00 00 fd 34 v 000 03 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
      ]);
      expect(lines[49]!.startsWith('49 b ')).toBe(true);
      expect([traced.cycle, traced.cpu.pc, traced.cpu.s]).toEqual([plain.cycle, plain.cpu.pc, plain.cpu.s]);
    },
  );

  it("reads $D019 for a trace line without driving the VIC-II's data bus", () => {
    const m = new C64Machine();
    m.setRoms(roms(PROGRAM));
    m.powerOn();
    m.poke(PROGRAM, DISPLAY_PROGRAM);
    const writer = new C64TraceWriter({ write: () => {} });
    expect(m.runTraced(1, writer)).toBe(STOP_FRAME | STOP_BUDGET);
    expect(m.runTraced(30, writer)).toBe(STOP_BUDGET);
    expect(m.vic.busPhi2).toBe(BUS_IDLE);
  });

  it('writes the reset sequence as x lines and releases held lines with the next read\u2019s address', () => {
    const m = new C64Machine();
    m.setRoms(roms(PROGRAM));
    m.powerOn();
    m.poke(PROGRAM, DISPLAY_PROGRAM);
    const texts: string[] = [];
    const writer = new C64TraceWriter({ write: (text) => texts.push(text) });
    writer.header('0'.repeat(64));
    m.reset();
    writer.resetSequence();
    expect(m.runTraced(1, writer)).toBe(STOP_FRAME | STOP_BUDGET);
    expect(m.runTraced(3399, writer)).toBe(STOP_BUDGET);
    writer.end();
    const all = texts.join('').trimEnd().split('\n');
    expect(all[0]!.startsWith('#ncode-c64-trace {"v":1,"scope":"c64",')).toBe(true);
    const lines = all.slice(1);
    expect(lines.length).toBe(3400);
    expect(lines[0]).toMatch(/^0 b x ---- -- 00 v 138 01 /);
    expect(lines[4]).toMatch(/^4 b x ---- -- 00 /);
    expect(lines[5]).toMatch(/^5 b r fffc 00 00 /);
    expect(lines[6]).toMatch(/^6 b r fffd 10 00 /);
    expect(lines[7]).toMatch(/^7 b s 1000 a9 00 /);
    expect(lines[8]).toMatch(/^8 b r 1001 1b /);
    const fields = lines.map((line) => line.split(' '));
    const held = fields.flatMap((f, i) => (f[2] === 'h' ? [i] : []));
    expect(held.length).toBeGreaterThan(0);
    for (const i of held) {
      const next = fields.slice(i).find((f) => f[2] !== 'h')!;
      expect(fields[i]![3]).toBe(next[3]);
      expect(fields[i]![4]).toBe('--');
    }
    const lineBits = fields.map((f) => Number.parseInt(f[5]!, 16));
    const baFirst = lineBits.findIndex((bits) => (bits & 4) !== 0);
    const holdsFirst = lineBits.findIndex((bits) => (bits & 8) !== 0);
    expect(baFirst).toBe(BA_FIRST);
    expect(holdsFirst).toBe(baFirst + 3);
  });

  // BA is low from the counter's cycle BA_FIRST to BA_LAST, and RDY holds each step of the reset sequence there
  // (docs/designs/cpu.md, section 6.5).
  it.each([
    ['while BA is low', BA_FIRST + 2, BA_LAST + 5, BA_LAST + 6, BA_LAST + 7],
    ['five cycles before BA falls', BA_FIRST - 5, BA_FIRST - 1, BA_LAST + 1, BA_LAST + 2],
    ['six cycles before BA falls', BA_FIRST - 6, BA_FIRST - 2, BA_FIRST - 1, BA_LAST + 1],
  ])(
    'writes x lines to the last step before the vector read, and held vector reads as h lines, for a reset %s',
    (_label, resetCycle, lastX, vectorLow, vectorHigh) => {
      const m = new C64Machine();
      m.setRoms(roms(PROGRAM));
      m.powerOn();
      m.poke(PROGRAM, DISPLAY_PROGRAM);
      const texts: string[] = [];
      const writer = new C64TraceWriter({ write: (text) => texts.push(text) });
      expect(m.runTraced(1, writer)).toBe(STOP_FRAME | STOP_BUDGET);
      expect(m.runTraced(resetCycle - 1, writer)).toBe(STOP_BUDGET);
      m.reset();
      writer.resetSequence();
      expect(m.runTraced(vectorHigh + 2 - resetCycle, writer)).toBe(STOP_BUDGET);
      writer.end();
      const kinds = texts
        .join('')
        .trimEnd()
        .split('\n')
        .map((line) => line.split(' ').slice(2, 4).join(' '));
      const expected: string[] = [];
      for (let c = resetCycle; c <= lastX; c++) expected.push('x ----');
      for (let c = lastX + 1; c < vectorLow; c++) expected.push('h fffc');
      expected.push('r fffc');
      for (let c = vectorLow + 1; c < vectorHigh; c++) expected.push('h fffd');
      expected.push('r fffd', 's 1000');
      expect(kinds.slice(resetCycle)).toEqual(expected);
    },
  );

  it('has the six stop bits', () => {
    expect([STOP_BUDGET, STOP_FRAME, STOP_AUDIO, STOP_JAM, STOP_DEBUG_CART, STOP_BREAKPOINT]).toEqual([
      1, 2, 4, 8, 16, 32,
    ]);
  });

  it('exports what the story names from the package entry', () => {
    const m: Machine = new C64Machine();
    const bus: Bus = new FlatBus();
    const handler: EventHandler = new C64Machine();
    expect(m.cycle).toBe(0);
    expect(bus.read(0)).toBe(0);
    expect(m).toBeInstanceOf(C64Machine);
    expect(() => handler.dispatch(12, 0)).toThrow(/slot 12/);
    expect([CLK_SIZE, CPU_SIZE, SLOT_COUNT, STOP_BUDGET]).toEqual([296, 48, 32, 1]);
    expect(new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), handler).cycle).toBe(0);
    expect(new LineState().irqLine).toBe(0);
  });
});
