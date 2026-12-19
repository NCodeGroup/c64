// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The loop of the audio clock on the shared path, with a simulated worklet that consumes the ring at its sample rate on
// the fake clock: the fill it settles at, how far the machine runs ahead, the frames it writes, a stall of the consumer
// and of the Worker, and the iteration's budget (docs/designs/emulator-design.md, sections 5 and 7, and ADR-1045).

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type AudioRing, audioRing, audioTargetFrames } from '../../packages/core/src/protocol/audio.ts';
import { writeInput } from '../../packages/core/src/protocol/input.ts';
import {
  A_READ,
  A_WAKE,
  A_WRITE,
  AUDIO_BUDGET_MS,
  AUDIO_SLICE_MS,
  AUDIO_TARGET_DEFAULT_MS,
  AUDIO_TARGET_MIN_MS,
  AUDIO_WAIT_MS,
  CTL_INPUT_FIRST,
  CTL_INPUT_WORDS,
  CTL_STATUS_FIRST,
  I_KEYS_LO,
  MS_PER_SECOND,
  RUN_ERROR,
  RUN_JAMMED,
  RUN_RUNNING,
  S_AUDIO_FILL,
  S_FRAME,
} from '../../packages/core/src/protocol/layout.ts';
import type { StateMessage } from '../../packages/core/src/protocol/messages.ts';
import { PACER_TICK_MS } from '../../packages/core/src/worker/pacer.ts';
import type { SidFactory } from '../../packages/core/src/worker/shell.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host } from './harness.ts';
import { SimWorklet } from './sim-worklet.ts';

/** What init carries as `sidModule`: only the hook reads it. */
const MODULE = { module: 'the SID module' };
const SAMPLE_RATE = 48_000;
const makeEngine: SidFactory = () => new StandInEngine();
/**
 * The cycles of the fake's audio block, an audio block's on the PAL clock at 48,000 Hz, and its frames. The fake gives
 * BLOCK_FRAMES frames for each BLOCK_CYCLES cycles whatever the sample rate: on the clock of 17,734,475 / 18 Hz that is
 * about 48,006 frames a second, about 125 ppm above SAMPLE_RATE, so the loop runs the machine about 125 ppm slower than
 * the worklet's clock, and at 44,100 Hz the fake gives about 8.9% more frames than the rate. A test that asserts the
 * machine's speed on this fake allows for that surplus, or sets `audioBlockCycles` to the block of the rate under test,
 * floor(128 * clock / rate) cycles (docs/designs/sid.md, section 4). The SID engine's own output, about 0.02% above
 * nominal (docs/designs/sid.md, section 5), is a different figure.
 */
const BLOCK_CYCLES = 2627;
const BLOCK_FRAMES = 128;
/** The frames of a slice at SAMPLE_RATE. */
const SLICE_FRAMES = (AUDIO_SLICE_MS * SAMPLE_RATE) / MS_PER_SECOND;
/** The fill at which an iteration runs no slice and waits, at the default latency setting: its target and a slice. */
const GATE = audioTargetFrames(AUDIO_TARGET_DEFAULT_MS, SAMPLE_RATE) + SLICE_FRAMES;
/**
 * The fill each wait finds once the fill settles: the ring takes whole blocks and the worklet whole quanta of the same
 * frames, so it is the first whole number of blocks at or above the target fill and a slice.
 */
const settledFill = (ms: number): number =>
  Math.ceil((audioTargetFrames(ms, SAMPLE_RATE) + SLICE_FRAMES) / BLOCK_FRAMES) * BLOCK_FRAMES;
const FULL = settledFill(AUDIO_TARGET_DEFAULT_MS);
/** A latency setting other than the default, and the fill it settles at. */
const LONG_TARGET_MS = 100;
const LONG_FULL = settledFill(LONG_TARGET_MS);
/** Time for the fill to settle, and the waits of its end that the tests read. */
const SETTLE_MS = 500;
const LAST_WAITS = 100;
const STALL_MS = 300;
const KEYS_WORD = I_KEYS_LO - CTL_INPUT_FIRST;
const TRAP = 'unreachable';

