// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The worklet's player against the Worker's audio loop on both paths, on a simulated audio clock
// (docs/designs/emulator-design.md, sections 4.6 and 7, ADR-1046 and ADR-1049): a sound card at its nominal rate, 0.3%
// fast and 0.3% slow, one that renders eight quanta at a time, and a stall of the Worker and its recovery, each at the
// path's default latency. The fake machine numbers its frames, n on the left and -n on the right, and the resampler
// keeps a line a line, so each sample played is the place in the machine's frames it was read at: a frame dropped or
// doubled would show as a step of 2 or of 0.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { audioTargetFrames } from '../../packages/core/src/protocol/audio.ts';
import {
  A_STATE,
  A_TARGET,
  A_UNDERRUNS,
  AUDIO_RUNNING,
  AUDIO_TARGET_DEFAULT_MS,
  AUDIO_TARGET_TRANSFER_MS,
  CTL_STATUS_FIRST,
  MS_PER_SECOND,
  RUN_RUNNING,
  S_AUDIO_RATIO_PPM,
  S_AUDIO_UNDERRUNS,
  S_WARNINGS,
  STATUS_INTERVAL_MS,
  TRANSFER_AUDIO_FRAMES,
  WARN_UNDERRUN,
} from '../../packages/core/src/protocol/layout.ts';
import { PROTOCOL_VERSION, type StateMessage, type TransportMode } from '../../packages/core/src/protocol/messages.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import type { SidFactory } from '../../packages/core/src/worker/shell.ts';
import { STATUS_QUANTA } from '../../packages/web/src/audio/transfer-feed.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from '../worker/fake-machine.ts';
import { FakeTimers } from '../worker/fake-timers.ts';
import { Host } from '../worker/harness.ts';
import { QUANTUM_FRAMES, SharedDevice, type SimDevice, TransferDevice } from './sim-audio.ts';

const MODULE = { module: 'the SID module' };
const SAMPLE_RATE = 48_000;
const makeEngine: SidFactory = () => new StandInEngine();
/** The cycles of the fake's audio block of 128 frames, an audio block's on the PAL clock at 48,000 Hz. */
const BLOCK_CYCLES = 2627;
const BLOCK_FRAMES = 128;
const PPM = 1_000_000;
/** A sound card's clock error, 0.3%. */
const CARD_ERROR = 0.003;
/** The quanta a device with a large buffer renders at a time. */
const BURST = 8;
/** The time a run takes, the time it has to settle, and when and how long its Worker stalls, in milliseconds. */
const RUN_MS = 10_000;
const SETTLE_MS = 2_000;
const STALL_AT_MS = 6_000;
const STALL_MS = 300;
/** The most the ratio moves from 1 on a steady device, 0.1%, and the most the drift control lets it, 0.5%. */
const STEADY_PPM = 1_000;
const LIMIT_PPM = 5_000;
/** The machine's speed may differ from the card's by what the whole blocks of the measurement leave open. */
const SPEED_TOLERANCE_PPM = 500;
/** The frames of silence a stall of STALL_MS leaves at least at either path's default latency: those of 200 ms. */
const STALL_SILENT_FRAMES = 9_600;
/** The frames the device renders over a stall of STALL_MS. */
const STALL_FRAMES = (STALL_MS * SAMPLE_RATE) / MS_PER_SECOND;
/** The bounds of a step between two samples played: 1, the ratio's 0.5% and the rounding of a Float32 either way. */
const STEP_MIN = 0.9;
const STEP_MAX = 1.1;
/**
 * The quanta of a status interval, a burst and a report: the ratio that `S_AUDIO_RATIO_PPM` shows at the end of a run
 * is the `A_RATIO_PPM` of one of the last RECENT_QUANTA quanta.
 */
const RECENT_QUANTA =
  Math.ceil((STATUS_INTERVAL_MS * SAMPLE_RATE) / MS_PER_SECOND / QUANTUM_FRAMES) + BURST + STATUS_QUANTA;
/** A run of the simulation on a loaded machine. */
const SIM_TIMEOUT = 30_000;

/** What a run leaves for the tests to read. */
interface Outcome {
  /** The least and the greatest `A_RATIO_PPM` of the run after SETTLE_MS, and of the whole run. */
  settled: [number, number];
  ratios: [number, number];
  /** The machine's speed against its own clock over the frames played after SETTLE_MS, in parts per million. */
  speedPpm: number;
  /** `A_UNDERRUNS` at the end, and a second after the stall. */
  underruns: number;
  underrunsAfterStall: number;
  /** The frames of silence played. */
  silent: number;
  /** The least and the greatest step between two samples played one after the other, silence aside. */
  steps: [number, number];
  /** The frames played whose right sample is not the left one's negative. */
  unpaired: number;
  /** `S_WARNINGS` two status ticks after the stall, and at the end, and `S_AUDIO_UNDERRUNS` at the end. */
  warningsAfterStall: number;
  warningsAtEnd: number;
  statusUnderruns: number;
  /** `S_AUDIO_RATIO_PPM` at the end, and the least and the greatest `A_RATIO_PPM` of the last RECENT_QUANTA quanta. */
  statusRatio: number;
  recentRatios: [number, number];
}

