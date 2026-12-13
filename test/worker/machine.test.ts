// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { NO_DEBUG_EXIT, STOP_FRAME } from '../../packages/core/src/machine.ts';
import { MODEL_6569 } from '../../packages/core/src/protocol/layout.ts';
import { C64ShellMachine, PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';

describe('the C64 shell machine', () => {
  it('has a frame of 504 by 312 pixels', () => {
    const machine = new C64ShellMachine();
    expect([machine.frame.length, machine.frameWidth, machine.frameHeight]).toEqual([157_248, 504, 312]);
  });

  it('has 19,656 cycles in a frame', () => {
    expect(new C64ShellMachine().frameCycles).toBe(19_656);
  });

  it('runs at the nominal phi2 clock', () => {
    expect(new C64ShellMachine().clockHz).toBe(17_734_475 / 18);
    expect(PAL_PHI2_HZ).toBe(17_734_475 / 18);
  });

  it('is a 6569', () => {
    expect(new C64ShellMachine().model).toBe(MODEL_6569);
  });

  it('stops at the first frame boundary one cycle in', () => {
    const machine = new C64ShellMachine();
    expect(machine.run(100_000)).toBe(STOP_FRAME);
    expect(machine.cycle).toBe(1);
  });

  it('stops at the next frame boundary a frame later', () => {
    const machine = new C64ShellMachine();
    machine.run(100_000);
    expect(machine.run(100_000)).toBe(STOP_FRAME);
    expect(machine.cycle).toBe(19_657);
  });

  it('pokes bytes into RAM', () => {
    const machine = new C64ShellMachine();
    machine.poke(0x1000, Uint8Array.of(7));
    expect(machine.ram[0x1000]).toBe(7);
  });

  it('accepts an input block', () => {
    expect(() => new C64ShellMachine().setInput(new Int32Array(16))).not.toThrow();
  });

  it('has no debug exit at first', () => {
    expect(new C64ShellMachine().debugExit).toBe(NO_DEBUG_EXIT);
  });

  it('has a program counter that is a number', () => {
    expect(typeof new C64ShellMachine().pc).toBe('number');
  });
});