describe('the loop of the audio clock on the shared path', () => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;
  let worklet: SimWorklet;
  let ring: AudioRing;
  let sliceCycles: number;

  const at = (word: number): number => host.status()[word - CTL_STATUS_FIRST] as number;

  /** The frames 1 to `count` as the fake numbers them, or their negatives. */
  const numbered = (count: number, sign: number): number[] => Array.from({ length: count }, (_, i) => sign * (i + 1));

  /** The least and the greatest fill of the last LAST_WAITS waits. */
  const lastFills = (): number[] => {
    const fills = worklet.fills.slice(-LAST_WAITS);
    return [Math.min(...fills), Math.max(...fills)];
  };

  /** Sends audioClock with `running` at SAMPLE_RATE, the rate of init, and waits until the Worker has handled it. */
  const audioClock = async (running: boolean): Promise<void> => {
    host.post({ type: 'audioClock', running, sampleRate: SAMPLE_RATE });
    await host.settle();
  };

  /** Starts the audio clock with the ring holding `frames` frames, as the slices of earlier iterations leave it. */
  const startWithFill = async (frames: number): Promise<void> => {
    await audioClock(true);
    Atomics.store(ring.header, A_WRITE, (Atomics.load(ring.header, A_READ) + frames) | 0);
  };

  /** Starts the audio clock and runs the loop until the fill has settled. */
  const settle = async (): Promise<void> => {
    await audioClock(true);
    timers.runFor(SETTLE_MS);
  };

  /** Stalls the worklet for STALL_MS and lets it go on, then runs the loop until the fill has settled again. */
  const stallWorklet = (): void => {
    worklet.stalled = true;
    timers.runFor(STALL_MS);
    worklet.stalled = false;
    timers.runFor(SETTLE_MS);
  };

  /** Moves the time on by STALL_MS with no task of the Worker's run, as a stalled tab does, while the device plays. */
  const stallWorker = (): void => {
    timers.skip(STALL_MS);
    worklet.catchUp();
  };

  beforeEach(async () => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    machine.audioBlockCycles = BLOCK_CYCLES;
    sliceCycles = Math.floor((AUDIO_SLICE_MS * machine.clockHz) / MS_PER_SECOND);
    host = await Host.start({ mode: 'shared', timers, machine, createSid: makeEngine });
    await host.init({ sidModule: MODULE, sampleRate: SAMPLE_RATE });
    const audio = (host.buffers as { audio: SharedArrayBuffer }).audio;
    ring = audioRing(audio);
    worklet = new SimWorklet(audio, timers, SAMPLE_RATE);
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  });

  afterEach(async () => {
    await host.close();
  });

  it('settles the fill at the target and a slice, to the block', async () => {
    await settle();
    expect(lastFills()).toEqual([FULL, FULL]);
  });

  it('shows the fill it last saw in S_AUDIO_FILL', async () => {
    await settle();
    expect(at(S_AUDIO_FILL)).toBe(FULL);
  });

  it('fills to the target that audioTarget sets', async () => {
    host.post({ type: 'audioTarget', ms: LONG_TARGET_MS });
    await settle();
    expect(lastFills()).toEqual([LONG_FULL, LONG_FULL]);
  });

  it('never runs the machine ahead of real time by more than the target, two slices and a block', async () => {
    await audioClock(true);
    const cycle = machine.cycle;
    const time = timers.time;
    let ahead = Number.NEGATIVE_INFINITY;
    machine.onRun = () => {
      const ms = timers.time - time + AUDIO_TARGET_DEFAULT_MS + 2 * AUDIO_SLICE_MS;
      ahead = Math.max(ahead, machine.cycle - cycle - (ms * machine.clockHz) / MS_PER_SECOND - BLOCK_CYCLES);
    };
    timers.runFor(SETTLE_MS);
    expect(ahead).toBeLessThanOrEqual(0);
  });

  it('gives the worklet the left samples takeAudio gave, in order', async () => {
    await settle();
    expect(worklet.left).toEqual(numbered(worklet.left.length, 1));
  });

  it('gives the worklet the right samples takeAudio gave, in order', async () => {
    await settle();
    expect(worklet.right).toEqual(numbered(worklet.right.length, -1));
  });

  it('writes every frame takeAudio gave while the audio clock paces', async () => {
    await settle();
    expect(ring.header[A_WRITE]).toBe(machine.audioTaken);
  });

  it('runs no cycle while the consumer is stalled and the ring is full', async () => {
    await settle();
    worklet.stalled = true;
    timers.runFor(AUDIO_BUDGET_MS);
    const cycle = machine.cycle;
    timers.runFor(STALL_MS);
    expect(machine.cycle).toBe(cycle);
  });

  it('fills the ring to the target again once a stalled consumer goes on', async () => {
    await settle();
    stallWorklet();
    expect(lastFills()).toEqual([FULL, FULL]);
  });

  it('plays each frame once and in order across a stall of the consumer', async () => {
    await settle();
    stallWorklet();
    expect(worklet.left).toEqual(numbered(worklet.left.length, 1));
  });

  it('publishes every frame of emulation once across a stall of the consumer', async () => {
    await settle();
    stallWorklet();
    expect(at(S_FRAME)).toBe(machine.boundaries - 1);
  });

  it('refills the ring after a stall of the Worker without making up the stalled time', async () => {
    await settle();
    stallWorker();
    const cycle = machine.cycle;
    timers.runYields();
    expect(machine.cycle - cycle).toBeLessThanOrEqual((FULL / BLOCK_FRAMES) * BLOCK_CYCLES + sliceCycles);
  });

  it('fills the ring to the target again after a stall of the Worker', async () => {
    await settle();
    stallWorker();
    timers.runFor(SETTLE_MS);
    expect(lastFills()).toEqual([FULL, FULL]);
  });

  it('plays each frame once and in order across a stall of the Worker', async () => {
    await settle();
    stallWorker();
    timers.runFor(SETTLE_MS);
    expect(worklet.left).toEqual(numbered(worklet.left.length, 1));
  });

  it('publishes every frame of emulation once across a stall of the Worker', async () => {
    await settle();
    stallWorker();
    timers.runFor(SETTLE_MS);
    expect(at(S_FRAME)).toBe(machine.boundaries - 1);
  });

  it('ends an iteration whose slices took AUDIO_BUDGET_MS while the ring is below its target', async () => {
    await audioClock(true);
    machine.onRun = () => timers.skip(AUDIO_BUDGET_MS);
    const cycle = machine.cycle;
    timers.advance(PACER_TICK_MS);
    expect(machine.cycle - cycle).toBe(sliceCycles);
  });

  it('does not wait at the end of an iteration that leaves the ring below its target', async () => {
    await audioClock(true);
    machine.onRun = () => timers.skip(AUDIO_BUDGET_MS);
    timers.advance(PACER_TICK_MS);
    expect(timers.waits).toEqual([]);
  });

  it('yields after an iteration that leaves the ring below its target', async () => {
    await audioClock(true);
    machine.onRun = () => timers.skip(AUDIO_BUDGET_MS);
    timers.advance(PACER_TICK_MS);
    expect(timers.pendingYields).toBe(1);
  });

  it('runs no cycle in an iteration that finds the ring holding the target and a slice', async () => {
    await startWithFill(GATE);
    const cycle = machine.cycle;
    timers.advance(PACER_TICK_MS);
    expect(machine.cycle).toBe(cycle);
  });

  it('waits on A_WAKE in an iteration that finds the ring holding the target and a slice', async () => {
    await startWithFill(GATE);
    timers.advance(PACER_TICK_MS);
    expect(timers.waits.map((wait) => wait.index)).toEqual([A_WAKE]);
  });

  it('runs a slice in an iteration that finds the ring a frame short of the target and a slice', async () => {
    await startWithFill(GATE - 1);
    machine.onRun = () => timers.skip(AUDIO_BUDGET_MS);
    const cycle = machine.cycle;
    timers.advance(PACER_TICK_MS);
    expect(machine.cycle - cycle).toBe(sliceCycles);
  });

  it('waits on A_WAKE once the ring holds the target and a slice', async () => {
    await settle();
    expect(timers.waits.at(-1)?.index).toBe(A_WAKE);
  });

  it('waits for AUDIO_WAIT_MS once the ring holds the target and a slice', async () => {
    await settle();
    expect(timers.waits.at(-1)?.ms).toBe(AUDIO_WAIT_MS);
  });

  it('waits for the A_WAKE it read before its slices, so a quantum during them ends the wait', async () => {
    host.post({ type: 'audioTarget', ms: AUDIO_TARGET_MIN_MS });
    await audioClock(true);
    const seen = Atomics.load(ring.header, A_WAKE);
    machine.onRun = () => {
      Atomics.add(ring.header, A_WAKE, 1);
    };
    timers.advance(PACER_TICK_MS);
    expect(timers.waits.map((wait) => wait.value)).toEqual([seen]);
  });

  it('latches the input before each slice', async () => {
    await audioClock(true);
    const ctl = new Int32Array((host.buffers as { ctl: SharedArrayBuffer }).ctl);
    machine.onRun = () => {
      const words = new Int32Array(CTL_INPUT_WORDS);
      words[KEYS_WORD] = machine.cycle;
      writeInput(ctl, words);
    };
    const cycle = machine.cycle;
    timers.advance(PACER_TICK_MS);
    expect(machine.inputs.length).toBe((machine.cycle - cycle) / sliceCycles - 1);
  });

  it('runs no cycle after pause while the audio clock paces', async () => {
    await settle();
    host.post({ type: 'pause' });
    await host.settle();
    const cycle = machine.cycle;
    timers.runFor(SETTLE_MS);
    expect(machine.cycle).toBe(cycle);
  });

  it('keeps one tick queued after a pause and a run that follow each other', async () => {
    await settle();
    host.post({ type: 'pause' });
    host.post({ type: 'run' });
    await host.settle();
    timers.runFor(SETTLE_MS);
    expect(timers.pendingYields).toBe(1);
  });

  it('posts the jam of a run the audio clock paces', async () => {
    await settle();
    machine.jamNext = true;
    timers.runFor(SETTLE_MS);
    const state = await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_JAMMED);
    expect(state.reason).toBe('jam');
  });

  it('makes the run state 4 where a run the audio clock paces fails', async () => {
    await settle();
    machine.throwNext = new Error(TRAP);
    timers.runFor(SETTLE_MS);
    const state = await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
    expect(state.reason).toBe('error');
  });
});
