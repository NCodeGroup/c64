// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's side of the audio: the latency setting it uses, the two links to the worklet, and what it tells the
// Worker and the worklet, in which order, as the AudioContext and the machine start and stop and the setting changes.

import { beforeEach, describe, expect, it } from 'vitest';
import { audioTargetFrames } from '../../packages/core/src/protocol/audio.ts';
import {
  A_SAMPLE_RATE,
  A_STATE,
  A_TARGET,
  AUDIO_HEADER_BYTES,
  AUDIO_RUNNING,
  AUDIO_STOPPED,
  AUDIO_TARGET_MAX_MS,
  AUDIO_TARGET_MIN_MS,
} from '../../packages/core/src/protocol/layout.ts';
import {
  type AudioCommands,
  AudioOutput,
  latencyMs,
  sharedLink,
  transferLink,
  type WorkletState,
} from '../../packages/web/src/audio/output.ts';

const SAMPLE_RATE = 48_000;
const OTHER_RATE = 44_100;
const LATENCY_MS = 50;
const OTHER_MS = 100;
const TARGET = audioTargetFrames(LATENCY_MS, SAMPLE_RATE);
const OTHER_TARGET = audioTargetFrames(OTHER_MS, SAMPLE_RATE);
/** The transfer path's least setting, the time of two `audio` messages, at 48,000 and 44,100 Hz (ADR-1049). */
const TRANSFER_LEAST_MS = 22;
const TRANSFER_LEAST_OTHER_RATE_MS = 24;
/** A setting below the least, one above the greatest, and one that rounds to LATENCY_MS. */
const BELOW_LEAST_MS = 5;
const ABOVE_GREATEST_MS = 500;
const FRACTIONAL_MS = 49.6;
/** A rate so low that two `audio` messages take longer than the greatest setting. */
const LOW_RATE = 3_000;
/** The error of a command the Worker refuses. */
const REFUSAL = new Error('the Worker refuses the command');
/** What the output tells the Worker and the worklet as the audio turns on, and as it turns off. */
const START = [`audioTarget ${LATENCY_MS}`, `audioClock true ${SAMPLE_RATE}`, `link true ${TARGET}`];
const STOP = [`link false ${TARGET}`, `audioClock false ${SAMPLE_RATE}`];
/** What it tells them for the setting OTHER_MS while the audio is on. */
const OTHER_SETTING = [`audioTarget ${OTHER_MS}`, `link true ${OTHER_TARGET}`];

/** Lets the promises settled so far run what waits on them. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Each case of latencyMs: its name, the setting, the rate, whether on the transfer path, and the setting used. */
const LATENCIES: readonly (readonly [string, number, number, boolean, number])[] = [
  ['keeps a setting in the range', LATENCY_MS, SAMPLE_RATE, false, LATENCY_MS],
  ['rounds a setting to a whole millisecond', FRACTIONAL_MS, SAMPLE_RATE, false, LATENCY_MS],
  ['raises a setting below the least to the least', BELOW_LEAST_MS, SAMPLE_RATE, false, AUDIO_TARGET_MIN_MS],
  ['lowers a setting above the greatest to the greatest', ABOVE_GREATEST_MS, SAMPLE_RATE, false, AUDIO_TARGET_MAX_MS],
  [
    'raises a setting one below the least to the least',
    AUDIO_TARGET_MIN_MS - 1,
    SAMPLE_RATE,
    false,
    AUDIO_TARGET_MIN_MS,
  ],
  ['keeps the least setting', AUDIO_TARGET_MIN_MS, SAMPLE_RATE, false, AUDIO_TARGET_MIN_MS],
  ['keeps the greatest setting', AUDIO_TARGET_MAX_MS, SAMPLE_RATE, false, AUDIO_TARGET_MAX_MS],
  [
    'lowers a setting one above the greatest to the greatest',
    AUDIO_TARGET_MAX_MS + 1,
    SAMPLE_RATE,
    false,
    AUDIO_TARGET_MAX_MS,
  ],
  ['gives the least setting for a setting that is no number', Number.NaN, SAMPLE_RATE, false, AUDIO_TARGET_MIN_MS],
  [
    'raises a setting to two messages at 48,000 Hz on the transfer path',
    AUDIO_TARGET_MIN_MS,
    SAMPLE_RATE,
    true,
    TRANSFER_LEAST_MS,
  ],
  [
    'raises a setting to two messages at 44,100 Hz on the transfer path',
    AUDIO_TARGET_MIN_MS,
    OTHER_RATE,
    true,
    TRANSFER_LEAST_OTHER_RATE_MS,
  ],
  ['keeps a setting above two messages on the transfer path', LATENCY_MS, SAMPLE_RATE, true, LATENCY_MS],
  [
    'gives two messages for a setting that is no number on the transfer path',
    Number.NaN,
    SAMPLE_RATE,
    true,
    TRANSFER_LEAST_MS,
  ],
  [
    'holds two messages at a low rate to the greatest setting',
    AUDIO_TARGET_MIN_MS,
    LOW_RATE,
    true,
    AUDIO_TARGET_MAX_MS,
  ],
];

