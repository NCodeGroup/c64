// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The loop of the audio clock on the transfer path, with a simulated worklet that the shell holds as its audioPort and
// that answers audioStatus: the fill it settles at, how far the machine runs ahead, the frames it posts, a stall of the
// worklet and of the Worker, an empty pool, the wait at the gate, and the switch between the pacers
// (docs/designs/emulator-design.md, sections 4.6, 5 and 7, and ADR-1046).

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { audioTargetFrames } from '../../packages/core/src/protocol/audio.ts';
import {
  AUDIO_BUDGET_MS,
  AUDIO_SLICE_MS,
  AUDIO_TARGET_TRANSFER_MS,
  AUDIO_WAIT_MS,
  CTL_STATUS_FIRST,
  MS_PER_SECOND,
  PACER_AUDIO,
  PACER_TIMER,
  RUN_ERROR,
  RUN_JAMMED,
  RUN_RUNNING,
  S_AUDIO_FILL,
  S_AUDIO_UNDERRUNS,
  S_PACER,
  STATUS_INTERVAL_MS,
} from '../../packages/core/src/protocol/layout.ts';
import type { ErrorMessage, LogMessage, StateMessage } from '../../packages/core/src/protocol/messages.ts';
import { PROTOCOL_VERSION } from '../../packages/core/src/protocol/messages.ts';
import { PACER_TICK_MS } from '../../packages/core/src/worker/pacer.ts';
import type { SidFactory } from '../../packages/core/src/worker/shell.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host } from './harness.ts';
import { SimTransferWorklet } from './sim-transfer-worklet.ts';

/** What init carries as `sidModule`: only the hook reads it. */
const MODULE = { module: 'the SID module' };
const SAMPLE_RATE = 48_000;
/** A rate of the AudioContext other than SAMPLE_RATE, which the stand-in engine takes. */
const OTHER_RATE = 44_100;
const makeEngine: SidFactory = () => new StandInEngine();
/** The cycles of the fake's audio block, an audio block's on the PAL clock at 48,000 Hz, and its frames. */
const BLOCK_CYCLES = 2627;
const BLOCK_FRAMES = 128;
/** The frames of a slice at SAMPLE_RATE. */
const SLICE_FRAMES = (AUDIO_SLICE_MS * SAMPLE_RATE) / MS_PER_SECOND;
/**
 * The fill each iteration ends at once the fill settles: the Worker gives whole blocks and the worklet consumes whole
 * quanta of the same frames, so it is the first whole number of blocks at or above the target fill and a slice.
 */
const settledFill = (ms: number): number =>
  Math.ceil((audioTargetFrames(ms, SAMPLE_RATE) + SLICE_FRAMES) / BLOCK_FRAMES) * BLOCK_FRAMES;
const FULL = settledFill(AUDIO_TARGET_TRANSFER_MS);
/** A latency setting whose target fill is more than the pool's buffers hold, and the fill it settles at. */
const LONG_TARGET_MS = 160;
const LONG_FULL = settledFill(LONG_TARGET_MS);
/** Time for the fill to settle, and the time a stall lasts. */
const SETTLE_MS = 500;
const STALL_MS = 300;
/** The last millisecond of the wait at the gate, at whose end the wait times out. */
const LAST_MS = 1;
/** The cycles the timer pacer runs in 100 ms, as test/worker/shell-run.test.ts has them. */
const TIMER_MS = 100;
const TIMER_CYCLES = 98_524;
/** A `consumed` that the shell refuses, which refuses the whole audioStatus. */
const REFUSED_COUNT = -1;
/** The bytes of a buffer that the pool refuses: an `audio` message's buffer never has so few. */
const ODD_BUFFER_BYTES = 4;
/** An audioStatus that reports `consumed` and gives `buffers` back, with no fill and no underrun. */
const statusOf = (consumed: number, buffers: ArrayBuffer[]): object => ({
  type: 'audioStatus',
  consumed,
  fill: 0,
  underruns: 0,
  buffers,
});
const REQUEST = 7;
const TRAP = 'unreachable';
/** The values of an init's `audioPort` that the shell refuses, which the harness's clone can carry. */
const BAD_PORTS = [
  { name: 'a number', port: 7 },
  { name: 'null', port: null },
  { name: 'an object without postMessage', port: {} },
  { name: 'an object with a string postMessage', port: { postMessage: 'no' } },
];

