// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The simulated sound device of the shared path that the pacing tests of the worklet's player run on
// (test/web/sim-audio.ts).

import { describe, expect, it } from 'vitest';
import { audioRing, initAudio, writeAudio } from '../../packages/core/src/protocol/audio.ts';
import {
  A_STATE,
  A_TARGET,
  A_WAKE,
  AUDIO_BYTES,
  AUDIO_CHANNELS,
  AUDIO_RUNNING,
  AUDIO_WAIT_MS,
  MS_PER_SECOND,
} from '../../packages/core/src/protocol/layout.ts';
import { FakeTimers } from '../worker/fake-timers.ts';
import { QUANTUM_FRAMES, SharedDevice } from './sim-audio.ts';

const SAMPLE_RATE = 48_000;
/** The time of a quantum at SAMPLE_RATE, which a wait of AUDIO_WAIT_MS holds once. */
const QUANTUM_MS = (QUANTUM_FRAMES * MS_PER_SECOND) / SAMPLE_RATE;
/** A target fill, and the fill it rests at on the shared path: the target, a slice of 96 frames and 64 frames. */
const TARGET = 400;
const REST = 560;
/** A wait shorter than a quantum. */
const SHORT_WAIT_MS = 1;

/**
 * A ring that holds REST frames, numbered from 1 on the left and from -1 on the right, with the page's audio on at
 * TARGET, and a device on it that renders `burst` quanta at a time at `deviceRate`.
 */
function setUp(burst = 1, deviceRate = SAMPLE_RATE) {
  const timers = new FakeTimers();
  const audio = new SharedArrayBuffer(AUDIO_BYTES);
  const ring = audioRing(audio);
  initAudio(ring.header, SAMPLE_RATE);
  const frames = new Float32Array(REST * AUDIO_CHANNELS);
  for (let i = 0; i < REST; i++) {
    frames[i * AUDIO_CHANNELS] = i + 1;
    frames[i * AUDIO_CHANNELS + 1] = -(i + 1);
  }
  writeAudio(ring, frames, REST);
  Atomics.store(ring.header, A_TARGET, TARGET);
  Atomics.store(ring.header, A_STATE, AUDIO_RUNNING);
  const device = new SharedDevice(audio, timers, deviceRate, burst);
  const wait = (value = 0, ms = AUDIO_WAIT_MS) => timers.wait(ring.header, A_WAKE, value, ms);
  return { timers, device, wait };
}

describe('the simulated sound device of the shared path', () => {
  it('ends a wait at the next quantum', () => {
    const { timers, wait } = setUp();
    wait();
    expect(timers.time).toBe(QUANTUM_MS);
  });

  it('answers a wait that a quantum ends with ok', () => {
    const { wait } = setUp();
    expect(wait()).toBe('ok');
  });

  it('keeps the left samples its player played', () => {
    const { device, wait } = setUp();
    wait();
    expect(device.left.slice(0, 3)).toEqual([1, 2, 3]);
  });

  it('keeps the right samples its player played', () => {
    const { device, wait } = setUp();
    wait();
    expect(device.right.slice(0, 3)).toEqual([-1, -2, -3]);
  });

  it('keeps A_RATIO_PPM after each quantum', () => {
    const { device, wait } = setUp();
    wait();
    expect(device.ratios).toEqual([0]);
  });

  it('renders a burst of quanta at a time', () => {
    const { timers, device } = setUp(2);
    timers.skip(2 * QUANTUM_MS);
    device.catchUp();
    expect(device.left.length).toBe(2 * QUANTUM_FRAMES);
  });

  it('renders no quantum of a burst before the burst is due', () => {
    const { timers, device } = setUp(2);
    timers.skip(QUANTUM_MS);
    device.catchUp();
    expect(device.left.length).toBe(0);
  });

  it('renders as often as its own rate says', () => {
    const { timers, wait } = setUp(1, 2 * SAMPLE_RATE);
    wait();
    expect(timers.time).toBe(QUANTUM_MS / 2);
  });

  it('answers a wait where A_WAKE is not the value with not-equal', () => {
    const { wait } = setUp();
    expect(wait(1)).toBe('not-equal');
  });

  it('ends a wait at once where A_WAKE is not the value', () => {
    const { timers, wait } = setUp();
    wait(1);
    expect(timers.time).toBe(0);
  });

  it('answers a wait that no quantum ends within its time with timed-out', () => {
    const { wait } = setUp();
    expect(wait(0, SHORT_WAIT_MS)).toBe('timed-out');
  });

  it('ends a wait that no quantum ends after its time', () => {
    const { timers, wait } = setUp();
    wait(0, SHORT_WAIT_MS);
    expect(timers.time).toBe(SHORT_WAIT_MS);
  });

  it('renders the quanta of the time that passed without a wait on catchUp', () => {
    const { timers, device } = setUp();
    timers.skip(AUDIO_WAIT_MS);
    device.catchUp();
    expect(device.left.length).toBe(QUANTUM_FRAMES);
  });
});
