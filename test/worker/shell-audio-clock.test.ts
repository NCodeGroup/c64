// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The commands audioClock and audioTarget: on the shared path the shell checks their shapes and gives the SID the
// AudioContext's rate, and on the transfer path it answers both with unsupported (docs/designs/emulator-design.md,
// section 5, and docs/designs/sid.md, sections 4 and 8).

import { afterEach, describe, expect, it } from 'vitest';
import {
  AUDIO_TARGET_DEFAULT_MS,
  AUDIO_TARGET_MAX_MS,
  AUDIO_TARGET_MIN_MS,
  RUN_ERROR,
  RUN_PAUSED,
  RUN_RUNNING,
} from '../../packages/core/src/protocol/layout.ts';
import type {
  ErrorMessage,
  OkMessage,
  StateMessage,
  TransportMode,
} from '../../packages/core/src/protocol/messages.ts';
import { SID_RATE_MAX, SID_RATE_MIN } from '../../packages/core/src/sid/engine.ts';
import type { SidFactory } from '../../packages/core/src/worker/shell.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host } from './harness.ts';

/** What init carries as `sidModule`: only the hook reads it. */
const MODULE = { module: 'the SID module' };
/** The rate of init. */
const SAMPLE_RATE = 44_100;
/** The AudioContext's rate where it is not the rate of init. */
const OTHER_RATE = 48_000;
/** A third rate, which an audioClock gives while the SID module's instance is spent. */
const SPENT_RATE = 32_000;
/** A rate within the engine's range that a test has the fake machine refuse, as a RangeError of the engine. */
const REFUSED_RATE = 22_050;
const RATE_REFUSAL = `the SID module refused a sample rate of ${REFUSED_RATE} Hz`;
/** The text of the exception that fails a call, as a trap of the SID module throws it. */
const TRAP = 'unreachable';
/** The frames the SID holds when an audioClock arrives. */
const HELD_FRAMES = 300;
/** The requestId of the command whose answer a test reads. */
const REQUEST = 5;
/** The greatest rate an Int32 holds, the greatest the shape of an audioClock takes. */
const GREATEST_INT32 = 2 ** 31 - 1;

const makeEngine: SidFactory = () => new StandInEngine();

/**
 * One shape of a command that the shell refuses: with an `error` of code `message` on the shared path, and with
 * `unsupported` on the transfer path.
 */
interface Refusal {
  readonly name: string;
  /** The command's fields besides its type. */
  readonly fields: object;
}

const CLOCK_REFUSALS: readonly Refusal[] = [
  { name: 'running is missing', fields: { sampleRate: OTHER_RATE } },
  { name: 'running is a string', fields: { running: 'true', sampleRate: OTHER_RATE } },
  { name: 'sampleRate is missing', fields: { running: true } },
  { name: 'sampleRate is a string', fields: { running: true, sampleRate: '48000' } },
  { name: 'sampleRate is 0', fields: { running: true, sampleRate: 0 } },
  { name: 'sampleRate is negative', fields: { running: true, sampleRate: -OTHER_RATE } },
  { name: 'sampleRate is not whole', fields: { running: true, sampleRate: OTHER_RATE + 0.5 } },
  { name: 'sampleRate is past Int32', fields: { running: true, sampleRate: GREATEST_INT32 + 1 } },
];

const TARGET_REFUSALS: readonly Refusal[] = [
  { name: 'ms is missing', fields: {} },
  { name: 'ms is a string', fields: { ms: '50' } },
  { name: 'ms is below the least setting', fields: { ms: AUDIO_TARGET_MIN_MS - 0.5 } },
  { name: 'ms is above the greatest setting', fields: { ms: AUDIO_TARGET_MAX_MS + 0.5 } },
  { name: 'ms is NaN', fields: { ms: Number.NaN } },
];

/** The whole rate next below the engine's range, SID_RATE_MIN to SID_RATE_MAX. */
const BELOW_RANGE = SID_RATE_MIN - 1;
/** The whole rate next above the engine's range. */
const ABOVE_RANGE = SID_RATE_MAX + 1;
/** The text of the error that answers a rate outside the engine's range. */
const RANGE_REFUSAL = `audioClock needs sampleRate from ${SID_RATE_MIN} to ${SID_RATE_MAX} hertz for the SID`;

/** A rate of an audioClock, named for where it lies against the engine's range. */
interface RateCase {
  readonly name: string;
  readonly rate: number;
}

const OUT_OF_RANGE: readonly RateCase[] = [
  { name: 'below', rate: BELOW_RANGE },
  { name: 'above', rate: ABOVE_RANGE },
];

