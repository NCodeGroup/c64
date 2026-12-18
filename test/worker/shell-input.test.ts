// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeInput } from '../../packages/core/src/protocol/input.ts';
import {
  CTL_INPUT_FIRST,
  CTL_INPUT_WORDS,
  I_KEYS_LO,
  I_SEQ,
  RUN_PAUSED,
  RUN_RUNNING,
} from '../../packages/core/src/protocol/layout.ts';
import type { ErrorMessage, StateMessage } from '../../packages/core/src/protocol/messages.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

const KEYS_WORD = I_KEYS_LO - CTL_INPUT_FIRST;
const KEYS_VALUE = 0x20;
const OTHER_KEYS_VALUE = 0x40;
const TICK_MS = 4;
const SHORT_BLOCK_WORDS = 15;

describe.each(MODES)('%s path input', (mode) => {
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

  const block = (keys: number) => {
    const words = new Int32Array(CTL_INPUT_WORDS);
    words[KEYS_WORD] = keys;
    return words;
  };

  const send = async (keys: number) => {
    if (host.buffers !== undefined) {
      writeInput(new Int32Array(host.buffers.ctl), block(keys));
    } else {
      host.post({ type: 'input', requestId: 1, words: block(keys) });
      await host.settle();
    }
  };

  const powerAndRun = async () => {
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  };

  it('applies the input block to the machine', async () => {
    await powerAndRun();
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    expect(machine.inputs.map((words) => words[KEYS_WORD])).toEqual([KEYS_VALUE]);
  });

  it('applies an unchanged block once', async () => {
    await powerAndRun();
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    timers.advance(TICK_MS);
    expect(machine.inputs.length).toBe(1);
  });

  it('applies a changed block again', async () => {
    await powerAndRun();
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    await send(OTHER_KEYS_VALUE);
    timers.advance(TICK_MS);
    expect(machine.inputs.map((words) => words[KEYS_WORD])).toEqual([KEYS_VALUE, OTHER_KEYS_VALUE]);
  });

  it('applies a held block again after power on', async () => {
    await powerAndRun();
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    expect(machine.inputs.map((words) => words[KEYS_WORD])).toEqual([KEYS_VALUE, KEYS_VALUE]);
  });

  it('applies a block sent before a power-on to the new machine', async () => {
    await powerAndRun();
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    await powerAndRun();
    timers.advance(TICK_MS);
    const keys = machine.inputs.map((words) => words[KEYS_WORD]);
    expect(keys, 'the new machine holds no block').toEqual([KEYS_VALUE, KEYS_VALUE]);
  });

  it('latches no input while paused', async () => {
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    expect(machine.inputs.length).toBe(0);
  });

  if (mode === 'transfer') {
    it('answers a block of 15 words with message', async () => {
      host.post({ type: 'input', words: new Int32Array(SHORT_BLOCK_WORDS) });
      const error = await host.waitFor<ErrorMessage>('error');
      expect(error.code).toBe('message');
    });
  } else {
    it('answers an input message with state', async () => {
      host.post({ type: 'input', words: new Int32Array(CTL_INPUT_WORDS) });
      const error = await host.waitFor<ErrorMessage>('error');
      expect(error.code).toBe('state');
    });

    it('skips a block whose sequence word is odd', async () => {
      await powerAndRun();
      const ctl = new Int32Array(host.buffers?.ctl as SharedArrayBuffer);
      ctl[I_KEYS_LO] = KEYS_VALUE;
      ctl[I_SEQ] = 1;
      timers.advance(TICK_MS);
      expect(machine.inputs.length).toBe(0);
    });
  }
});
