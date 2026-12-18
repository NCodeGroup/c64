// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The simulated worklet of the transfer path that the pacing tests give the shell as its audioPort
// (test/worker/sim-transfer-worklet.ts).

import { describe, expect, it } from 'vitest';
import { AUDIO_CHANNELS, MS_PER_SECOND } from '../../packages/core/src/protocol/layout.ts';
import type { AudioStatusMessage } from '../../packages/core/src/protocol/messages.ts';
import { FakeTimers } from './fake-timers.ts';
import { STATUS_QUANTA, SimTransferWorklet } from './sim-transfer-worklet.ts';
import { QUANTUM_FRAMES } from './sim-worklet.ts';

const SAMPLE_RATE = 48_000;
const QUANTUM_MS = (QUANTUM_FRAMES * MS_PER_SECOND) / SAMPLE_RATE;
/** The frames of the message a test posts, fewer than STATUS_QUANTA quanta take. */
const FRAMES = 300;

/** A worklet that has received one message of FRAMES frames, numbered from 1 on the left and -1 on the right. */
function setUp() {
  const timers = new FakeTimers();
  const worklet = new SimTransferWorklet(timers, SAMPLE_RATE);
  const statuses: AudioStatusMessage[] = [];
  worklet.onmessage = (event) => statuses.push(event.data as AudioStatusMessage);
  const buffer = new ArrayBuffer(FRAMES * AUDIO_CHANNELS * Float32Array.BYTES_PER_ELEMENT);
  const samples = new Float32Array(buffer);
  for (let i = 0; i < FRAMES; i++) {
    samples[i * AUDIO_CHANNELS] = i + 1;
    samples[i * AUDIO_CHANNELS + 1] = -(i + 1);
  }
  worklet.postMessage({ type: 'audio', buffer, frames: FRAMES });
  return { timers, worklet, statuses, buffer };
}

describe('the simulated worklet of the transfer path', () => {
  it('keeps the left samples it received', () => {
    const { worklet } = setUp();
    expect(worklet.received).toEqual(Array.from({ length: FRAMES }, (_, i) => i + 1));
  });

  it('renders a quantum of frames at each quantum', () => {
    const { timers, worklet } = setUp();
    timers.advance(QUANTUM_MS);
    expect(worklet.left.length).toBe(QUANTUM_FRAMES);
  });

  it('renders the left samples in the order it received them', () => {
    const { timers, worklet } = setUp();
    timers.advance(QUANTUM_MS);
    expect(worklet.left).toEqual(worklet.received.slice(0, QUANTUM_FRAMES));
  });

  it('renders the right samples beside their left ones', () => {
    const { timers, worklet } = setUp();
    timers.advance(QUANTUM_MS);
    expect(worklet.right).toEqual(worklet.left.map((sample) => -sample));
  });

  it('reports once every STATUS_QUANTA quanta', () => {
    const { timers, statuses } = setUp();
    timers.advance(QUANTUM_MS * STATUS_QUANTA);
    expect(statuses.length).toBe(1);
  });

  it('reports the frames it rendered as consumed', () => {
    const { timers, statuses } = setUp();
    timers.advance(QUANTUM_MS * STATUS_QUANTA);
    expect(statuses[0]?.consumed).toBe(FRAMES);
  });

  it('gives back the buffers it emptied', () => {
    const { timers, statuses, buffer } = setUp();
    timers.advance(QUANTUM_MS * STATUS_QUANTA);
    expect(statuses[0]?.buffers).toEqual([buffer]);
  });

  it('keeps the buffers it empties while keepBuffers is set', () => {
    const { timers, worklet, statuses } = setUp();
    worklet.keepBuffers = true;
    timers.advance(QUANTUM_MS * STATUS_QUANTA);
    expect(statuses[0]?.buffers).toEqual([]);
  });

  it('counts each quantum that finds fewer frames than its own as an underrun', () => {
    const { timers, statuses } = setUp();
    timers.advance(QUANTUM_MS * STATUS_QUANTA);
    expect(statuses[0]?.underruns).toBe(STATUS_QUANTA - Math.floor(FRAMES / QUANTUM_FRAMES));
  });

  it('renders nothing while it is stalled', () => {
    const { timers, worklet } = setUp();
    worklet.stalled = true;
    timers.advance(QUANTUM_MS * STATUS_QUANTA);
    expect([worklet.left.length, worklet.consumed]).toEqual([0, 0]);
  });

  it('renders the quanta of the time that passed without a timer on catchUp', () => {
    const { timers, worklet } = setUp();
    timers.skip(QUANTUM_MS * 2);
    worklet.catchUp();
    expect(worklet.left.length).toBe(QUANTUM_FRAMES * 2);
  });
});
