// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Which pacer runs the machine on the shared path: the timer until the AudioContext runs, then the audio clock for a
// machine with a SID, and the timer again once the AudioContext stops; the ring's clear as the audio clock takes over,
// and the status words that show it (docs/designs/emulator-design.md, sections 4.1, 4.4 and 7, and ADR-1044).

import { afterEach, describe, expect, it } from 'vitest';
import { type AudioRing, audioFill, audioRing } from '../../packages/core/src/protocol/audio.ts';
import {
  A_WRITE,
  CTL_STATUS_FIRST,
  PACER_AUDIO,
  PACER_TIMER,
  RUN_RUNNING,
  S_AUDIO_FILL,
  S_PACER,
} from '../../packages/core/src/protocol/layout.ts';
import type { StateMessage } from '../../packages/core/src/protocol/messages.ts';
import type { SidFactory } from '../../packages/core/src/worker/shell.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host } from './harness.ts';
import { SimWorklet } from './sim-worklet.ts';

/** What init carries as `sidModule`: only the hook reads it. */
const MODULE = { module: 'the SID module' };
const SAMPLE_RATE = 48_000;
/** A rate other than the rate of init, which the SID takes. */
const OTHER_RATE = 44_100;
const makeEngine: SidFactory = () => new StandInEngine();
/** The cycles of the fake's audio block, an audio block's on the PAL clock at 48,000 Hz. */
const BLOCK_CYCLES = 2627;
/** Time for the fill to settle. */
const SETTLE_MS = 500;
/** The cycles the timer pacer runs in 100 ms, as test/worker/shell-run.test.ts has them. */
const TIMER_MS = 100;
const TIMER_CYCLES = 98_524;
const RATE_REFUSAL = `the SID module refused a sample rate of ${OTHER_RATE} Hz`;

describe('the pacer of the shared path', () => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;
  let worklet: SimWorklet;
  let ring: AudioRing;

  afterEach(async () => {
    await host.close();
  });

  const at = (word: number): number => host.status()[word - CTL_STATUS_FIRST] as number;

  /** Starts a shell on the shared path, sends init with `init`, and runs the machine on the timer. */
  const start = async (init: object = { sidModule: MODULE, sampleRate: SAMPLE_RATE }): Promise<void> => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    machine.audioBlockCycles = BLOCK_CYCLES;
    host = await Host.start({ mode: 'shared', timers, machine, createSid: makeEngine });
    await host.init(init);
    const audio = (host.buffers as { audio: SharedArrayBuffer }).audio;
    ring = audioRing(audio);
    worklet = new SimWorklet(audio, timers, SAMPLE_RATE);
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  };

  /** Sends audioClock with `running` and `sampleRate`, and waits until the Worker has handled it. */
  const audioClock = async (running: boolean, sampleRate = SAMPLE_RATE): Promise<void> => {
    host.post({ type: 'audioClock', running, sampleRate });
    await host.settle();
  };

  /** Starts the audio clock, runs the loop until the fill has settled, and stalls the worklet, so the ring holds it. */
  const fillAndStall = async (): Promise<void> => {
    await audioClock(true);
    timers.runFor(SETTLE_MS);
    worklet.stalled = true;
  };

  it('shows the timer in S_PACER until the AudioContext runs', async () => {
    await start();
    expect(at(S_PACER)).toBe(PACER_TIMER);
  });

  it('shows the audio clock in S_PACER once the AudioContext runs', async () => {
    await start();
    await audioClock(true);
    expect(at(S_PACER)).toBe(PACER_AUDIO);
  });

  it('shows the timer in S_PACER again once the AudioContext stops', async () => {
    await start();
    await audioClock(true);
    await audioClock(false);
    expect(at(S_PACER)).toBe(PACER_TIMER);
  });

  it('shows 0 in S_AUDIO_FILL once the timer paces again', async () => {
    await start();
    await fillAndStall();
    await audioClock(false);
    expect(at(S_AUDIO_FILL)).toBe(0);
  });

  it('shows the fill in S_AUDIO_FILL as the audio clock takes over', async () => {
    await start();
    await fillAndStall();
    await audioClock(false);
    const fill = audioFill(ring.header);
    await audioClock(true);
    expect(at(S_AUDIO_FILL)).toBe(fill);
  });

  it('writes no frame to the ring while the timer paces', async () => {
    await start();
    timers.advance(TIMER_MS);
    expect(ring.header[A_WRITE]).toBe(0);
  });

  it('drops the frames of the time the timer paced', async () => {
    await start();
    timers.advance(TIMER_MS);
    const dropped = machine.audioTaken;
    await audioClock(true);
    timers.runFor(SETTLE_MS);
    expect(worklet.left[0]).toBe(dropped + 1);
  });

  it('silences the frames the ring holds when the audio clock takes over again', async () => {
    await start();
    await fillAndStall();
    await audioClock(false);
    await audioClock(true);
    expect(ring.samples.every((sample) => sample === 0)).toBe(true);
  });

  it('keeps the fill when it silences the ring', async () => {
    await start();
    await fillAndStall();
    await audioClock(false);
    const fill = audioFill(ring.header);
    await audioClock(true);
    expect(audioFill(ring.header)).toBe(fill);
  });

  it('silences the frames the ring holds where the AudioContext runs at another rate', async () => {
    await start();
    await fillAndStall();
    await audioClock(true, OTHER_RATE);
    expect(ring.samples.every((sample) => sample === 0)).toBe(true);
  });

  it('keeps the frames the ring holds where the AudioContext runs on at the same rate', async () => {
    await start();
    await fillAndStall();
    const samples = ring.samples.slice();
    await audioClock(true);
    expect(ring.samples).toEqual(samples);
  });

  it('runs the cycles of 100 ms in 100 ms once the timer paces again', async () => {
    await start();
    await audioClock(true);
    timers.runFor(SETTLE_MS);
    await audioClock(false);
    const cycle = machine.cycle;
    timers.runYields();
    timers.advance(TIMER_MS);
    expect(machine.cycle - cycle).toBe(TIMER_CYCLES);
  });

  it('writes no frame to the ring once the timer paces again', async () => {
    await start();
    await audioClock(true);
    timers.runFor(SETTLE_MS);
    await audioClock(false);
    const written = ring.header[A_WRITE];
    timers.runFor(TIMER_MS);
    expect(ring.header[A_WRITE]).toBe(written);
  });

  it('keeps the timer in S_PACER after a rate the engine refuses', async () => {
    await start();
    machine.refuseRate = new RangeError(RATE_REFUSAL);
    await audioClock(true, OTHER_RATE);
    expect(at(S_PACER)).toBe(PACER_TIMER);
  });

  it('writes no frame to the ring after a rate the engine refuses', async () => {
    await start();
    machine.refuseRate = new RangeError(RATE_REFUSAL);
    await audioClock(true, OTHER_RATE);
    timers.runFor(TIMER_MS);
    expect(ring.header[A_WRITE]).toBe(0);
  });

  it('keeps the timer in S_PACER for a machine without a SID', async () => {
    await start({});
    await audioClock(true);
    expect(at(S_PACER)).toBe(PACER_TIMER);
  });

  it('runs a machine without a SID on the timer while the AudioContext runs', async () => {
    await start({});
    await audioClock(true);
    const cycle = machine.cycle;
    timers.advance(TIMER_MS);
    expect(machine.cycle - cycle).toBe(TIMER_CYCLES);
  });
});
