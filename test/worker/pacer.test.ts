// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, describe, expect, it } from 'vitest';
import { A_WAKE, AUDIO_HEADER_BYTES } from '../../packages/core/src/protocol/layout.ts';
import {
  PACER_MAX_CATCH_UP_MS,
  systemTimers,
  type Timers,
  type TimerScope,
  TimerPacer,
} from '../../packages/core/src/worker/pacer.ts';

const HZ = 1000;
const WAIT_MS = 20;
const SHORT_WAIT_MS = 1;
const channels: MessageChannel[] = [];

/** A MessageChannel whose ports the tests close, since a listening port keeps the thread alive (ADR-1045). */
class ClosedChannel extends MessageChannel {
  constructor() {
    super();
    channels.push(this);
  }
}

afterEach(() => {
  for (const channel of channels.splice(0)) {
    channel.port1.close();
    channel.port2.close();
  }
});

/** This thread's scope with `setImmediate` replaced, or left out where it is undefined, as in a browser's Worker. */
function scopeWith(setImmediate?: (fn: () => void) => unknown): TimerScope {
  const scope: TimerScope = {
    performance,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    MessageChannel: ClosedChannel as unknown as TimerScope['MessageChannel'],
  };
  if (setImmediate !== undefined) scope.setImmediate = setImmediate;
  return scope;
}

/** Yields once through `timers` after queueing a microtask, and gives the order the two ran in. */
async function yieldOrder(timers: Timers): Promise<string[]> {
  const order: string[] = [];
  await new Promise<void>((resolve) => {
    timers.yield(() => {
      order.push('yield');
      resolve();
    });
    queueMicrotask(() => order.push('microtask'));
  });
  return order;
}

/** An audio ring header whose words are all 0. */
function makeWakeHeader(): Int32Array {
  return new Int32Array(new SharedArrayBuffer(AUDIO_HEADER_BYTES));
}

describe('TimerPacer', () => {
  it('owes the cycles of the elapsed time', () => {
    const pacer = new TimerPacer(HZ);
    pacer.start(0);
    expect(pacer.due(4)).toBe(4);
  });

  it('owes nothing for half a cycle', () => {
    const pacer = new TimerPacer(HZ);
    pacer.start(0);
    pacer.due(4);
    expect(pacer.due(4.5)).toBe(0);
  });

  it('keeps the fraction between calls', () => {
    const pacer = new TimerPacer(HZ);
    pacer.start(0);
    pacer.due(4);
    pacer.due(4.5);
    expect(pacer.due(5)).toBe(1);
  });

  it('makes up exactly the cap after a stall of the cap', () => {
    const pacer = new TimerPacer(HZ);
    pacer.start(0);
    expect(pacer.due(PACER_MAX_CATCH_UP_MS)).toBe(PACER_MAX_CATCH_UP_MS);
  });

  it('caps the catch-up after a stall', () => {
    const pacer = new TimerPacer(HZ);
    pacer.start(0);
    expect(pacer.due(1000)).toBe(PACER_MAX_CATCH_UP_MS);
  });

  it('owes nothing for a time before the last', () => {
    const pacer = new TimerPacer(HZ);
    pacer.start(10);
    expect(pacer.due(5)).toBe(0);
  });

  it('measures from 0 before start', () => {
    const pacer = new TimerPacer(HZ);
    expect(pacer.due(3)).toBe(3);
  });
});

describe('systemTimers', () => {
  it('reads a clock that does not decrease', () => {
    const timers = systemTimers();
    const a = timers.now();
    const b = timers.now();
    expect(b >= a).toBe(true);
  });

  it('fires a timeout', async () => {
    const timers = systemTimers();
    let fired = false;
    await new Promise<void>((resolve) => {
      timers.setTimeout(() => {
        fired = true;
        resolve();
      }, 4);
    });
    expect(fired).toBe(true);
  });

  it('stops a cleared timeout', async () => {
    const timers = systemTimers();
    let fired = false;
    const handle = timers.setTimeout(() => {
      fired = true;
    }, 4);
    timers.clearTimeout(handle);
    await new Promise<void>((resolve) => {
      timers.setTimeout(resolve, WAIT_MS);
    });
    expect(fired).toBe(false);
  });

  it('times out a wait on a word that holds the value', () => {
    expect(systemTimers().wait(makeWakeHeader(), A_WAKE, 0, SHORT_WAIT_MS)).toBe('timed-out');
  });

  it('returns not-equal from a wait on a word that holds another value', () => {
    expect(systemTimers().wait(makeWakeHeader(), A_WAKE, 1, WAIT_MS)).toBe('not-equal');
  });

  it('yields after the microtasks already queued', async () => {
    expect(await yieldOrder(systemTimers())).toEqual(['microtask', 'yield']);
  });

  it('yields through setImmediate where the scope has it', () => {
    const calls: (() => void)[] = [];
    const timers = systemTimers(
      scopeWith((fn) => {
        calls.push(fn);
        return setImmediate(fn);
      }),
    );
    const fn = (): void => undefined;
    timers.yield(fn);
    expect(calls).toEqual([fn]);
  });

  it('makes no MessageChannel in a scope with setImmediate', () => {
    systemTimers(scopeWith(setImmediate));
    expect(channels.length).toBe(0);
  });

  it('makes one MessageChannel in a scope without setImmediate', () => {
    systemTimers(scopeWith());
    expect(channels.length).toBe(1);
  });

  it('yields after the microtasks already queued in a scope without setImmediate', async () => {
    expect(await yieldOrder(systemTimers(scopeWith()))).toEqual(['microtask', 'yield']);
  });

  it('runs the yields of a scope without setImmediate in the order they were made', async () => {
    const timers = systemTimers(scopeWith());
    const ran: number[] = [];
    await new Promise<void>((resolve) => {
      timers.yield(() => ran.push(1));
      timers.yield(() => {
        ran.push(2);
        resolve();
      });
    });
    expect(ran).toEqual([1, 2]);
  });
});
