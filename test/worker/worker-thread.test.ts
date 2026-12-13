// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The protocol on a real worker thread, on both paths: the worker's entry module serves the shell over the thread's
// parent port.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CORE_VERSION } from '../../packages/core/src/index.ts';
import { CTL_INPUT_WORDS, S_FRAME, S_PACER, S_PATH, S_RUN_STATE } from '../../packages/core/src/protocol/layout.ts';
import type { ErrorMessage, OkMessage } from '../../packages/core/src/protocol/messages.ts';
import { PROTOCOL_VERSION } from '../../packages/core/src/protocol/messages.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { Host, MODES } from './harness.ts';

const THREAD_TIMEOUT = 30_000;
const PATH_SHARED = 1;
const PATH_TRANSFER = 2;
const PACER_TIMER = 2;
const RUN_OFF = 0;
const WIDTH = 504;
const HEIGHT = 312;
const MODEL_6569 = 0;
const STILL_MS = 200;
const STATUS_WAIT_MS = 5000;
const BOOT_FRAMES = 20;
const MAX_FRAMES = 400;
const BORDER_PIXEL = 20 * WIDTH + 300;
const LIGHT_RED = 5;
/** `10 POKE53280,5` as a PRG loaded at $0801. */
const BORDER_PRG = [
  0x01, 0x08, 0x0e, 0x08, 0x0a, 0x00, 0x97, 0x35, 0x33, 0x32, 0x38, 0x30, 0x2c, 0x35, 0x00, 0x00, 0x00,
];

describe.each(MODES)('%s path on a worker thread', { timeout: THREAD_TIMEOUT }, (mode) => {
  let host: Host;

  beforeEach(async () => {
    host = await Host.start({ mode, transport: 'thread' });
  });

  afterEach(async () => {
    await host.close();
  });

  const status = async (): Promise<Int32Array> => {
    if (mode === 'transfer') {
      const count = () => host.messages.filter((m) => m.type === 'status').length;
      const before = count();
      const deadline = Date.now() + STATUS_WAIT_MS;
      while (count() === before && Date.now() < deadline) {
        await host.settle();
      }
      expect(count()).toBeGreaterThan(before);
    }
    return host.status();
  };

  it('answers init with ready, the mode and the core version', async () => {
    const ready = await host.init();
    expect(ready).toMatchObject({ protocol: PROTOCOL_VERSION, coreVersion: CORE_VERSION, mode });
  });

  it('answers another protocol version with an error of code protocol', async () => {
    host.post({
      type: 'init',
      protocol: PROTOCOL_VERSION + 1,
      mode,
      buffers: host.buffers,
      sampleRate: 48000,
      config: {},
    });
    const error = await host.waitFor<ErrorMessage>('error');
    expect(error.code).toBe('protocol');
  });

  it('reports the path in S_PATH', async () => {
    await host.init();
    await host.settle();
    expect((await status())[S_PATH - 32]).toBe(mode === 'shared' ? PATH_SHARED : PATH_TRANSFER);
  });

  it('reports the timer pacer in S_PACER', async () => {
    await host.init();
    await host.settle();
    expect((await status())[S_PACER - 32]).toBe(PACER_TIMER);
  });

  it('starts off in S_RUN_STATE', async () => {
    await host.init();
    await host.settle();
    expect((await status())[S_RUN_STATE - 32]).toBe(RUN_OFF);
  });

  it('publishes a frame of 504 x 312 once powered and running', async () => {
    await host.init();
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    const frame = await host.waitFrame();
    expect([frame.width, frame.height]).toEqual([WIDTH, HEIGHT]);
  });

  it('publishes frames for the 6569', async () => {
    await host.init();
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    const frame = await host.waitFrame();
    expect(frame.model).toBe(MODEL_6569);
  });

  it('raises the frame number from one frame to the next', async () => {
    await host.init();
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    const first = await host.waitFrame();
    const second = await host.waitFrame();
    expect(second.frameNumber).toBeGreaterThan(first.frameNumber);
  });

  it('leaves the frame count still after pause', async () => {
    await host.init();
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    await host.waitFrame();
    host.post({ type: 'pause' });
    await host.settle();
    const first = (await status())[S_FRAME - 32];
    await new Promise((resolve) => setTimeout(resolve, STILL_MS));
    const second = (await status())[S_FRAME - 32];
    expect(second).toBe(first);
  });

  it('ends the thread on shutdown', async () => {
    await host.init();
    host.post({ type: 'shutdown' });
    const deadline = Date.now() + 5000;
    while (!host.closed && Date.now() < deadline) {
      await host.settle();
    }
    expect(host.closed).toBe(true);
  });

  it('answers loadProgram of a program without a READY. screen with ok', async () => {
    await host.init();
    host.post({ type: 'power', on: true });
    host.post({ type: 'loadProgram', requestId: 9, data: new Uint8Array(BORDER_PRG), name: 'border', run: false });
    const ok = await host.waitFor<OkMessage>('ok', (m) => m.requestId === 9);
    expect(ok.requestId).toBe(9);
  });

  if (mode === 'transfer') {
    it('answers an input message with ok', async () => {
      await host.init();
      host.post({ type: 'input', requestId: 4, words: new Int32Array(CTL_INPUT_WORDS) });
      const ok = await host.waitFor<OkMessage>('ok', (m) => m.requestId === 4);
      expect(ok.requestId).toBe(4);
    });
  } else {
    it('answers an input message with state', async () => {
      await host.init();
      host.post({ type: 'input', words: new Int32Array(CTL_INPUT_WORDS) });
      const error = await host.waitFor<ErrorMessage>('error');
      expect(error.code).toBe('state');
    });
  }

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)('runs a BASIC program that sets the border colour', async () => {
    const images = readOpenRoms() as { kernal: Uint8Array; basic: Uint8Array; chargen: Uint8Array };
    await host.init();
    host.post({
      type: 'roms',
      kernal: images.kernal.slice().buffer,
      basic: images.basic.slice().buffer,
      chargen: images.chargen.slice().buffer,
    });
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    let frame = await host.waitFrame();
    while (frame.frameNumber < BOOT_FRAMES) {
      frame = await host.waitFrame();
    }
    host.post({ type: 'loadProgram', data: new Uint8Array(BORDER_PRG), name: 'border', run: true });
    let border = -1;
    for (let i = 0; i < MAX_FRAMES && border !== LIGHT_RED; i++) {
      border = (await host.waitFrame()).pixels[BORDER_PIXEL] as number;
    }
    expect(border).toBe(LIGHT_RED);
  });
});
