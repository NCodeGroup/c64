// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The simulated worklet that the pacing tests consume the audio ring with (test/worker/sim-worklet.ts).

import { describe, expect, it } from 'vitest';
import { audioFill, audioRing, writeAudio } from '../../packages/core/src/protocol/audio.ts';
import { A_WAKE, AUDIO_BYTES, AUDIO_WAIT_MS, MS_PER_SECOND } from '../../packages/core/src/protocol/layout.ts';
import { FakeTimers } from './fake-timers.ts';
import { QUANTUM_FRAMES, SimWorklet } from './sim-worklet.ts';

const SAMPLE_RATE = 48_000;
/** The time of a quantum at SAMPLE_RATE, which a wait of AUDIO_WAIT_MS holds once. */
const QUANTUM_MS = (QUANTUM_FRAMES * MS_PER_SECOND) / SAMPLE_RATE;
const HELD_FRAMES = 200;

/** A ring that holds HELD_FRAMES frames, numbered from 1 on the left and from -1 on the right, and its worklet. */
function setUp() {
  const timers = new FakeTimers();
  const audio = new SharedArrayBuffer(AUDIO_BYTES);
  const ring = audioRing(audio);
  const frames = new Float32Array(HELD_FRAMES * 2);
  for (let i = 0; i < HELD_FRAMES; i++) {
    frames[i * 2] = i + 1;
    frames[i * 2 + 1] = -(i + 1);
  }
  writeAudio(ring, frames, HELD_FRAMES);
  const worklet = new SimWorklet(audio, timers, SAMPLE_RATE);
  const wait = (value = 0) => timers.wait(ring.header, A_WAKE, value, AUDIO_WAIT_MS);
  return { timers, ring, worklet, wait };
}

describe('the simulated worklet', () => {
  it('ends a wait at the next quantum', () => {
    const { timers, wait } = setUp();
    wait();
    expect(timers.time).toBe(QUANTUM_MS);
  });

  it('answers a wait that a quantum ends with ok', () => {
    const { wait } = setUp();
    expect(wait()).toBe('ok');
  });

  it('consumes a quantum of frames in a quantum', () => {
    const { ring, wait } = setUp();
    wait();
    expect(audioFill(ring.header)).toBe(HELD_FRAMES - QUANTUM_FRAMES);
  });

  it('keeps the left samples it read', () => {
    const { worklet, wait } = setUp();
    wait();
    expect(worklet.left.slice(0, 3)).toEqual([1, 2, 3]);
  });

  it('keeps the right samples it read', () => {
    const { worklet, wait } = setUp();
    wait();
    expect(worklet.right.slice(0, 3)).toEqual([-1, -2, -3]);
  });

  it('adds 1 to A_WAKE at each quantum', () => {
    const { ring, wait } = setUp();
    wait();
    expect(ring.header[A_WAKE]).toBe(1);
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

  it('keeps the fill each wait found', () => {
    const { worklet, wait } = setUp();
    wait();
    wait(1);
    expect(worklet.fills).toEqual([HELD_FRAMES, HELD_FRAMES - QUANTUM_FRAMES]);
  });

  it('counts a quantum that finds fewer frames than its own as an underrun', () => {
    const { worklet, wait } = setUp();
    wait();
    wait(1);
    expect(worklet.underruns).toBe(1);
  });

  it('sits out a wait while it is stalled', () => {
    const { timers, worklet, wait } = setUp();
    worklet.stalled = true;
    wait();
    expect(timers.time).toBe(AUDIO_WAIT_MS);
  });

  it('answers a wait while it is stalled with timed-out', () => {
    const { worklet, wait } = setUp();
    worklet.stalled = true;
    expect(wait()).toBe('timed-out');
  });

  it('consumes nothing while it is stalled', () => {
    const { ring, worklet, wait } = setUp();
    worklet.stalled = true;
    wait();
    expect(audioFill(ring.header)).toBe(HELD_FRAMES);
  });

  it('renders the quanta of the time that passed without a wait on catchUp', () => {
    const { timers, ring, worklet } = setUp();
    timers.skip(AUDIO_WAIT_MS);
    worklet.catchUp();
    expect(audioFill(ring.header)).toBe(HELD_FRAMES - QUANTUM_FRAMES);
  });
});
