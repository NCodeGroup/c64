// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CORE_VERSION } from '../../packages/core/src/index.ts';
import {
  CTL_MAGIC,
  CTL_STATUS_FIRST,
  C_MAGIC,
  C_VERSION,
  S_MODEL,
  S_PACER,
  S_PATH,
  S_RUN_STATE,
} from '../../packages/core/src/protocol/layout.ts';
import type { ErrorMessage, OkMessage, StatusMessage } from '../../packages/core/src/protocol/messages.ts';
import { PROTOCOL_VERSION } from '../../packages/core/src/protocol/messages.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

const UNSUPPORTED = [
  'configure',
  'audioClock',
  'audioTarget',
  'attach',
  'detach',
  'typeText',
  'tape',
  'snapshot',
  'restore',
  'rewind',
  'mediaRead',
];

describe.each(MODES)('%s path', (mode) => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;

  beforeEach(async () => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    host = await Host.start({ mode, timers, machine });
  });

  afterEach(async () => {
    await host.close();
  });

  const errorOf = (code?: string) => host.waitFor<ErrorMessage>('error', (m) => code === undefined || m.code === code);

  it('answers init with ready, the protocol version, the core version and the mode', async () => {
    const ready = await host.init();
    expect(ready).toMatchObject({ protocol: PROTOCOL_VERSION, coreVersion: CORE_VERSION, mode });
  });

  it('echoes the requestId of init in ready', async () => {
    const ready = await host.init({ requestId: 7 });
    expect(ready.requestId).toBe(7);
  });

  it('answers another protocol version with an error of code protocol', async () => {
    host.post({ type: 'init', protocol: 99, mode, buffers: host.buffers });
    expect((await errorOf()).code).toBe('protocol');
  });

  it('accepts a valid init after a protocol error', async () => {
    host.post({ type: 'init', protocol: 99, mode, buffers: host.buffers });
    await errorOf();
    expect((await host.init()).type).toBe('ready');
  });

  it('refuses a command before init with state', async () => {
    host.post({ type: 'run' });
    expect((await errorOf()).code).toBe('state');
  });

  it('refuses a second init with state', async () => {
    await host.init();
    host.post({ type: 'init', protocol: PROTOCOL_VERSION, mode, buffers: host.buffers });
    expect((await errorOf()).code).toBe('state');
  });

  it('answers an unknown type with message', async () => {
    await host.init();
    host.post({ type: 'nope' });
    expect((await errorOf()).code).toBe('message');
  });

  it('answers a message with no type with message', async () => {
    await host.init();
    host.post({ requestId: 1 });
    expect((await errorOf()).code).toBe('message');
  });

  it('answers a message that is no object with message', async () => {
    await host.init();
    host.post(42 as unknown as object);
    expect((await errorOf()).code).toBe('message');
  });

  it('answers a requestId that is no integer with message', async () => {
    await host.init();
    host.post({ type: 'nope', requestId: 1.5 });
    expect((await errorOf()).code).toBe('message');
  });

  it.each(UNSUPPORTED)('answers %s with unsupported', async (type) => {
    await host.init();
    host.post({ type });
    expect((await errorOf()).code).toBe('unsupported');
  });

  it('carries the requestId in an error', async () => {
    await host.init();
    host.post({ type: 'nope', requestId: 9 });
    expect((await errorOf()).requestId).toBe(9);
  });

  it('refuses a model it does not build with unsupported', async () => {
    host.post({ type: 'init', protocol: PROTOCOL_VERSION, mode, buffers: host.buffers, config: { model: '8565' } });
    expect((await errorOf()).code).toBe('unsupported');
  });

  it('answers shutdown with ok and the same requestId', async () => {
    await host.init();
    host.post({ type: 'shutdown', requestId: 3 });
    expect((await host.waitFor<OkMessage>('ok')).requestId).toBe(3);
  });

  it('closes the port on shutdown', async () => {
    await host.init();
    host.post({ type: 'shutdown', requestId: 3 });
    await host.waitFor<OkMessage>('ok');
    await host.waitClosed();
    expect(host.closed).toBe(true);
  });

  it('clears its timers on shutdown', async () => {
    await host.init();
    host.post({ type: 'shutdown', requestId: 3 });
    await host.waitFor<OkMessage>('ok');
    expect(timers.pending).toBe(0);
  });

  it('lists the known types in the answer to an unknown one', async () => {
    await host.init();
    host.post({ type: 'wibble' });
    const error = await host.waitFor<ErrorMessage>('error');
    expect(error.message).toContain('loadProgram, ');
    expect(error.message).toContain('mediaRead');
  });

  it('answers a fault of the machine with internal', async () => {
    await host.init();
    machine.powerOn = () => {
      throw new Error('powerOn broke');
    };
    host.post({ type: 'power', on: true });
    const error = await host.waitFor<ErrorMessage>('error');
    expect([error.code, error.message]).toEqual(['internal', 'powerOn broke']);
  });

  it.skipIf(mode !== 'shared')('refuses a shared init without buffers with init', async () => {
    host.post({ type: 'init', protocol: PROTOCOL_VERSION, mode });
    expect((await errorOf()).code).toBe('init');
  });

  it.skipIf(mode !== 'shared')('refuses a ctl buffer of 100 bytes with init', async () => {
    const buffers = { ...host.buffers, ctl: new SharedArrayBuffer(100) };
    host.post({ type: 'init', protocol: PROTOCOL_VERSION, mode, buffers });
    expect((await errorOf()).code).toBe('init');
  });

  it.skipIf(mode !== 'shared')('writes the magic of the ctl header at init', async () => {
    await host.init();
    const words = new Int32Array(host.buffers?.ctl as SharedArrayBuffer);
    expect(words[C_MAGIC]).toBe(CTL_MAGIC);
  });

  it.skipIf(mode !== 'shared')('writes the layout version of the ctl header at init', async () => {
    await host.init();
    const words = new Int32Array(host.buffers?.ctl as SharedArrayBuffer);
    expect(words[C_VERSION]).toBe(1);
  });

  it.skipIf(mode !== 'shared')('writes the path, the pacer, the model and the run state at init', async () => {
    await host.init();
    const status = host.status();
    const at = (word: number) => status[word - CTL_STATUS_FIRST];
    expect([at(S_PATH), at(S_PACER), at(S_MODEL), at(S_RUN_STATE)]).toEqual([1, 2, 0, 0]);
  });

  it.skipIf(mode !== 'transfer')('posts a status message with the transfer path after 100 ms', async () => {
    await host.init();
    timers.advance(100);
    const message = await host.waitFor<StatusMessage>('status');
    expect([message.words.length, message.words[S_PATH - CTL_STATUS_FIRST]]).toEqual([64, 2]);
  });
});