describe('the loop of the audio clock on the transfer path', () => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;
  let worklet: SimTransferWorklet;
  let sliceCycles: number;

  /** The status word `word` of the last `status` message, once the Worker has handled every message. */
  const at = async (word: number): Promise<number> => {
    await host.settle();
    return host.status()[word - CTL_STATUS_FIRST] as number;
  };

  /** The frames 1 to `count` as the fake numbers them, or their negatives. */
  const numbered = (count: number, sign: number): number[] => Array.from({ length: count }, (_, i) => sign * (i + 1));

  /** Sends audioClock with `running` at SAMPLE_RATE, the rate of init, and waits until the Worker has handled it. */
  const audioClock = async (running: boolean): Promise<void> => {
    host.post({ type: 'audioClock', running, sampleRate: SAMPLE_RATE });
    await host.settle();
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

  /** Keeps the worklet from giving buffers back for STALL_MS, which empties the pool, then lets the loop settle. */
  const emptyPool = (): void => {
    worklet.keepBuffers = true;
    timers.runFor(STALL_MS);
    worklet.keepBuffers = false;
    timers.runFor(SETTLE_MS);
  };

  /**
   * Stalls the worklet once the fill has settled, so no audioStatus comes, and ends the wait at the gate with one last
   * report, so the next wait starts now; then raises the target past the fill, so the iteration after it runs cycles.
   */
  const waitUnanswered = async (): Promise<void> => {
    await settle();
    worklet.stalled = true;
    worklet.report();
    timers.runYields();
    host.post({ type: 'audioTarget', ms: LONG_TARGET_MS });
    await host.settle();
  };

  /** Starts a shell on the transfer path whose init carries `init`, and runs the machine on the timer. */
  const start = async (init: object): Promise<void> => {
    host.deliver({ type: 'init', protocol: PROTOCOL_VERSION, mode: 'transfer', config: {}, ...init });
    await host.waitFor('ready');
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  };

  beforeEach(async () => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    machine.audioBlockCycles = BLOCK_CYCLES;
    sliceCycles = Math.floor((AUDIO_SLICE_MS * machine.clockHz) / MS_PER_SECOND);
    host = await Host.start({ mode: 'transfer', timers, machine, createSid: makeEngine });
    worklet = new SimTransferWorklet(timers, SAMPLE_RATE);
  });

  afterEach(async () => {
    await host.close();
  });

  describe('with an audioPort', () => {
    beforeEach(async () => {
      await start({ audioPort: worklet, sidModule: MODULE, sampleRate: SAMPLE_RATE });
    });

    it('settles the fill at the target of 80 ms and a slice, to the block', async () => {
      await settle();
      expect(await at(S_AUDIO_FILL)).toBe(FULL);
    });

    it('fills to the target that audioTarget sets, past the frames the pool holds', async () => {
      host.post({ type: 'audioTarget', ms: LONG_TARGET_MS });
      await settle();
      expect(await at(S_AUDIO_FILL)).toBe(LONG_FULL);
    });

    it('shows the audio clock in S_PACER once the AudioContext runs', async () => {
      await audioClock(true);
      timers.runFor(STATUS_INTERVAL_MS);
      expect(await at(S_PACER)).toBe(PACER_AUDIO);
    });

    it('never runs the machine ahead of real time by more than the target, two slices and a block', async () => {
      await audioClock(true);
      const cycle = machine.cycle;
      const time = timers.time;
      let ahead = Number.NEGATIVE_INFINITY;
      machine.onRun = () => {
        const ms = timers.time - time + AUDIO_TARGET_TRANSFER_MS + 2 * AUDIO_SLICE_MS;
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

    it('runs no cycle while the worklet is stalled and the fill is at its target', async () => {
      await settle();
      worklet.stalled = true;
      timers.runFor(AUDIO_BUDGET_MS);
      const cycle = machine.cycle;
      timers.runFor(STALL_MS);
      expect(machine.cycle).toBe(cycle);
    });

    it('fills to the target again once a stalled worklet goes on', async () => {
      await settle();
      stallWorklet();
      expect(await at(S_AUDIO_FILL)).toBe(FULL);
    });

    it('plays each frame once and in order across a stall of the worklet', async () => {
      await settle();
      stallWorklet();
      expect(worklet.left).toEqual(numbered(worklet.left.length, 1));
    });

    it('refills after a stall of the Worker without making up the stalled time', async () => {
      await settle();
      stallWorker();
      const cycle = machine.cycle;
      timers.runYields();
      expect(machine.cycle - cycle).toBeLessThanOrEqual((FULL / BLOCK_FRAMES) * BLOCK_CYCLES + sliceCycles);
    });

    it('plays each frame once and in order across a stall of the Worker', async () => {
      await settle();
      stallWorker();
      timers.runFor(SETTLE_MS);
      expect(worklet.left).toEqual(numbered(worklet.left.length, 1));
    });

    it("shows the worklet's underruns in S_AUDIO_UNDERRUNS", async () => {
      await settle();
      stallWorker();
      timers.runFor(SETTLE_MS);
      expect(await at(S_AUDIO_UNDERRUNS)).toBe(worklet.underruns);
    });

    it('runs no cycle while no buffer of the pool is free', async () => {
      await settle();
      worklet.keepBuffers = true;
      timers.runFor(STALL_MS);
      const cycle = machine.cycle;
      timers.runFor(STALL_MS);
      expect(machine.cycle).toBe(cycle);
    });

    it('plays each frame once and in order across an empty pool', async () => {
      await settle();
      emptyPool();
      expect(worklet.left).toEqual(numbered(worklet.left.length, 1));
    });

    it('fills to the target again once the pool has its buffers back', async () => {
      await settle();
      emptyPool();
      expect(await at(S_AUDIO_FILL)).toBe(FULL);
    });

    it('waits at its target with no iteration queued', async () => {
      await settle();
      timers.runYields();
      expect(timers.pendingYields).toBe(0);
    });

    it("queues the next iteration at the worklet's next audioStatus while it waits", async () => {
      await settle();
      timers.runYields();
      worklet.report();
      expect(timers.pendingYields).toBe(1);
    });

    it('keeps waiting at an audioStatus that it refuses as a whole', async () => {
      await settle();
      timers.runYields();
      worklet.onmessage?.({ data: statusOf(REFUSED_COUNT, []) });
      expect(timers.pendingYields).toBe(0);
    });

    it('queues the next iteration at an audioStatus whose buffer it refuses', async () => {
      await settle();
      timers.runYields();
      worklet.onmessage?.({ data: statusOf(worklet.consumed, [new ArrayBuffer(ODD_BUFFER_BYTES)]) });
      expect(timers.pendingYields).toBe(1);
    });

    it('runs no cycle before AUDIO_WAIT_MS where no audioStatus comes', async () => {
      await waitUnanswered();
      const cycle = machine.cycle;
      timers.advance(AUDIO_WAIT_MS - LAST_MS);
      expect(machine.cycle).toBe(cycle);
    });

    it('queues the next iteration after AUDIO_WAIT_MS where no audioStatus comes', async () => {
      await waitUnanswered();
      timers.advance(AUDIO_WAIT_MS - LAST_MS);
      const cycle = machine.cycle;
      timers.advance(LAST_MS);
      expect(machine.cycle).toBeGreaterThan(cycle);
    });

    it('ends an iteration whose slices took AUDIO_BUDGET_MS while the fill is below its target', async () => {
      await audioClock(true);
      machine.onRun = () => timers.skip(AUDIO_BUDGET_MS);
      const cycle = machine.cycle;
      timers.advance(PACER_TICK_MS);
      expect(machine.cycle - cycle).toBe(sliceCycles);
    });

    it('yields after an iteration that leaves the fill below its target', async () => {
      await audioClock(true);
      machine.onRun = () => timers.skip(AUDIO_BUDGET_MS);
      timers.advance(PACER_TICK_MS);
      expect(timers.pendingYields).toBe(1);
    });

    it('runs no cycle after pause while the worklet goes on reporting', async () => {
      await settle();
      host.post({ type: 'pause' });
      await host.settle();
      const cycle = machine.cycle;
      timers.runFor(SETTLE_MS);
      expect(machine.cycle).toBe(cycle);
    });

    it('posts no frame to the worklet while the timer paces', async () => {
      timers.runFor(TIMER_MS);
      expect(worklet.received).toEqual([]);
    });

    it('drops the frames it holds when the audio clock takes over again', async () => {
      await settle();
      await audioClock(false);
      timers.runFor(TIMER_MS);
      const received = worklet.received.length;
      const taken = machine.audioTaken;
      await audioClock(true);
      timers.runFor(SETTLE_MS);
      expect(worklet.received[received]).toBe(taken + 1);
    });

    it('drops the frames it holds where the AudioContext runs at another rate', async () => {
      await settle();
      const received = worklet.received.length;
      const taken = machine.audioTaken;
      host.post({ type: 'audioClock', running: true, sampleRate: OTHER_RATE });
      await host.settle();
      timers.runFor(SETTLE_MS);
      expect(worklet.received[received]).toBe(taken + 1);
    });

    it('keeps the frames it holds where the AudioContext runs on at the same rate', async () => {
      await settle();
      const received = worklet.received.length;
      await audioClock(true);
      timers.runFor(SETTLE_MS);
      expect(worklet.received[received]).toBe(received + 1);
    });

    it('logs a message of the worklet that is not an audioStatus', async () => {
      worklet.onmessage?.({ data: { type: 'audio' } });
      const log = await host.waitFor<LogMessage>('log', (m) => m.level === 'warn');
      expect(log.message).toBe('a message of the worklet is an audioStatus');
    });

    it('closes the audioPort on shutdown', async () => {
      host.post({ type: 'shutdown' });
      await host.waitClosed();
      expect(worklet.closed).toBe(true);
    });

    it('shows the timer in S_PACER until the AudioContext runs', async () => {
      timers.runFor(STATUS_INTERVAL_MS);
      expect(await at(S_PACER)).toBe(PACER_TIMER);
    });

    it('shows the timer in S_PACER again once the AudioContext stops', async () => {
      await audioClock(true);
      await audioClock(false);
      timers.runFor(STATUS_INTERVAL_MS);
      expect(await at(S_PACER)).toBe(PACER_TIMER);
    });

    it('shows 0 in S_AUDIO_FILL once the timer paces again', async () => {
      await settle();
      await audioClock(false);
      timers.runFor(STATUS_INTERVAL_MS);
      expect(await at(S_AUDIO_FILL)).toBe(0);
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

  it('keeps the timer in S_PACER for a machine without a SID', async () => {
    await start({ audioPort: worklet });
    await audioClock(true);
    timers.runFor(STATUS_INTERVAL_MS);
    expect(await at(S_PACER)).toBe(PACER_TIMER);
  });

  it('runs a machine without a SID on the timer while the AudioContext runs', async () => {
    await start({ audioPort: worklet });
    await audioClock(true);
    const cycle = machine.cycle;
    timers.advance(TIMER_MS);
    expect(machine.cycle - cycle).toBe(TIMER_CYCLES);
  });

  it('runs a machine whose init carried no audioPort on the timer while the AudioContext runs', async () => {
    await start({ sidModule: MODULE, sampleRate: SAMPLE_RATE });
    await audioClock(true);
    const cycle = machine.cycle;
    timers.advance(TIMER_MS);
    expect(machine.cycle - cycle).toBe(TIMER_CYCLES);
  });

  it.for(BAD_PORTS)('answers an init whose audioPort is $name with an error of code message', async ({ port }) => {
    host.post({ type: 'init', protocol: PROTOCOL_VERSION, mode: 'transfer', audioPort: port, requestId: REQUEST });
    const error = await host.waitFor<ErrorMessage>('error', (m) => m.requestId === REQUEST);
    expect(error.code).toBe('message');
  });

  it('names the postMessage function in the error of an init whose audioPort has none', async () => {
    host.post({ type: 'init', protocol: PROTOCOL_VERSION, mode: 'transfer', audioPort: {}, requestId: REQUEST });
    const error = await host.waitFor<ErrorMessage>('error', (m) => m.requestId === REQUEST);
    expect(error.message).toBe('audioPort needs a postMessage function');
  });
});
