// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CTL_STATUS_FIRST,
  S_CYCLE_LO,
  S_FRAME,
  V_PUBLISHED,
  VIDEO_INITIAL_READY,
  VIDEO_LAYOUT_VERSION,
  VIDEO_MAGIC,
  VIDEO_SLOT_BYTES,
} from '../../packages/core/src/protocol/layout.ts';
import type { ErrorMessage, FrameMessage, StateMessage } from '../../packages/core/src/protocol/messages.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

const RUN_PAUSED = 1;
const POOL = 3;
const WIDTH = 504;
const HEIGHT = 312;
const MODEL_6569 = 0;
const SECOND_BOUNDARY_FILL = 2;

describe.each(MODES)('%s path', (mode) => {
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

  const powerOn = async () => {
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
  };

  const start = async () => {
    await powerOn();
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === 2);
  };

  const frames = () => host.messages.filter((m) => m.type === 'frame').length;

  it('publishes frame 1 with the machine geometry at the second boundary', async () => {
    await start();
    timers.advance(24);
    await host.settle();
    const frame = host.takeFrame();
    expect([frame?.frameNumber, frame?.width, frame?.height, frame?.model]).toEqual([1, WIDTH, HEIGHT, MODEL_6569]);
  });

  it('fills the published frame with the second boundary pattern', async () => {
    await start();
    timers.advance(24);
    await host.settle();
    const frame = host.takeFrame();
    expect(frame?.pixels.every((pixel) => pixel === SECOND_BOUNDARY_FILL)).toBe(true);
  });

  it('counts the published frames in S_FRAME', async () => {
    await start();
    timers.advance(100);
    host.post({ type: 'pause' });
    await host.settle();
    timers.advance(100);
    await host.settle();
    expect(host.status()[S_FRAME - CTL_STATUS_FIRST]).toBe(machine.boundaries - 1);
  });

  it('keeps S_CYCLE_LO at the machine cycle', async () => {
    await start();
    timers.advance(100);
    host.post({ type: 'pause' });
    await host.settle();
    timers.advance(100);
    await host.settle();
    expect(host.status()[S_CYCLE_LO - CTL_STATUS_FIRST]).toBe(machine.cycle);
  });

  it('restarts the frame count at power on', async () => {
    await start();
    timers.advance(100);
    host.post({ type: 'pause' });
    await host.settle();
    while (host.takeFrame() !== undefined) {
      // drain
    }
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    await host.settle();
    timers.advance(24);
    await host.settle();
    expect(host.takeFrame()?.frameNumber).toBe(1);
  });

  it.runIf(mode === 'shared')('writes the video header words at init', () => {
    const header = new Int32Array(host.buffers?.video as SharedArrayBuffer, 0, 4);
    expect(Array.from(header)).toEqual([VIDEO_MAGIC, VIDEO_LAYOUT_VERSION, VIDEO_INITIAL_READY, VIDEO_SLOT_BYTES]);
  });

  it.runIf(mode === 'shared')('counts the published slots in V_PUBLISHED', async () => {
    await start();
    timers.advance(100);
    host.post({ type: 'pause' });
    await host.settle();
    timers.advance(100);
    await host.settle();
    const header = new Int32Array(host.buffers?.video as SharedArrayBuffer, 0, 16);
    expect(header[V_PUBLISHED]).toBe(machine.boundaries - 1);
  });

  it.runIf(mode === 'shared')('lets a host that took nothing take the newest frame', async () => {
    await start();
    timers.advance(100);
    await host.settle();
    expect(host.takeFrame()?.frameNumber).toBe(machine.boundaries - 1);
  });

  it.runIf(mode === 'transfer')('posts three frames and then drops while none is returned', async () => {
    await start();
    timers.advance(100);
    await host.settle();
    timers.advance(200);
    await host.settle();
    expect(frames()).toBe(POOL);
  });

  it.runIf(mode === 'transfer')('posts more frames once the page returned its buffers', async () => {
    await start();
    timers.advance(100);
    await host.settle();
    for (let i = 0; i < POOL; i++) {
      host.takeFrame();
    }
    await host.settle();
    timers.advance(100);
    await host.settle();
    expect(frames()).toBeGreaterThan(POOL);
  });

  it.runIf(mode === 'transfer')('answers a frameReturn of a foreign buffer with message', async () => {
    host.post({ type: 'frameReturn', buffer: new ArrayBuffer(10) });
    expect((await host.waitFor<ErrorMessage>('error')).code).toBe('message');
  });

  it.runIf(mode === 'shared')('answers a frameReturn with state', async () => {
    host.post({ type: 'frameReturn', buffer: new ArrayBuffer(10) });
    expect((await host.waitFor<ErrorMessage>('error')).code).toBe('state');
  });

  it.runIf(mode === 'transfer')('transfers each frame as a buffer of a video slot', async () => {
    await start();
    timers.advance(24);
    await host.settle();
    const message = host.messages.find((m) => m.type === 'frame') as FrameMessage;
    expect(message.buffer.byteLength).toBe(VIDEO_SLOT_BYTES);
  });
});