describe('latencyMs', () => {
  it.each(LATENCIES)('%s', (_name, ms, rate, transfer, want) => {
    expect(latencyMs(ms, rate, transfer)).toBe(want);
  });
});

describe('sharedLink', () => {
  let header: Int32Array;

  beforeEach(() => {
    header = new Int32Array(new SharedArrayBuffer(AUDIO_HEADER_BYTES));
  });

  it('writes the sample rate to A_SAMPLE_RATE', () => {
    sharedLink(header, OTHER_RATE)(true, TARGET);
    expect(Atomics.load(header, A_SAMPLE_RATE)).toBe(OTHER_RATE);
  });

  it('writes the target fill to A_TARGET', () => {
    sharedLink(header, SAMPLE_RATE)(true, TARGET);
    expect(Atomics.load(header, A_TARGET)).toBe(TARGET);
  });

  it('writes a running audio to A_STATE', () => {
    sharedLink(header, SAMPLE_RATE)(true, TARGET);
    expect(Atomics.load(header, A_STATE)).toBe(AUDIO_RUNNING);
  });

  it('writes a stopped audio to A_STATE', () => {
    sharedLink(header, SAMPLE_RATE)(true, TARGET);
    sharedLink(header, SAMPLE_RATE)(false, TARGET);
    expect(Atomics.load(header, A_STATE)).toBe(AUDIO_STOPPED);
  });
});

describe('transferLink', () => {
  it('posts the state and the target fill to the worklet', () => {
    const posted: WorkletState[] = [];
    transferLink((message) => posted.push(message))(true, TARGET);
    expect(posted).toEqual([{ type: 'state', running: true, target: TARGET }]);
  });
});