interface Scenario {
  /** The card's clock error, as a part of its rate. */
  error?: number;
  burst?: number;
  stall?: boolean;
}

/** Each path, at its default latency, and the frames by which the ring may fall short of the target at a stall. */
const PATHS: readonly { path: TransportMode; ms: number; short: number }[] = [
  // The Worker tops the shared ring up to its gate, the target and a slice, before every wait.
  { path: 'shared', ms: AUDIO_TARGET_DEFAULT_MS, short: 0 },
  // The Worker holds back up to a message's frames, and paces by a report up to STATUS_QUANTA quanta old.
  { path: 'transfer', ms: AUDIO_TARGET_TRANSFER_MS, short: TRANSFER_AUDIO_FRAMES + STATUS_QUANTA * QUANTUM_FRAMES },
];

/**
 * The machine's speed against its own clock where it runs a block for each block the card plays: the fake's block is
 * BLOCK_FRAMES frames in BLOCK_CYCLES cycles, and the card plays SAMPLE_RATE frames, and its error, a second.
 */
function cardSpeed({ error = 0 }: Scenario): number {
  return ((BLOCK_CYCLES / BLOCK_FRAMES) * SAMPLE_RATE * (1 + error)) / PAL_PHI2_HZ;
}

function span(values: readonly number[]): [number, number] {
  return [values.reduce((a, b) => Math.min(a, b)), values.reduce((a, b) => Math.max(a, b))];
}

