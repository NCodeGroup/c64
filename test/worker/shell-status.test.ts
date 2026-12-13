// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  RUN_PAUSED,
  RUN_RUNNING,
  S_AUDIO_FILL,
  S_AUDIO_RATIO_PPM,
  S_DRIVE8,
  S_EMU_US_AVG,
  S_EMU_US_WORST,
  S_FRAME,
  S_SPEED_PPM,
  S_TAPE,
  S_WARNINGS,
  WARN_SLOW,
} from '../../packages/core/src/protocol/layout.ts';
import type { StateMessage, StatusMessage } from '../../packages/core/src/protocol/messages.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

const FRAME_CYCLES = 19656;
const US_PER_SECOND = 1_000_000;
const FAST_FRAME_MS = 5;
const SLOW_FRAME_MS = 30;
const FAST_FRAME_US = 5000;
const SLOW_FRAME_US = 30000;
const FRAME_PERIOD_US = (FRAME_CYCLES / PAL_PHI2_HZ) * US_PER_SECOND;
const SPEED_TOLERANCE_PPM = 200;
const STATUS_MESSAGES_PER_SECOND = 10;

describe.each(MODES)('%s path status', (mode) => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;

  beforeEach(async () => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    host = await Host.start({ mode, timers, machine });
    await host.init();
  });

  afterEach(async () => {
    await host.close();
  });

  const word = (index: number) => host.status()[index - CTL_STATUS_FIRST] as number;

  const start = async (frameMs: number) => {
    machine.onRun = (cycles) => timers.skip((cycles / FRAME_CYCLES) * frameMs);
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  };

  const runAndPause = async (frameMs: number) => {
    await start(frameMs);
    timers.advance(400);
    host.post({ type: 'pause' });
    await host.settle();
    timers.advance(100);
    await host.settle();
  };

  it('reads the average emulation time of a frame in S_EMU_US_AVG', async () => {
    await runAndPause(FAST_FRAME_MS);
    expect(Math.abs(word(S_EMU_US_AVG) - FAST_FRAME_US)).toBeLessThanOrEqual(1);
  });

  it('reads the worst emulation time of a frame in S_EMU_US_WORST', async () => {
    await runAndPause(FAST_FRAME_MS);
    expect(Math.abs(word(S_EMU_US_WORST) - FAST_FRAME_US)).toBeLessThanOrEqual(1);
  });

  it('leaves WARN_SLOW clear when a frame is emulated within its time', async () => {
    await runAndPause(FAST_FRAME_MS);
    expect(word(S_WARNINGS) & WARN_SLOW).toBe(0);
  });

  it('leaves WARN_SLOW clear at the frame period', async () => {
    await runAndPause(Math.floor(FRAME_PERIOD_US) / 1000);
    expect(word(S_WARNINGS) & WARN_SLOW).toBe(0);
  });

  it('sets WARN_SLOW just above the frame period', async () => {
    await runAndPause(Math.ceil(FRAME_PERIOD_US) / 1000);
    expect(word(S_WARNINGS) & WARN_SLOW).toBe(WARN_SLOW);
  });

  it('reads the average of slow frames in S_EMU_US_AVG', async () => {
    await runAndPause(SLOW_FRAME_MS);
    expect(Math.abs(word(S_EMU_US_AVG) - SLOW_FRAME_US)).toBeLessThanOrEqual(1);
  });

  it('sets WARN_SLOW when a frame takes longer than its time', async () => {
    await runAndPause(SLOW_FRAME_MS);
    expect(word(S_WARNINGS) & WARN_SLOW).toBe(WARN_SLOW);
  });

  it('keeps S_SPEED_PPM near zero while running steadily', async () => {
    await start(0);
    timers.advance(500);
    await host.settle();
    expect(Math.abs(word(S_SPEED_PPM))).toBeLessThanOrEqual(SPEED_TOLERANCE_PPM);
  });

  it('reads S_SPEED_PPM as 0 while paused', async () => {
    await start(FAST_FRAME_MS);
    timers.advance(300);
    host.post({ type: 'pause' });
    await host.settle();
    timers.advance(300);
    await host.settle();
    expect(word(S_SPEED_PPM)).toBe(0);
  });

  it('leaves the audio, drive and tape words at 0', async () => {
    await runAndPause(FAST_FRAME_MS);
    const words = [S_AUDIO_FILL, S_AUDIO_FILL + 1, S_AUDIO_RATIO_PPM, S_DRIVE8, S_DRIVE8 + 1, S_TAPE].map(word);
    expect(words).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it.runIf(mode === 'transfer')('posts one status message per 100 ms', async () => {
    await host.settle();
    const before = host.messages.filter((m) => m.type === 'status').length;
    timers.advance(1000);
    await host.settle();
    const count = host.messages.filter((m) => m.type === 'status').length - before;
    expect(Math.abs(count - STATUS_MESSAGES_PER_SECOND)).toBeLessThanOrEqual(1);
  });

  it.runIf(mode === 'transfer')('posts status messages of 64 words', async () => {
    timers.advance(100);
    const message = await host.waitFor<StatusMessage>('status');
    expect(message.words.length).toBe(CTL_STATUS_WORDS);
  });

  it.runIf(mode === 'transfer')('carries the published frame count in the status message', async () => {
    await runAndPause(FAST_FRAME_MS);
    expect(word(S_FRAME)).toBe(machine.boundaries - 1);
  });

  it.runIf(mode === 'shared')('posts no status message', async () => {
    await start(FAST_FRAME_MS);
    timers.advance(500);
    await host.settle();
    expect(host.messages.filter((m) => m.type === 'status').length).toBe(0);
  });
});
