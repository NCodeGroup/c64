// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The worklet's words of the status block (docs/designs/emulator-design.md, section 4.4): the underruns and the ratio
// that the Worker copies from the shared ring at each status tick, or takes from the audioStatus of the transfer path,
// and WARN_UNDERRUN, which a status tick sets where it finds another count of underruns, for a second.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { audioRing } from '../../packages/core/src/protocol/audio.ts';
import {
  A_RATIO_PPM,
  A_UNDERRUNS,
  CTL_STATUS_FIRST,
  MS_PER_SECOND,
  RUN_PAUSED,
  RUN_RUNNING,
  S_AUDIO_RATIO_PPM,
  S_AUDIO_UNDERRUNS,
  S_WARNINGS,
  STATUS_INTERVAL_MS,
  WARN_SLOW,
  WARN_UNDERRUN,
} from '../../packages/core/src/protocol/layout.ts';
import { type LogMessage, PROTOCOL_VERSION, type StateMessage } from '../../packages/core/src/protocol/messages.ts';
import type { SidFactory, WorkerPort } from '../../packages/core/src/worker/shell.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host } from './harness.ts';

const MODULE = { module: 'the SID module' };
const SAMPLE_RATE = 48_000;
const makeEngine: SidFactory = () => new StandInEngine();
const UNDERRUNS = 3;
const RATIO_PPM = -250;
/** What the Worker logs for an audioStatus whose ratioPpm is not a whole number that an Int32 holds. */
const RATIO_REFUSAL = 'audioStatus needs ratioPpm, where it gives one, as a whole number that an Int32 holds';
/** The time from the status tick that finds an underrun to the last tick that still shows WARN_UNDERRUN. */
const WARNED_MS = MS_PER_SECOND - STATUS_INTERVAL_MS;
/** The time a slow machine takes to emulate a frame, more than a frame's period of about 20 ms, so WARN_SLOW is set. */
const SLOW_FRAME_MS = 30;
/** The time the slow machine runs before it pauses. */
const SLOW_RUN_MS = 400;