describe('the audio output', () => {
  let calls: string[];
  let failures: unknown[];
  /** What the next audioClock rejects with. */
  let refuse: Error | undefined;
  /** While set, each audioTarget rejects with it. */
  let refuseTarget: Error | undefined;
  /** While set, an audioClock waits for it. */
  let hold: Promise<void> | undefined;
  let output: AudioOutput;

  const commands: AudioCommands = {
    audioClock: async (running, sampleRate) => {
      calls.push(`audioClock ${running} ${sampleRate}`);
      await hold;
      if (refuse !== undefined) {
        const error = refuse;
        refuse = undefined;
        throw error;
      }
    },
    audioTarget: async (ms) => {
      calls.push(`audioTarget ${ms}`);
      if (refuseTarget !== undefined) {
        throw refuseTarget;
      }
    },
  };

  const make = (transfer = false, ms = LATENCY_MS): AudioOutput =>
    new AudioOutput(
      commands,
      (running, target) => calls.push(`link ${running} ${target}`),
      SAMPLE_RATE,
      transfer,
      ms,
      (error) => failures.push(error),
    );

  /** The calls the output made of `name`, which is `audioClock`, `audioTarget` or `link`. */
  const callsOf = (name: string): string[] => calls.filter((call) => call.startsWith(`${name} `));

  /** Turns the audio on: the AudioContext and the machine run. */
  const start = async (): Promise<void> => {
    output.setContextRunning(true);
    output.setMachineRunning(true);
    await settle();
  };

  /** Holds each audioClock until the function it returns is called. */
  const holdClock = (): (() => void) => {
    let release = (): void => {};
    hold = new Promise((resolve) => {
      release = resolve;
    });
    return () => {
      hold = undefined;
      release();
    };
  };

  beforeEach(() => {
    calls = [];
    failures = [];
    refuse = undefined;
    refuseTarget = undefined;
    hold = undefined;
    output = make();
  });

  it('tells nothing while only the AudioContext runs', async () => {
    output.setContextRunning(true);
    await settle();
    expect(calls).toEqual([]);
  });

  it('tells nothing while only the machine runs', async () => {
    output.setMachineRunning(true);
    await settle();
    expect(calls).toEqual([]);
  });

  it('tells the Worker the setting and the start, then the worklet, once both run', async () => {
    await start();
    expect(calls).toEqual(START);
  });

  it('tells the worklet the stop, then the Worker, once the machine stops', async () => {
    await start();
    output.setMachineRunning(false);
    await settle();
    expect(calls).toEqual([...START, ...STOP]);
  });

  it('tells the worklet the stop, then the Worker, once the AudioContext stops', async () => {
    await start();
    output.setContextRunning(false);
    await settle();
    expect(calls).toEqual([...START, ...STOP]);
  });

  it('starts again after a stop', async () => {
    await start();
    output.setMachineRunning(false);
    output.setMachineRunning(true);
    await settle();
    expect(calls).toEqual([...START, ...STOP, ...START]);
  });

  it('tells a new setting to the Worker and the worklet while the audio is on', async () => {
    await start();
    output.setLatency(OTHER_MS);
    await settle();
    expect(calls).toEqual([...START, ...OTHER_SETTING]);
  });

  it('tells nothing for the setting in use', async () => {
    await start();
    output.setLatency(LATENCY_MS);
    await settle();
    expect(calls).toEqual(START);
  });

  it('keeps a setting made while the audio is off for the start', async () => {
    output.setLatency(OTHER_MS);
    await start();
    expect(calls).toEqual([`audioTarget ${OTHER_MS}`, `audioClock true ${SAMPLE_RATE}`, `link true ${OTHER_TARGET}`]);
  });

  it('gives the setting in use as its latency', () => {
    output.setLatency(OTHER_MS);
    expect(output.latency).toBe(OTHER_MS);
  });

  it('holds its first setting to the range of the transfer path', () => {
    expect(make(true, AUDIO_TARGET_MIN_MS).latency).toBe(TRANSFER_LEAST_MS);
  });

  it('holds a new setting to the range', () => {
    output.setLatency(BELOW_LEAST_MS);
    expect(output.latency).toBe(AUDIO_TARGET_MIN_MS);
  });

  it('stops after a start that was on its way as the machine stopped', async () => {
    const release = holdClock();
    await start();
    output.setMachineRunning(false);
    release();
    await settle();
    expect(calls).toEqual([...START, ...STOP]);
  });

  it('tells a setting made while a start was on its way', async () => {
    const release = holdClock();
    await start();
    output.setLatency(OTHER_MS);
    release();
    await settle();
    expect(calls).toEqual([...START, ...OTHER_SETTING]);
  });

  it('hands the error of a start the Worker refuses to fail', async () => {
    refuse = REFUSAL;
    await start();
    expect(failures).toEqual([REFUSAL]);
  });

  it('tells the worklet nothing where the Worker refuses the start', async () => {
    refuse = REFUSAL;
    await start();
    expect(calls).toEqual(START.slice(0, -1));
  });

  it('hands the error of a setting the Worker refuses at the start to fail', async () => {
    refuseTarget = REFUSAL;
    await start();
    expect(failures).toEqual([REFUSAL]);
  });

  it('tells the Worker no start where it refuses the setting', async () => {
    refuseTarget = REFUSAL;
    await start();
    expect(callsOf('audioClock')).toEqual([]);
  });

  it('tells the worklet nothing where the Worker refuses the setting', async () => {
    refuseTarget = REFUSAL;
    await start();
    expect(callsOf('link')).toEqual([]);
  });

  it('hands the error of a setting the Worker refuses while the audio is on to fail', async () => {
    await start();
    refuseTarget = REFUSAL;
    output.setLatency(OTHER_MS);
    await settle();
    expect(failures).toEqual([REFUSAL]);
  });

  it('tells the worklet nothing of a setting the Worker refuses while the audio is on', async () => {
    await start();
    refuseTarget = REFUSAL;
    output.setLatency(OTHER_MS);
    await settle();
    expect(calls).toEqual([...START, `audioTarget ${OTHER_MS}`]);
  });

  it('tells the setting again at the next change after the Worker refused it while the audio is on', async () => {
    await start();
    refuseTarget = REFUSAL;
    output.setLatency(OTHER_MS);
    await settle();
    refuseTarget = undefined;
    output.setLatency(OTHER_MS);
    await settle();
    expect(calls).toEqual([...START, `audioTarget ${OTHER_MS}`, ...OTHER_SETTING]);
  });

  it('starts at the next change after a setting the Worker refused at the start', async () => {
    refuseTarget = REFUSAL;
    await start();
    refuseTarget = undefined;
    output.setMachineRunning(true);
    await settle();
    expect(calls).toEqual([`audioTarget ${LATENCY_MS}`, ...START]);
  });

  it('starts at the next change after a start the Worker refused', async () => {
    refuse = REFUSAL;
    await start();
    output.setMachineRunning(true);
    await settle();
    expect(calls).toEqual([...START.slice(0, -1), ...START]);
  });
});
