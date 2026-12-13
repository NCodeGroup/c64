// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { STOP_BUDGET, STOP_DEBUG_CART, STOP_FRAME, STOP_JAM } from '../../packages/core/src/machine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';

const FRAME_CYCLES = 19656;
const BIG_BUDGET = 1_000_000;

describe('FakeTimers', () => {
  it('runs the timers due within the span in due order', () => {
    const timers = new FakeTimers();
    const ran: number[] = [];
    timers.setTimeout(() => ran.push(11), 11);
    timers.setTimeout(() => ran.push(3), 3);
    timers.setTimeout(() => ran.push(7), 7);
    timers.advance(10);
    expect(ran).toEqual([3, 7]);
  });

  it('leaves the timer past the span pending', () => {
    const timers = new FakeTimers();
    timers.setTimeout(() => undefined, 11);
    timers.advance(10);
    expect(timers.pending).toBe(1);
  });

  it('moves the time to the end of the span', () => {
    const timers = new FakeTimers();
    timers.advance(10);
    expect(timers.now()).toBe(10);
  });

  it('runs a timer that re-adds itself every 4 ms five times in 20 ms', () => {
    const timers = new FakeTimers();
    let count = 0;
    const tick = (): void => {
      count++;
      timers.setTimeout(tick, 4);
    };
    timers.setTimeout(tick, 4);
    timers.advance(20);
    expect(count).toBe(5);
  });

  it('removes a cleared timer', () => {
    const timers = new FakeTimers();
    let ran = false;
    const id = timers.setTimeout(() => {
      ran = true;
    }, 1);
    timers.clearTimeout(id);
    timers.advance(5);
    expect(ran).toBe(false);
  });

  it('moves the time on without running a timer on skip', () => {
    const timers = new FakeTimers();
    let ran = false;
    timers.setTimeout(() => {
      ran = true;
    }, 5);
    timers.skip(50);
    expect(ran).toBe(false);
  });

  it('reports the skipped time through now', () => {
    const timers = new FakeTimers();
    timers.skip(50);
    expect(timers.now()).toBe(50);
  });
});

describe('FakeMachine', () => {
  it('stops with STOP_FRAME at cycle 1 on the first run', () => {
    const machine = new FakeMachine();
    expect(machine.run(BIG_BUDGET)).toBe(STOP_FRAME);
    expect(machine.cycle).toBe(1);
  });

  it('stops again one frame later', () => {
    const machine = new FakeMachine();
    machine.run(BIG_BUDGET);
    machine.run(BIG_BUDGET);
    expect(machine.cycle).toBe(FRAME_CYCLES + 1);
  });

  it('returns STOP_BUDGET when the budget ends before a boundary', () => {
    const machine = new FakeMachine();
    machine.run(BIG_BUDGET);
    expect(machine.run(9)).toBe(STOP_BUDGET);
    expect(machine.cycle).toBe(10);
  });

  it('jams with STOP_JAM and the program counter 0x1234', () => {
    const machine = new FakeMachine();
    machine.jamNext = true;
    expect(machine.run(100)).toBe(STOP_JAM);
    expect(machine.pc).toBe(0x1234);
  });

  it('reports the debug exit with the frame stop', () => {
    const machine = new FakeMachine();
    machine.debugExitNext = 0;
    expect(machine.run(BIG_BUDGET)).toBe(STOP_FRAME | STOP_DEBUG_CART);
    expect(machine.debugExit).toBe(0);
  });

  it('throws a RangeError for a kernal of 10 bytes', () => {
    const machine = new FakeMachine();
    const roms = { basic: new Uint8Array(8192), kernal: new Uint8Array(10), chargen: new Uint8Array(4096) };
    expect(() => machine.setRoms(roms)).toThrow(RangeError);
  });

  it('fills the frame after the second boundary with 2', () => {
    const machine = new FakeMachine();
    machine.run(BIG_BUDGET);
    machine.run(BIG_BUDGET);
    expect(machine.frame.every((pixel) => pixel === 2)).toBe(true);
  });
});
