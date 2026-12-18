// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// S_INPUT_HELD, the status word that names the newest input block the Worker had latched INPUT_HOLD_FRAMES whole
// frames ago (docs/designs/emulator-design.md, sections 4.3 and 4.4). The fake machine ends a frame at each of its
// boundaries, the first of which ends no whole frame.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeInput } from '../../packages/core/src/protocol/input.ts';
import {
  CTL_INPUT_FIRST,
  CTL_INPUT_WORDS,
  CTL_STATUS_FIRST,
  I_KEYS_LO,
  INPUT_HOLD_FRAMES,
  INPUT_SEQ_STEP,
  RUN_PAUSED,
  RUN_RUNNING,
  S_INPUT_HELD,
  STATUS_INTERVAL_MS,
} from '../../packages/core/src/protocol/layout.ts';
import type { StateMessage } from '../../packages/core/src/protocol/messages.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

const KEYS_WORD = I_KEYS_LO - CTL_INPUT_FIRST;
const KEYS_VALUE = 0x20;
const OTHER_KEYS_VALUE = 0x40;
const TICK_MS = 4;
/** The boundaries the fake machine passes before a test sends a block: the one that ends no whole frame, and one more. */
const FIRST_BOUNDARIES = 2;
/** The frame ends from a block's latch to the one that names it: the frame of the latch, then the whole frames. */
const ENDS_TO_HELD = 1 + INPUT_HOLD_FRAMES;

describe.each(MODES)('%s path held input', (mode) => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;
  let seq: number;

  beforeEach(async () => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    seq = 0;
    host = await Host.start({ mode, timers, machine });
    await host.init();
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
    runTo(FIRST_BOUNDARIES);
  });

  afterEach(async () => {
    await host.close();
  });

  /** Runs ticks until the machine has passed `boundaries` frame boundaries; a tick passes one at most. */
  const runTo = (boundaries: number) => {
    while (machine.boundaries < boundaries) {
      timers.advance(TICK_MS);
    }
  };

  /** Hands the Worker a block with `keys` and returns its sequence number; the next tick latches it. */
  const send = async (keys: number): Promise<number> => {
    const words = new Int32Array(CTL_INPUT_WORDS);
    words[KEYS_WORD] = keys;
    if (host.buffers !== undefined) {
      return writeInput(new Int32Array(host.buffers.ctl), words);
    }
    seq += INPUT_SEQ_STEP;
    words[0] = seq;
    host.post({ type: 'input', words });
    await host.settle();
    return seq;
  };

  /** S_INPUT_HELD as the page reads it, once the Worker's messages so far have arrived. */
  const held = async (): Promise<number> => {
    await host.settle();
    return host.status()[S_INPUT_HELD - CTL_STATUS_FIRST] as number;
  };

  it('names a block once the machine has run two whole frames since its latch', async () => {
    const sent = await send(KEYS_VALUE);
    runTo(machine.boundaries + ENDS_TO_HELD);
    expect(await held()).toBe(sent);
  });

  it('names no block that the machine has run one whole frame with', async () => {
    await send(KEYS_VALUE);
    runTo(machine.boundaries + ENDS_TO_HELD - 1);
    expect(await held()).toBe(0);
  });

  it('names the older block while a newer one has not been held two whole frames', async () => {
    const first = await send(KEYS_VALUE);
    runTo(machine.boundaries + 1);
    await send(OTHER_KEYS_VALUE);
    runTo(machine.boundaries + ENDS_TO_HELD - 1);
    expect(await held()).toBe(first);
  });

  it('names a block whose words the machine has already', async () => {
    await send(KEYS_VALUE);
    timers.advance(TICK_MS);
    const second = await send(KEYS_VALUE);
    runTo(machine.boundaries + ENDS_TO_HELD);
    expect(await held()).toBe(second);
  });

  it.runIf(mode === 'transfer')('posts the status as S_INPUT_HELD changes, before the status timer does', async () => {
    const sent = await send(KEYS_VALUE);
    runTo(machine.boundaries + ENDS_TO_HELD);
    await host.settle();
    const words = host.messages.flatMap((message) => (message.type === 'status' ? [message.words] : []));
    expect([timers.time < STATUS_INTERVAL_MS, words.map((status) => status[S_INPUT_HELD - CTL_STATUS_FIRST])]).toEqual([
      true,
      [sent],
    ]);
  });

  it.runIf(mode === 'transfer')('posts no status at a frame end that leaves S_INPUT_HELD as it is', async () => {
    runTo(machine.boundaries + ENDS_TO_HELD);
    await host.settle();
    const statuses = host.messages.filter((message) => message.type === 'status');
    expect([timers.time < STATUS_INTERVAL_MS, statuses.length]).toEqual([true, 0]);
  });

  it.runIf(mode === 'shared')('posts no status message as S_INPUT_HELD changes', async () => {
    await send(KEYS_VALUE);
    runTo(machine.boundaries + ENDS_TO_HELD);
    await host.settle();
    expect(host.messages.filter((message) => message.type === 'status')).toEqual([]);
  });
});
