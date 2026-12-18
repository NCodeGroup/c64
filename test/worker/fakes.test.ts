// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { STOP_AUDIO, STOP_BUDGET, STOP_DEBUG_CART, STOP_FRAME, STOP_JAM } from '../../packages/core/src/machine.ts';
import { A_WAKE, AUDIO_WAIT_MS } from '../../packages/core/src/protocol/layout.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers, makeWakeHeader } from './fake-timers.ts';

const FRAME_CYCLES = 19656;
const BIG_BUDGET = 1_000_000;
const ENGINE = new StandInEngine();
const CLOCK_HZ = PAL_PHI2_HZ;
const SAMPLE_RATE = 48_000;
/** Another rate than SAMPLE_RATE, for setSampleRate. */
const OTHER_RATE = 44_100;
const AUDIO_BLOCK_CYCLES = 2627;
const BLOCK_FRAMES = 128;

/** A fake machine with a SID attached and audio blocks of AUDIO_BLOCK_CYCLES cycles. */
function withAudio(): FakeMachine {
  const machine = new FakeMachine();
  machine.attachSid(ENGINE, CLOCK_HZ, SAMPLE_RATE);
  machine.audioBlockCycles = AUDIO_BLOCK_CYCLES;
  return machine;
}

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

  it('moves the time on by the timeout of a wait on a word that holds the value', () => {
    const timers = new FakeTimers();
    timers.wait(makeWakeHeader(), A_WAKE, 0, AUDIO_WAIT_MS);
    expect(timers.now()).toBe(AUDIO_WAIT_MS);
  });

  it('times out a wait on a word that holds the value', () => {
    expect(new FakeTimers().wait(makeWakeHeader(), A_WAKE, 0, AUDIO_WAIT_MS)).toBe('timed-out');
  });

  it('runs no timer during a wait', () => {
    const timers = new FakeTimers();
    let ran = false;
    timers.setTimeout(() => {
      ran = true;
    }, 1);
    timers.wait(makeWakeHeader(), A_WAKE, 0, AUDIO_WAIT_MS);
    expect(ran).toBe(false);
  });

  it('returns not-equal from a wait on a word that holds another value', () => {
    expect(new FakeTimers().wait(makeWakeHeader(), A_WAKE, 1, AUDIO_WAIT_MS)).toBe('not-equal');
  });

  it('leaves the time from a wait on a word that holds another value', () => {
    const timers = new FakeTimers();
    timers.wait(makeWakeHeader(), A_WAKE, 1, AUDIO_WAIT_MS);
    expect(timers.now()).toBe(0);
  });

  it('records the word, the value and the timeout of each wait', () => {
    const timers = new FakeTimers();
    timers.wait(makeWakeHeader(), A_WAKE, 1, AUDIO_WAIT_MS);
    expect(timers.waits).toEqual([{ index: A_WAKE, value: 1, ms: AUDIO_WAIT_MS }]);
  });

  it('queues a yield without running it', () => {
    const timers = new FakeTimers();
    let ran = false;
    timers.yield(() => {
      ran = true;
    });
    expect(ran).toBe(false);
  });

  it('runs the queued yields oldest first', () => {
    const timers = new FakeTimers();
    const ran: number[] = [];
    timers.yield(() => ran.push(1));
    timers.yield(() => ran.push(2));
    timers.runYields();
    expect(ran).toEqual([1, 2]);
  });

  it('counts the yields it ran', () => {
    const timers = new FakeTimers();
    timers.yield(() => undefined);
    timers.yield(() => undefined);
    expect(timers.runYields()).toBe(2);
  });

  it('leaves a yield that a yield queues for the next run', () => {
    const timers = new FakeTimers();
    timers.yield(() => timers.yield(() => undefined));
    timers.runYields();
    expect(timers.pendingYields).toBe(1);
  });

  it('hands a wait to onWait where it is set', () => {
    const timers = new FakeTimers();
    timers.onWait = () => 'ok';
    expect(timers.wait(makeWakeHeader(), A_WAKE, 0, AUDIO_WAIT_MS)).toBe('ok');
  });

  it('leaves the time to onWait where it is set', () => {
    const timers = new FakeTimers();
    timers.onWait = () => 'ok';
    timers.wait(makeWakeHeader(), A_WAKE, 0, AUDIO_WAIT_MS);
    expect(timers.now()).toBe(0);
  });

  it('records a wait that onWait takes', () => {
    const timers = new FakeTimers();
    timers.onWait = () => 'ok';
    timers.wait(makeWakeHeader(), A_WAKE, 1, AUDIO_WAIT_MS);
    expect(timers.waits).toEqual([{ index: A_WAKE, value: 1, ms: AUDIO_WAIT_MS }]);
  });

  it('runs the timers of the span on runFor', () => {
    const timers = new FakeTimers();
    const ran: number[] = [];
    timers.setTimeout(() => ran.push(3), 3);
    timers.setTimeout(() => ran.push(11), 11);
    timers.runFor(10);
    expect(ran).toEqual([3]);
  });

  it('runs a yield that a timer queues within the span on runFor', () => {
    const timers = new FakeTimers();
    let ran = false;
    timers.setTimeout(() => {
      timers.yield(() => {
        ran = true;
      });
    }, 3);
    timers.runFor(10);
    expect(ran).toBe(true);
  });

  it('runs a yield that queues itself until a wait in it has moved the time past the span', () => {
    const timers = new FakeTimers();
    let count = 0;
    const loop = (): void => {
      count++;
      timers.wait(makeWakeHeader(), A_WAKE, 0, AUDIO_WAIT_MS);
      timers.yield(loop);
    };
    timers.yield(loop);
    timers.runFor(10);
    expect(count).toBe(3);
  });

  it('throws on runFor where yields queue themselves and leave the time as it was', () => {
    const timers = new FakeTimers();
    const loop = (): void => timers.yield(loop);
    timers.yield(loop);
    expect(() => timers.runFor(10)).toThrow('rounds of yields left the time at 0 ms');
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

  it('records the engine, the clock and the rate of attachSid', () => {
    const machine = new FakeMachine();
    machine.attachSid(ENGINE, CLOCK_HZ, SAMPLE_RATE);
    expect(machine.sids).toEqual([{ engine: ENGINE, clockHz: CLOCK_HZ, sampleRate: SAMPLE_RATE }]);
  });

  it('throws the refusal it holds from attachSid', () => {
    const machine = new FakeMachine();
    machine.refuseSid = new RangeError('refused');
    expect(() => machine.attachSid(ENGINE, CLOCK_HZ, SAMPLE_RATE)).toThrow('refused');
  });

  it('records each rate of setSampleRate', () => {
    const machine = new FakeMachine();
    machine.setSampleRate(OTHER_RATE);
    machine.setSampleRate(SAMPLE_RATE);
    expect(machine.sampleRates).toEqual([OTHER_RATE, SAMPLE_RATE]);
  });

  it('throws the refusal it holds from setSampleRate', () => {
    const machine = new FakeMachine();
    machine.refuseRate = new RangeError('refused');
    expect(() => machine.setSampleRate(OTHER_RATE)).toThrow('refused');
  });

  it('records no rate it refuses', () => {
    const machine = new FakeMachine();
    machine.refuseRate = new RangeError('refused');
    try {
      machine.setSampleRate(OTHER_RATE);
    } catch {
      // The refusal is the case: what this test checks is the rates the fake records.
    }
    expect(machine.sampleRates).toEqual([]);
  });

  it('stops with STOP_AUDIO at the first audio block once a SID is attached', () => {
    const machine = withAudio();
    machine.run(BIG_BUDGET);
    expect(machine.run(BIG_BUDGET)).toBe(STOP_AUDIO);
  });

  it('ends the first audio block at its length in cycles', () => {
    const machine = withAudio();
    machine.run(BIG_BUDGET);
    machine.run(BIG_BUDGET);
    expect(machine.cycle).toBe(AUDIO_BLOCK_CYCLES);
  });

  it('holds the frames of an audio block', () => {
    const machine = withAudio();
    machine.run(BIG_BUDGET);
    machine.run(BIG_BUDGET);
    expect(machine.audioHeld).toBe(BLOCK_FRAMES);
  });

  it('stops with no STOP_AUDIO without a SID', () => {
    const machine = new FakeMachine();
    machine.audioBlockCycles = AUDIO_BLOCK_CYCLES;
    machine.run(BIG_BUDGET);
    expect(machine.run(BIG_BUDGET)).toBe(STOP_FRAME);
  });

  it('moves out as many held frames as fit through takeAudio', () => {
    const machine = new FakeMachine();
    machine.audioHeld = BLOCK_FRAMES;
    expect(machine.takeAudio(new Float32Array(100))).toBe(50);
  });

  it('counts the frames takeAudio moved out', () => {
    const machine = new FakeMachine();
    machine.audioHeld = BLOCK_FRAMES;
    machine.takeAudio(new Float32Array(100));
    expect(machine.audioTaken).toBe(50);
  });

  it('numbers the left samples takeAudio moves out from 1', () => {
    const machine = new FakeMachine();
    machine.audioHeld = 3;
    const out = new Float32Array(6);
    machine.takeAudio(out);
    expect([out[0], out[2], out[4]]).toEqual([1, 2, 3]);
  });

  it('gives each right sample takeAudio moves out as the negative of its left one', () => {
    const machine = new FakeMachine();
    machine.audioHeld = 3;
    const out = new Float32Array(6);
    machine.takeAudio(out);
    expect([out[1], out[3], out[5]]).toEqual([-1, -2, -3]);
  });

  it('numbers the frames of a second takeAudio on from the first', () => {
    const machine = new FakeMachine();
    machine.audioHeld = 3;
    machine.takeAudio(new Float32Array(4));
    const out = new Float32Array(4);
    machine.takeAudio(out);
    expect(out[0]).toBe(3);
  });

  it('adds STOP_AUDIO to a jam where audioWithNext is set', () => {
    const machine = new FakeMachine();
    machine.audioWithNext = true;
    machine.jamNext = true;
    expect(machine.run(100)).toBe(STOP_JAM | STOP_AUDIO);
  });

  it('adds STOP_AUDIO to a frame stop where audioWithNext is set', () => {
    const machine = new FakeMachine();
    machine.audioWithNext = true;
    expect(machine.run(BIG_BUDGET)).toBe(STOP_FRAME | STOP_AUDIO);
  });

  it('holds the frames of the audio block that audioWithNext adds', () => {
    const machine = new FakeMachine();
    machine.audioWithNext = true;
    machine.run(BIG_BUDGET);
    expect(machine.audioHeld).toBe(BLOCK_FRAMES);
  });

  it('adds no STOP_AUDIO to the run after the one audioWithNext adds it to', () => {
    const machine = new FakeMachine();
    machine.audioWithNext = true;
    machine.run(BIG_BUDGET);
    expect(machine.run(9)).toBe(STOP_BUDGET);
  });
});