describe('the status words of the worklet', () => {
  let host: Host;
  let timers: FakeTimers;

  const word = async (index: number): Promise<number> => {
    await host.settle();
    return host.status()[index - CTL_STATUS_FIRST] as number;
  };

  /** Moves the time on by `ms`, which runs each status tick due. */
  const tick = (ms = STATUS_INTERVAL_MS): void => timers.advance(ms);

  beforeEach(() => {
    timers = new FakeTimers();
  });

  afterEach(async () => {
    await host.close();
  });

  describe('on the shared path', () => {
    let header: Int32Array;
    let machine: FakeMachine;

    beforeEach(async () => {
      machine = new FakeMachine();
      host = await Host.start({ mode: 'shared', timers, machine, createSid: makeEngine });
      await host.init({ sidModule: MODULE, sampleRate: SAMPLE_RATE });
      header = audioRing((host.buffers as { audio: SharedArrayBuffer }).audio).header;
    });

    it("copies the ring's A_UNDERRUNS to S_AUDIO_UNDERRUNS at a status tick", async () => {
      Atomics.store(header, A_UNDERRUNS, UNDERRUNS);
      tick();
      expect(await word(S_AUDIO_UNDERRUNS)).toBe(UNDERRUNS);
    });

    it("copies the ring's A_RATIO_PPM to S_AUDIO_RATIO_PPM at a status tick while the audio clock paces", async () => {
      host.post({ type: 'audioClock', running: true, sampleRate: SAMPLE_RATE });
      await host.settle();
      Atomics.store(header, A_RATIO_PPM, RATIO_PPM);
      tick();
      expect(await word(S_AUDIO_RATIO_PPM)).toBe(RATIO_PPM);
    });

    it('writes 0 to S_AUDIO_RATIO_PPM while the timer paces', async () => {
      Atomics.store(header, A_RATIO_PPM, RATIO_PPM);
      tick();
      expect(await word(S_AUDIO_RATIO_PPM)).toBe(0);
    });

    it('leaves WARN_UNDERRUN clear while the underruns stay', async () => {
      tick();
      expect((await word(S_WARNINGS)) & WARN_UNDERRUN).toBe(0);
    });

    it('sets WARN_UNDERRUN at the status tick that finds more underruns', async () => {
      Atomics.store(header, A_UNDERRUNS, UNDERRUNS);
      tick();
      expect((await word(S_WARNINGS)) & WARN_UNDERRUN).toBe(WARN_UNDERRUN);
    });

    it('keeps WARN_UNDERRUN set for the ticks of a second', async () => {
      Atomics.store(header, A_UNDERRUNS, UNDERRUNS);
      tick();
      tick(WARNED_MS);
      expect((await word(S_WARNINGS)) & WARN_UNDERRUN).toBe(WARN_UNDERRUN);
    });

    it('clears WARN_UNDERRUN a second after the tick that found the last underrun', async () => {
      Atomics.store(header, A_UNDERRUNS, UNDERRUNS);
      tick();
      tick(MS_PER_SECOND);
      expect((await word(S_WARNINGS)) & WARN_UNDERRUN).toBe(0);
    });

    describe('while WARN_SLOW is set', () => {
      beforeEach(async () => {
        machine.onRun = (cycles) => timers.skip((cycles / machine.frameCycles) * SLOW_FRAME_MS);
        host.post({ type: 'power', on: true });
        await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
        host.post({ type: 'run' });
        await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
        tick(SLOW_RUN_MS);
        host.post({ type: 'pause' });
        await host.settle();
      });

      it('keeps WARN_SLOW beside WARN_UNDERRUN at the status tick that sets WARN_UNDERRUN', async () => {
        Atomics.store(header, A_UNDERRUNS, UNDERRUNS);
        tick();
        expect(await word(S_WARNINGS)).toBe(WARN_SLOW | WARN_UNDERRUN);
      });

      it('keeps WARN_SLOW alone at the status tick that clears WARN_UNDERRUN', async () => {
        Atomics.store(header, A_UNDERRUNS, UNDERRUNS);
        tick();
        tick(MS_PER_SECOND);
        expect(await word(S_WARNINGS)).toBe(WARN_SLOW);
      });
    });
  });

  describe('on the transfer path', () => {
    const port: WorkerPort = { postMessage: () => {}, onmessage: null };

    /** Hands the shell an audioStatus of the worklet with `fields` in place of its own. */
    const report = (fields: object): void => {
      port.onmessage?.({ data: { type: 'audioStatus', consumed: 0, fill: 0, underruns: 0, buffers: [], ...fields } });
    };

    /** Has the page say that its audio is on, so the audio clock paces. */
    const startAudio = async (): Promise<void> => {
      host.post({ type: 'audioClock', running: true, sampleRate: SAMPLE_RATE });
      await host.settle();
    };

    beforeEach(async () => {
      host = await Host.start({ mode: 'transfer', timers, machine: new FakeMachine(), createSid: makeEngine });
      host.deliver({
        type: 'init',
        protocol: PROTOCOL_VERSION,
        mode: 'transfer',
        config: {},
        audioPort: port,
        sidModule: MODULE,
        sampleRate: SAMPLE_RATE,
      });
      await host.waitFor('ready');
    });

    it('sets WARN_UNDERRUN at the status tick after an audioStatus with more underruns', async () => {
      report({ underruns: UNDERRUNS });
      tick();
      expect((await word(S_WARNINGS)) & WARN_UNDERRUN).toBe(WARN_UNDERRUN);
    });

    it('clears WARN_UNDERRUN a second after the tick that found the last underrun', async () => {
      report({ underruns: UNDERRUNS });
      tick();
      tick(MS_PER_SECOND);
      expect((await word(S_WARNINGS)) & WARN_UNDERRUN).toBe(0);
    });

    it('shows the ratioPpm of an audioStatus in S_AUDIO_RATIO_PPM while the audio clock paces', async () => {
      await startAudio();
      report({ ratioPpm: RATIO_PPM });
      tick();
      expect(await word(S_AUDIO_RATIO_PPM)).toBe(RATIO_PPM);
    });

    it('keeps S_AUDIO_RATIO_PPM at an audioStatus without a ratioPpm', async () => {
      await startAudio();
      report({ ratioPpm: RATIO_PPM });
      report({});
      tick();
      expect(await word(S_AUDIO_RATIO_PPM)).toBe(RATIO_PPM);
    });

    it('keeps S_AUDIO_RATIO_PPM at an audioStatus it refuses for its ratioPpm', async () => {
      await startAudio();
      report({ ratioPpm: RATIO_PPM });
      report({ ratioPpm: 0.5 });
      tick();
      expect(await word(S_AUDIO_RATIO_PPM)).toBe(RATIO_PPM);
    });

    it('keeps S_AUDIO_UNDERRUNS at an audioStatus it refuses for its ratioPpm', async () => {
      report({ underruns: UNDERRUNS });
      report({ underruns: UNDERRUNS + 1, ratioPpm: 0.5 });
      tick();
      expect(await word(S_AUDIO_UNDERRUNS)).toBe(UNDERRUNS);
    });

    it('logs why it refuses an audioStatus for its ratioPpm', async () => {
      report({ ratioPpm: 0.5 });
      expect((await host.waitFor<LogMessage>('log')).message).toBe(RATIO_REFUSAL);
    });

    it('writes 0 to S_AUDIO_RATIO_PPM while the timer paces the transfer path', async () => {
      report({ ratioPpm: RATIO_PPM });
      tick();
      expect(await word(S_AUDIO_RATIO_PPM)).toBe(0);
    });

    it('writes 0 to S_AUDIO_RATIO_PPM once the audio clock stops', async () => {
      await startAudio();
      report({ ratioPpm: RATIO_PPM });
      host.post({ type: 'audioClock', running: false, sampleRate: SAMPLE_RATE });
      await host.settle();
      tick();
      expect(await word(S_AUDIO_RATIO_PPM)).toBe(0);
    });
  });
});