const RANGE_ENDS: readonly RateCase[] = [
  { name: 'least', rate: SID_RATE_MIN },
  { name: 'greatest', rate: SID_RATE_MAX },
];

describe('audioClock and audioTarget', () => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;

  afterEach(async () => {
    await host.close();
  });

  /** Starts a shell on `mode` whose hook makes a new engine at each call, and sends init with `init`. */
  const start = async (mode: TransportMode, init: object = { sidModule: MODULE, sampleRate: SAMPLE_RATE }) => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    host = await Host.start({ mode, timers, machine, createSid: makeEngine });
    await host.init(init);
  };

  /** Sends a command of `type` with `fields` and REQUEST, and gives its answer: `ok`, or the code of its `error`. */
  const answerTo = async (type: string, fields: object): Promise<string> => {
    host.post({ type, requestId: REQUEST, ...fields });
    await host.settle();
    const reply = host.messages.find(
      (m): m is OkMessage | ErrorMessage => (m.type === 'ok' || m.type === 'error') && m.requestId === REQUEST,
    );
    if (reply === undefined) return 'none';
    return reply.type === 'ok' ? 'ok' : reply.code;
  };

  /** Starts a shell on the shared path, sends init with `init` and powers the machine on. */
  const startPowered = async (init?: object) => {
    await start('shared', init);
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
  };

  /** Runs the machine and waits for the run state 2. */
  const run = async () => {
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  };

  /**
   * Fails the next run with TRAP, as a trap of the SID module does, and waits for the run state 4: the tick that runs
   * is the timer's or, while the audio clock paces, a yield's.
   */
  const failRun = async () => {
    machine.throwNext = new Error(TRAP);
    await run();
    timers.advance(4);
    timers.runYields();
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
  };

  /** Powers the machine on again and waits until the Worker has handled it. */
  const powerOn = async () => {
    host.post({ type: 'power', on: true });
    await host.settle();
  };

  /** The rate of each SID the machine attached, oldest first. */
  const attachedRates = () => machine.sids.map((sid) => sid.sampleRate);

  it('answers audioClock with ok on the shared path', async () => {
    await start('shared');
    expect(await answerTo('audioClock', { running: true, sampleRate: SAMPLE_RATE })).toBe('ok');
  });

  it('answers audioTarget with ok on the shared path', async () => {
    await start('shared');
    expect(await answerTo('audioTarget', { ms: AUDIO_TARGET_DEFAULT_MS })).toBe('ok');
  });

  it('answers audioClock with unsupported on the transfer path', async () => {
    await start('transfer');
    expect(await answerTo('audioClock', { running: true, sampleRate: SAMPLE_RATE })).toBe('unsupported');
  });

  it('answers audioTarget with unsupported on the transfer path', async () => {
    await start('transfer');
    expect(await answerTo('audioTarget', { ms: AUDIO_TARGET_DEFAULT_MS })).toBe('unsupported');
  });

  it('passes no rate to setSampleRate on the transfer path', async () => {
    await start('transfer');
    await answerTo('audioClock', { running: true, sampleRate: OTHER_RATE });
    expect(machine.sampleRates).toEqual([]);
  });

  it.for(CLOCK_REFUSALS)('answers an audioClock where $name with unsupported on the transfer path', async (refusal) => {
    await start('transfer');
    expect(await answerTo('audioClock', refusal.fields)).toBe('unsupported');
  });

  it.for(TARGET_REFUSALS)(
    'answers an audioTarget where $name with unsupported on the transfer path',
    async (refusal) => {
      await start('transfer');
      expect(await answerTo('audioTarget', refusal.fields)).toBe('unsupported');
    },
  );

  // Without a SID, setSidRate refuses no rate, so only the shape check of audioClock answers these with message.
  it.for(CLOCK_REFUSALS)('answers an audioClock where $name with message without a SID', async (refusal) => {
    await start('shared', {});
    expect(await answerTo('audioClock', refusal.fields)).toBe('message');
  });

  it('answers an audioClock of the greatest Int32 rate with ok without a SID', async () => {
    await start('shared', {});
    expect(await answerTo('audioClock', { running: true, sampleRate: GREATEST_INT32 })).toBe('ok');
  });

  it.for(CLOCK_REFUSALS)('passes no rate to setSampleRate where $name', async (refusal) => {
    await start('shared');
    await answerTo('audioClock', refusal.fields);
    expect(machine.sampleRates).toEqual([]);
  });

  it.for(TARGET_REFUSALS)('answers an audioTarget where $name with message', async (refusal) => {
    await start('shared');
    expect(await answerTo('audioTarget', refusal.fields)).toBe('message');
  });

  it('answers an audioTarget of the least setting with ok', async () => {
    await start('shared');
    expect(await answerTo('audioTarget', { ms: AUDIO_TARGET_MIN_MS })).toBe('ok');
  });

  it('answers an audioTarget of the greatest setting with ok', async () => {
    await start('shared');
    expect(await answerTo('audioTarget', { ms: AUDIO_TARGET_MAX_MS })).toBe('ok');
  });

  it("passes a rate other than the SID's to setSampleRate", async () => {
    await start('shared');
    await answerTo('audioClock', { running: true, sampleRate: OTHER_RATE });
    expect(machine.sampleRates).toEqual([OTHER_RATE]);
  });

  it('passes a rate the SID has taken to setSampleRate no second time', async () => {
    await start('shared');
    host.post({ type: 'audioClock', running: true, sampleRate: OTHER_RATE });
    host.post({ type: 'audioClock', running: true, sampleRate: OTHER_RATE });
    await host.settle();
    expect(machine.sampleRates).toEqual([OTHER_RATE]);
  });

  it('passes the rate of init to setSampleRate not at all', async () => {
    await start('shared');
    await answerTo('audioClock', { running: true, sampleRate: SAMPLE_RATE });
    expect(machine.sampleRates).toEqual([]);
  });

  it('passes no rate to setSampleRate while the AudioContext is stopped', async () => {
    await start('shared');
    await answerTo('audioClock', { running: false, sampleRate: OTHER_RATE });
    expect(machine.sampleRates).toEqual([]);
  });

  it('drops the frames the SID held at the old rate', async () => {
    await start('shared');
    machine.audioHeld = HELD_FRAMES;
    await answerTo('audioClock', { running: true, sampleRate: OTHER_RATE });
    expect(machine.audioHeld).toBe(0);
  });

  it("keeps the frames the SID holds where the rate is the SID's", async () => {
    await start('shared');
    machine.audioHeld = HELD_FRAMES;
    await answerTo('audioClock', { running: true, sampleRate: SAMPLE_RATE });
    expect(machine.audioHeld).toBe(HELD_FRAMES);
  });

  it('answers a rate the engine refuses with an error of code message that names it', async () => {
    await start('shared');
    machine.refuseRate = new RangeError(RATE_REFUSAL);
    host.post({ type: 'audioClock', running: true, sampleRate: REFUSED_RATE, requestId: REQUEST });
    const error = await host.waitFor<ErrorMessage>('error', (m) => m.requestId === REQUEST);
    expect([error.code, error.message]).toEqual(['message', RATE_REFUSAL]);
  });

  it('keeps the frames the SID holds where the engine refuses the rate', async () => {
    await start('shared');
    machine.audioHeld = HELD_FRAMES;
    machine.refuseRate = new RangeError(RATE_REFUSAL);
    await answerTo('audioClock', { running: true, sampleRate: REFUSED_RATE });
    expect(machine.audioHeld).toBe(HELD_FRAMES);
  });

  it('keeps the machine running where the engine refuses the rate', async () => {
    await startPowered();
    await run();
    machine.refuseRate = new RangeError(RATE_REFUSAL);
    await answerTo('audioClock', { running: true, sampleRate: REFUSED_RATE });
    const cycle = machine.cycle;
    timers.advance(4);
    expect(machine.cycle).toBeGreaterThan(cycle);
  });

  it('attaches the instance after a failed run at the rate an audioClock gave the SID', async () => {
    await startPowered();
    await answerTo('audioClock', { running: true, sampleRate: OTHER_RATE });
    await failRun();
    await powerOn();
    expect(attachedRates()).toEqual([SAMPLE_RATE, OTHER_RATE]);
  });

  it('attaches the instance after a failed run at the old rate where the engine refused the new one', async () => {
    await startPowered();
    machine.refuseRate = new RangeError(RATE_REFUSAL);
    await answerTo('audioClock', { running: true, sampleRate: REFUSED_RATE });
    machine.refuseRate = undefined;
    await failRun();
    await powerOn();
    expect(attachedRates()).toEqual([SAMPLE_RATE, SAMPLE_RATE]);
  });

  it('answers an audioClock with ok while the instance is spent', async () => {
    await startPowered();
    await failRun();
    expect(await answerTo('audioClock', { running: true, sampleRate: SPENT_RATE })).toBe('ok');
  });

  it('passes no rate to setSampleRate while the instance is spent', async () => {
    await startPowered();
    await failRun();
    await answerTo('audioClock', { running: true, sampleRate: SPENT_RATE });
    expect(machine.sampleRates).toEqual([]);
  });

  it('attaches the instance after a failed run at the rate an audioClock gave while it was spent', async () => {
    await startPowered();
    await failRun();
    await answerTo('audioClock', { running: true, sampleRate: SPENT_RATE });
    await powerOn();
    expect(attachedRates()).toEqual([SAMPLE_RATE, SPENT_RATE]);
  });

  it('answers an audioClock with ok where init attached no SID', async () => {
    await start('shared', {});
    expect(await answerTo('audioClock', { running: true, sampleRate: OTHER_RATE })).toBe('ok');
  });

  it('passes no rate to setSampleRate where init attached no SID', async () => {
    await start('shared', {});
    await answerTo('audioClock', { running: true, sampleRate: OTHER_RATE });
    expect(machine.sampleRates).toEqual([]);
  });

  it('answers a fault of setSampleRate with internal', async () => {
    await startPowered();
    machine.refuseRate = new Error(TRAP);
    host.post({ type: 'audioClock', running: true, sampleRate: OTHER_RATE, requestId: REQUEST });
    const error = await host.waitFor<ErrorMessage>('error', (m) => m.requestId === REQUEST);
    expect([error.code, error.message]).toEqual(['internal', TRAP]);
  });

  it('makes the run state 4 where setSampleRate fails with internal', async () => {
    await startPowered();
    await run();
    machine.refuseRate = new Error(TRAP);
    host.post({ type: 'audioClock', running: true, sampleRate: OTHER_RATE });
    const state = await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
    expect([state.runState, state.reason]).toEqual([RUN_ERROR, 'error']);
  });

  it('attaches the instance after setSampleRate fails with internal at the rate the SID last took', async () => {
    await startPowered();
    machine.refuseRate = new Error(TRAP);
    await answerTo('audioClock', { running: true, sampleRate: OTHER_RATE });
    machine.refuseRate = undefined;
    await powerOn();
    expect(attachedRates()).toEqual([SAMPLE_RATE, SAMPLE_RATE]);
  });

  it.for(OUT_OF_RANGE)("answers a rate $name the engine's range with message", async ({ rate }) => {
    await start('shared');
    expect(await answerTo('audioClock', { running: true, sampleRate: rate })).toBe('message');
  });

  it("names the engine's range in the error of a rate outside it", async () => {
    await start('shared');
    host.post({ type: 'audioClock', running: true, sampleRate: BELOW_RANGE, requestId: REQUEST });
    const error = await host.waitFor<ErrorMessage>('error', (m) => m.requestId === REQUEST);
    expect(error.message).toBe(RANGE_REFUSAL);
  });

  it.for(OUT_OF_RANGE)("passes a rate $name the engine's range to setSampleRate not at all", async ({ rate }) => {
    await start('shared');
    await answerTo('audioClock', { running: true, sampleRate: rate });
    expect(machine.sampleRates).toEqual([]);
  });

  it.for(OUT_OF_RANGE)("keeps the frames the SID holds where a rate is $name the engine's range", async ({ rate }) => {
    await start('shared');
    machine.audioHeld = HELD_FRAMES;
    await answerTo('audioClock', { running: true, sampleRate: rate });
    expect(machine.audioHeld).toBe(HELD_FRAMES);
  });

  it.for(RANGE_ENDS)("passes the $name rate of the engine's range to setSampleRate", async ({ rate }) => {
    await start('shared');
    await answerTo('audioClock', { running: true, sampleRate: rate });
    expect(machine.sampleRates).toEqual([rate]);
  });

  it("answers a rate outside the engine's range with ok while the AudioContext is stopped", async () => {
    await start('shared');
    expect(await answerTo('audioClock', { running: false, sampleRate: BELOW_RANGE })).toBe('ok');
  });

  it("answers a rate outside the engine's range with ok where init attached no SID", async () => {
    await start('shared', {});
    expect(await answerTo('audioClock', { running: true, sampleRate: BELOW_RANGE })).toBe('ok');
  });

  it.for(OUT_OF_RANGE)(
    "answers a rate $name the engine's range with message while the instance is spent",
    async ({ rate }) => {
      await startPowered();
      await failRun();
      expect(await answerTo('audioClock', { running: true, sampleRate: rate })).toBe('message');
    },
  );

  it.for(OUT_OF_RANGE)(
    "attaches the instance after a failed run at the old rate where a rate $name the engine's range came while spent",
    async ({ rate }) => {
      await startPowered();
      await failRun();
      await answerTo('audioClock', { running: true, sampleRate: rate });
      await powerOn();
      expect(attachedRates()).toEqual([SAMPLE_RATE, SAMPLE_RATE]);
    },
  );
});