describe.each(PATHS)("the worklet's player on the $path path", ({ path, ms, short }) => {
  const target = audioTargetFrames(ms, SAMPLE_RATE);
  /**
   * The frames of silence a stall of STALL_MS leaves at most: its frames less the fill the ring holds as the stall
   * starts, at least the target less `short`, which it plays first, and a quantum for where the stall falls among the
   * quanta.
   */
  const stallSilentMax = STALL_FRAMES - (target - short) + QUANTUM_FRAMES;
  /** The underruns a stall of STALL_MS counts at most: the quanta of that silence, a part of one counted whole. */
  const stallUnderrunsMax = Math.ceil(stallSilentMax / QUANTUM_FRAMES);
  let hosts: Host[] = [];

  afterAll(async () => {
    await Promise.all(hosts.map((host) => host.close()));
    hosts = [];
  });

  /**
   * Starts the machine on the path and turns the page's audio on as the page does: `audioClock` first, and once the
   * Worker has answered it the worklet's state, in the ring's header on the shared path and through the feed on the
   * transfer path.
   */
  async function start(
    timers: FakeTimers,
    deviceRate: number,
    burst: number,
  ): Promise<{ host: Host; device: SimDevice }> {
    const machine = new FakeMachine();
    machine.audioBlockCycles = BLOCK_CYCLES;
    const host = await Host.start({ mode: path, timers, machine, createSid: makeEngine });
    hosts.push(host);
    let device: SimDevice;
    let transfer: TransferDevice | undefined;
    if (path === 'shared') {
      await host.init({ sidModule: MODULE, sampleRate: SAMPLE_RATE });
      device = new SharedDevice((host.buffers as { audio: SharedArrayBuffer }).audio, timers, deviceRate, burst);
    } else {
      transfer = new TransferDevice(timers, SAMPLE_RATE, deviceRate, burst);
      device = transfer;
      host.deliver({
        type: 'init',
        protocol: PROTOCOL_VERSION,
        mode: path,
        config: {},
        audioPort: transfer,
        sidModule: MODULE,
        sampleRate: SAMPLE_RATE,
      });
      await host.waitFor('ready');
    }
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
    host.post({ type: 'audioClock', running: true, sampleRate: SAMPLE_RATE });
    await host.settle();
    if (transfer !== undefined) {
      transfer.feed.control(true, target);
    } else {
      Atomics.store(device.ring.header, A_TARGET, target);
      Atomics.store(device.ring.header, A_STATE, AUDIO_RUNNING);
    }
    return { host, device };
  }

  /** Runs the machine on the audio clock of a device for RUN_MS and reads what it left. */
  async function run({ error = 0, burst = 1, stall = false }: Scenario): Promise<Outcome> {
    const timers = new FakeTimers();
    const { host, device } = await start(timers, SAMPLE_RATE * (1 + error), burst);
    const { header } = device.ring;
    const word = async (index: number): Promise<number> => {
      await host.settle();
      return host.status()[index - CTL_STATUS_FIRST] as number;
    };
    timers.runFor(SETTLE_MS);
    const settledAt = device.ratios.length;
    timers.runFor(STALL_AT_MS - SETTLE_MS);
    if (stall) {
      timers.skip(STALL_MS);
      device.catchUp();
    }
    timers.runFor(2 * STATUS_INTERVAL_MS);
    const warningsAfterStall = await word(S_WARNINGS);
    timers.runFor(MS_PER_SECOND);
    const underrunsAfterStall = Atomics.load(header, A_UNDERRUNS);
    timers.runFor(RUN_MS - STALL_AT_MS - MS_PER_SECOND - 2 * STATUS_INTERVAL_MS);
    const played = device.left.filter((sample) => sample !== 0);
    const settled = device.left.slice(settledAt * QUANTUM_FRAMES).filter((sample) => sample !== 0);
    const frames = (settled.at(-1) as number) - (settled[0] as number);
    return {
      settled: span(device.ratios.slice(settledAt)),
      ratios: span(device.ratios),
      speedPpm: Math.round(((frames / (settled.length - 1)) * cardSpeed({ error }) - 1) * PPM),
      underruns: Atomics.load(header, A_UNDERRUNS),
      underrunsAfterStall,
      silent: device.left.length - played.length,
      steps: span(played.slice(1).map((sample, i) => sample - (played[i] as number))),
      unpaired: device.left.filter((sample, i) => device.right[i] !== -sample).length,
      warningsAfterStall,
      warningsAtEnd: await word(S_WARNINGS),
      statusUnderruns: await word(S_AUDIO_UNDERRUNS),
      statusRatio: await word(S_AUDIO_RATIO_PPM),
      recentRatios: span(device.ratios.slice(-RECENT_QUANTA)),
    };
  }

  describe.each([
    { name: 'at its nominal rate', scenario: {} },
    { name: '0.3% fast', scenario: { error: CARD_ERROR } },
    { name: '0.3% slow', scenario: { error: -CARD_ERROR } },
    { name: 'that renders eight quanta at a time', scenario: { burst: BURST } },
  ])('on a sound card $name', ({ scenario }) => {
    let outcome: Outcome;

    beforeAll(async () => {
      outcome = await run(scenario);
    }, SIM_TIMEOUT);

    it('keeps the ratio within 0.5% of 1', () => {
      expect(Math.max(-outcome.ratios[0], outcome.ratios[1])).toBeLessThanOrEqual(LIMIT_PPM);
    });

    it('keeps the ratio within 0.1% of 1 once it has settled', () => {
      expect(Math.max(-outcome.settled[0], outcome.settled[1])).toBeLessThanOrEqual(STEADY_PPM);
    });

    it("runs the machine at the card's speed", () => {
      const expected = Math.round((cardSpeed(scenario) - 1) * PPM);
      expect(Math.abs(outcome.speedPpm - expected)).toBeLessThanOrEqual(SPEED_TOLERANCE_PPM);
    });

    it('runs the machine within 0.5% of its own speed', () => {
      expect(Math.abs(outcome.speedPpm)).toBeLessThanOrEqual(LIMIT_PPM);
    });

    it('counts no underrun', () => {
      expect(outcome.underruns).toBe(0);
    });

    it('plays each frame the machine made once, in order', () => {
      expect([outcome.steps[0] > STEP_MIN, outcome.steps[1] < STEP_MAX]).toEqual([true, true]);
    });

    it('plays the right channel beside the left', () => {
      expect(outcome.unpaired).toBe(0);
    });

    it('shows a ratio of its last quanta in S_AUDIO_RATIO_PPM', () => {
      const [least, greatest] = outcome.recentRatios;
      expect([outcome.statusRatio >= least, outcome.statusRatio <= greatest]).toEqual([true, true]);
    });
  });

  describe('over a stall of the Worker', () => {
    let outcome: Outcome;

    beforeAll(async () => {
      outcome = await run({ stall: true });
    }, SIM_TIMEOUT);

    it('plays silence for the frames the ring lacks', () => {
      expect(outcome.silent).toBeGreaterThanOrEqual(STALL_SILENT_FRAMES);
    });

    it('plays no more silence than the stall less the target fill', () => {
      expect(outcome.silent).toBeLessThanOrEqual(stallSilentMax);
    });

    it('counts each quantum that found too few frames in A_UNDERRUNS', () => {
      expect(outcome.underruns).toBeGreaterThanOrEqual(STALL_SILENT_FRAMES / QUANTUM_FRAMES);
    });

    it('counts no more underruns than the quanta of the most silence the stall leaves', () => {
      expect(outcome.underruns).toBeLessThanOrEqual(stallUnderrunsMax);
    });

    it('counts no underrun once the ring has filled again', () => {
      expect(outcome.underruns).toBe(outcome.underrunsAfterStall);
    });

    it('shows the underruns in S_AUDIO_UNDERRUNS', () => {
      expect(outcome.statusUnderruns).toBe(outcome.underruns);
    });

    it('sets WARN_UNDERRUN after the underruns', () => {
      expect(outcome.warningsAfterStall & WARN_UNDERRUN).toBe(WARN_UNDERRUN);
    });

    it('clears WARN_UNDERRUN a second after the last underrun', () => {
      expect(outcome.warningsAtEnd & WARN_UNDERRUN).toBe(0);
    });

    it('keeps the ratio within 0.5% of 1', () => {
      expect(Math.max(-outcome.ratios[0], outcome.ratios[1])).toBeLessThanOrEqual(LIMIT_PPM);
    });

    it('drops and doubles no frame', () => {
      expect([outcome.steps[0] > STEP_MIN, outcome.steps[1] < STEP_MAX]).toEqual([true, true]);
    });
  });
});
