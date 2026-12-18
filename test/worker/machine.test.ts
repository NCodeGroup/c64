// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { NO_DEBUG_EXIT, STOP_AUDIO, STOP_FRAME } from '../../packages/core/src/machine.ts';
import { MODEL_6569 } from '../../packages/core/src/protocol/layout.ts';
import { C64ShellMachine, PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';

const SAMPLE_RATE = 48_000;
/** The frames the stand-in engine gives for the first audio block, 2,627 cycles at 48,000 Hz on the PAL clock. */
const FIRST_BLOCK_FRAMES = 164;
/** Another rate than SAMPLE_RATE, which setSampleRate gives the SID. */
const OTHER_RATE = 44_100;

/** A shell machine with a SID on a stand-in engine at 48,000 Hz. */
function withSid(): C64ShellMachine {
  const machine = new C64ShellMachine();
  machine.attachSid(new StandInEngine(), PAL_PHI2_HZ, SAMPLE_RATE);
  return machine;
}

/** A shell machine with a SID at 48,000 Hz whose stand-in engine refuses every rate after the first. */
function refusingRates(): C64ShellMachine {
  const engine = new StandInEngine();
  const machine = new C64ShellMachine();
  machine.attachSid(engine, PAL_PHI2_HZ, SAMPLE_RATE);
  engine.rateAnswer = -1;
  return machine;
}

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

  it('gives the machine a SID at the rate it attaches', () => {
    expect(withSid().machine.sid?.sampleRate).toBe(SAMPLE_RATE);
  });

  it('stops at the first audio block once a SID is attached', () => {
    const machine = withSid();
    machine.run(100_000);
    expect(machine.run(100_000)).toBe(STOP_AUDIO);
  });

  it('moves the frames of the audio block out through takeAudio', () => {
    const machine = withSid();
    machine.run(100_000);
    machine.run(100_000);
    expect(machine.takeAudio(new Float32Array(1024))).toBe(FIRST_BLOCK_FRAMES);
  });

  it('gives the SID the rate of setSampleRate', () => {
    const machine = withSid();
    machine.setSampleRate(OTHER_RATE);
    expect(machine.machine.sid?.sampleRate).toBe(OTHER_RATE);
  });

  it('throws a RangeError from setSampleRate where the engine refuses the rate', () => {
    expect(() => refusingRates().setSampleRate(OTHER_RATE)).toThrow(RangeError);
  });

  it('keeps the rate the SID has where the engine refuses the rate of setSampleRate', () => {
    const machine = refusingRates();
    try {
      machine.setSampleRate(OTHER_RATE);
    } catch {
      // The refusal is the case: what this test checks is the rate the SID keeps.
    }
    expect(machine.machine.sid?.sampleRate).toBe(SAMPLE_RATE);
  });

  it('throws nothing from setSampleRate without a SID', () => {
    expect(() => new C64ShellMachine().setSampleRate(OTHER_RATE)).not.toThrow();
  });
});
