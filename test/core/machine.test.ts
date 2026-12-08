// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Bus, EventHandler, Machine } from '../../packages/core/src/index.ts';
import {
  C64Machine,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  Clock,
  CPU_SIZE,
  createBlock,
  FlatBus,
  INP_WORD_COUNT,
  INPUT_KEYS_LO,
  INPUT_SPECIAL,
  Input,
  LineState,
  NMI_RESTORE,
  SLOT_COUNT,
  SLOT_INJECT,
  SLOT_INPUT_LATCH,
  SPECIAL_RESTORE,
  STOP_AUDIO,
  STOP_BREAKPOINT,
  STOP_BUDGET,
  STOP_DEBUG_CART,
  STOP_FRAME,
  STOP_JAM,
} from '../../packages/core/src/index.ts';

class Probe extends C64Machine {
  readonly fired: number[][] = [];
  stopOn = -1;
  override dispatch(slot: number, cycle: number): void {
    this.fired.push([slot, cycle, this.clock.cycle]);
    if (slot === this.stopOn) this.stop |= STOP_AUDIO;
  }
}

describe('C64Machine', () => {
  it('starts at cycle 0 and run(0) spends the budget at once', () => {
    const m = new C64Machine();
    expect(m.cycle).toBe(0);
    expect(m.run(0)).toBe(STOP_BUDGET);
    expect(m.cycle).toBe(0);
  });

  it('runs the budget and continues from where it stopped', () => {
    const m = new C64Machine();
    expect(m.run(1000)).toBe(STOP_BUDGET);
    expect(m.cycle).toBe(1000);
    m.run(5);
    expect(m.cycle).toBe(1005);
  });

  it('fires an event in its cycle, before the increment', () => {
    const m = new Probe();
    m.clock.schedule(SLOT_INJECT, 10);
    m.run(20);
    expect(m.fired).toEqual([[7, 10, 10]]);
    expect(m.cycle).toBe(20);
  });

  it('fires slots in ascending order through the loop', () => {
    const m = new Probe();
    m.clock.schedule(11, 3);
    m.clock.schedule(2, 3);
    m.clock.schedule(6, 3);
    m.run(4);
    expect(m.fired.map((f) => f[0])).toEqual([2, 6, 11]);
    expect(m.fired.map((f) => f[1])).toEqual([3, 3, 3]);
  });

  it('fires an event scheduled at a completed cycle in the next cycle run', () => {
    const m = new Probe();
    m.run(10);
    m.clock.schedule(1, 4);
    m.run(1);
    expect(m.fired).toEqual([[1, 10, 10]]);
  });

  it('stops after the cycle in which a handler asks', () => {
    const m = new Probe();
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
    const m = new Probe();
    m.stopOn = 0;
    m.clock.schedule(0, 4);
    expect(m.run(5)).toBe(STOP_AUDIO | STOP_BUDGET);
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
  });

  it('powers on to cycle 0 with nothing scheduled', () => {
    const m = new C64Machine();
    m.run(7);
    m.clock.schedule(2, 50);
    m.powerOn();
    expect(m.cycle).toBe(0);
    expect(m.clock.nextDue).toBe(Number.POSITIVE_INFINITY);
  });

  it('keeps the counter and the scheduled events through a reset', () => {
    const m = new C64Machine();
    m.run(7);
    m.clock.schedule(2, 50);
    m.reset();
    expect(m.cycle).toBe(7);
    expect(m.clock.due[2]).toBe(50);
  });

  it('latches the input block at the next cycle and holds RESTORE on bit 1 of the NMI line', () => {
    const m = new C64Machine();
    m.run(3);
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
  });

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
