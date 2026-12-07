// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  BLOCK_VERSION,
  CLK_BA_LOW,
  CLK_CYCLE,
  CLK_DRIVE8_ACC,
  CLK_DRIVE9_ACC,
  CLK_DUE,
  CLK_FOURCC,
  CLK_IRQ_LINE,
  CLK_NMI_LINE,
  CLK_SIZE,
  CLK_VERSION,
  CPU_FOURCC,
  SLOT_COUNT,
} from '../../packages/core/src/state/layout.ts';

class Recorder implements EventHandler {
  readonly calls: [number, number][] = [];
  callback: ((slot: number, cycle: number) => void) | undefined;

  dispatch(slot: number, cycle: number): void {
    this.calls.push([slot, cycle]);
    this.callback?.(slot, cycle);
  }
}

function makeBlock(): ArrayBuffer {
  return createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE);
}

function makeClock(): { clock: Clock; rec: Recorder } {
  const rec = new Recorder();
  return { clock: new Clock(makeBlock(), rec), rec };
}

/** A clock at cycle 5 whose block holds that state. */
function makeFlushedClock(): Clock {
  const { clock } = makeClock();
  clock.cycle = 5;
  clock.flush();
  return clock;
}

describe('Clock', () => {
  it('starts at the reset state', () => {
    const { clock } = makeClock();
    expect(clock.cycle).toBe(0);
    expect(clock.nextDue).toBe(Number.POSITIVE_INFINITY);
    expect(clock.due.length).toBe(SLOT_COUNT);
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      expect(clock.due[slot]).toBe(Number.POSITIVE_INFINITY);
    }
    expect(clock.lines.irqLine).toBe(0);
    expect(clock.lines.nmiLine).toBe(0);
    expect(clock.lines.baLow).toBe(0);
    expect(clock.drive8Acc).toBe(0);
    expect(clock.drive9Acc).toBe(0);
  });

  it('refuses a block of another kind', () => {
    expect(() => new Clock(createBlock(CPU_FOURCC, CLK_VERSION, CLK_SIZE), new Recorder())).toThrow(
      /block is 'CPU ', expected 'CLK '/,
    );
  });

  it('dispatches due slots in ascending slot order', () => {
    const { clock, rec } = makeClock();
    clock.schedule(9, 50);
    clock.schedule(0, 50);
    clock.schedule(31, 50);
    clock.schedule(4, 50);
    clock.runDue(50);
    expect(rec.calls).toEqual([
      [0, 50],
      [4, 50],
      [9, 50],
      [31, 50],
    ]);
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      expect(clock.due[slot]).toBe(Number.POSITIVE_INFINITY);
    }
    expect(clock.nextDue).toBe(Number.POSITIVE_INFINITY);
  });

  it('dispatches only what is due', () => {
    const { clock, rec } = makeClock();
    clock.schedule(1, 10);
    clock.schedule(2, 11);
    clock.runDue(10);
    expect(rec.calls).toEqual([[1, 10]]);
    expect(clock.nextDue).toBe(11);
  });

  it('dispatches an overdue event at the running cycle', () => {
    const { clock, rec } = makeClock();
    clock.schedule(5, 3);
    clock.runDue(10);
    expect(rec.calls).toEqual([[5, 10]]);
  });

  it('cancels an event', () => {
    const { clock, rec } = makeClock();
    clock.schedule(2, 10);
    clock.schedule(7, 20);
    clock.cancel(2);
    expect(clock.nextDue).toBe(20);
    clock.runDue(10);
    expect(rec.calls).toEqual([]);
    clock.cancel(7);
    expect(clock.nextDue).toBe(Number.POSITIVE_INFINITY);
    clock.cancel(7);
    expect(clock.nextDue).toBe(Number.POSITIVE_INFINITY);
    expect(clock.due[7]).toBe(Number.POSITIVE_INFINITY);
  });

  it('lowers nextDue on schedule and leaves it when a slot moves later', () => {
    const { clock, rec } = makeClock();
    clock.schedule(0, 20);
    clock.schedule(1, 10);
    expect(clock.nextDue).toBe(10);
    clock.cancel(0);
    clock.cancel(1);
    clock.schedule(3, 10);
    clock.schedule(3, 20);
    expect(clock.nextDue).toBe(10);
    clock.runDue(10);
    expect(rec.calls).toEqual([]);
    expect(clock.nextDue).toBe(20);
    clock.runDue(20);
    expect(rec.calls).toEqual([[3, 20]]);
  });

  it('runs events a handler schedules in the same pass or the next cycle', () => {
    const { clock, rec } = makeClock();
    rec.callback = (slot) => {
      if (slot === 3) {
        rec.callback = undefined;
        clock.schedule(8, 7);
        clock.schedule(1, 7);
        clock.schedule(3, 107);
      }
    };
    clock.schedule(3, 7);
    clock.runDue(7);
    expect(rec.calls).toEqual([
      [3, 7],
      [8, 7],
    ]);
    expect(clock.nextDue).toBe(7);
    clock.runDue(8);
    expect(rec.calls[2]).toEqual([1, 8]);
    expect(clock.due[3]).toBe(107);
  });

  it('writes its fields into the block and reads them back', () => {
    const { clock, rec } = makeClock();
    clock.cycle = 123456789012;
    clock.schedule(3, 2e12);
    clock.schedule(0, 123456789017);
    clock.lines.irqLine = 5;
    clock.lines.nmiLine = 2;
    clock.lines.baLow = 1;
    clock.drive8Acc = 700000;
    clock.drive9Acc = 44;
    clock.flush();
    const saved = clock.block.slice(0);

    const f64 = new Float64Array(saved);
    expect(f64[CLK_CYCLE / 8]).toBe(123456789012);
    expect(f64[CLK_DUE / 8]).toBe(123456789017);
    expect(f64[CLK_DUE / 8 + 1]).toBe(Number.POSITIVE_INFINITY);
    expect(f64[CLK_DUE / 8 + 3]).toBe(2e12);
    const u32 = new Uint32Array(saved);
    expect(u32[CLK_DRIVE8_ACC / 4]).toBe(700000);
    expect(u32[CLK_DRIVE9_ACC / 4]).toBe(44);
    const u8 = new Uint8Array(saved);
    expect(u8[CLK_IRQ_LINE]).toBe(5);
    expect(u8[CLK_NMI_LINE]).toBe(2);
    expect(u8[CLK_BA_LOW]).toBe(1);

    clock.powerOn();
    expect(clock.cycle).toBe(0);
    expect(clock.nextDue).toBe(Number.POSITIVE_INFINITY);
    expect(clock.lines.irqLine).toBe(0);
    expect(clock.drive8Acc).toBe(0);

    new Uint8Array(clock.block).set(new Uint8Array(saved));
    clock.adopt();
    expect(clock.cycle).toBe(123456789012);
    expect(clock.due[3]).toBe(2e12);
    expect(clock.due[0]).toBe(123456789017);
    expect(clock.lines.irqLine).toBe(5);
    expect(clock.lines.nmiLine).toBe(2);
    expect(clock.lines.baLow).toBe(1);
    expect(clock.drive8Acc).toBe(700000);
    expect(clock.drive9Acc).toBe(44);
    expect(clock.nextDue).toBe(123456789017);
    clock.runDue(123456789017);
    expect(rec.calls).toEqual([[0, 123456789017]]);
  });

  it('adopts the saved bytes in another clock', () => {
    const { clock } = makeClock();
    clock.cycle = 99;
    clock.schedule(6, 150);
    clock.lines.irqLine = 1;
    clock.drive9Acc = 12;
    clock.flush();
    const other = makeClock().clock;
    new Uint8Array(other.block).set(new Uint8Array(clock.block));
    other.adopt();
    expect(other.cycle).toBe(99);
    expect(other.due[6]).toBe(150);
    expect(other.nextDue).toBe(150);
    expect(other.lines.irqLine).toBe(1);
    expect(other.drive9Acc).toBe(12);
  });

  it('refuses a block of another layout version and leaves its fields', () => {
    const clock = makeFlushedClock();
    new Uint16Array(clock.block)[BLOCK_VERSION / 2] = 2;
    expect(() => clock.adopt()).toThrow(/layout version 2/);
    expect(clock.cycle).toBe(5);
  });

  it.each([-1, 0.5, Number.NaN])('refuses a block whose cycle is %s and leaves its fields', (bad) => {
    const clock = makeFlushedClock();
    new Float64Array(clock.block)[CLK_CYCLE / 8] = bad;
    expect(() => clock.adopt()).toThrow(/cycle/);
    expect(clock.cycle).toBe(5);
  });

  it.each([Number.NaN, -1])('refuses a block whose due[4] is %s and leaves its fields', (bad) => {
    const clock = makeFlushedClock();
    new Float64Array(clock.block)[CLK_DUE / 8 + 4] = bad;
    expect(() => clock.adopt()).toThrow(/due\[4\]/);
    expect(clock.cycle).toBe(5);
  });

  it('powerOn after use restores the fresh block', () => {
    const { clock } = makeClock();
    clock.cycle = 77;
    clock.schedule(2, 80);
    clock.lines.nmiLine = 3;
    clock.drive8Acc = 9;
    clock.flush();
    clock.powerOn();
    const fresh = makeClock().clock;
    expect(Array.from(new Uint8Array(clock.block))).toEqual(Array.from(new Uint8Array(fresh.block)));
  });
});
