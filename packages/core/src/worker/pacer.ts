// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { MS_PER_SECOND } from '../protocol/layout.ts';

export { MS_PER_SECOND };

/** The timer pacer's tick, in milliseconds. */
export const PACER_TICK_MS = 4;

/** The most time, in milliseconds, one tick makes up after a stall. */
export const PACER_MAX_CATCH_UP_MS = 100;

/** The clock, timers, wait and yield the Worker's shell runs on; tests replace them with fakes. */
export interface Timers {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** Waits while word `index` of `header` holds `value`, at most `ms` milliseconds, as `Atomics.wait` does. */
  wait(header: Int32Array, index: number, value: number, ms: number): 'ok' | 'not-equal' | 'timed-out';
  /** Runs `fn` in a macrotask of its own, after the messages already queued (ADR-1045). */
  yield(fn: () => void): void;
}

/** A port of a `MessageChannel`, as much of it as the yield uses. */
export interface YieldPort {
  onmessage: ((event: unknown) => void) | null;
  postMessage(message: unknown): void;
}

/** The members of a scope that `systemTimers` reads. */
export interface TimerScope {
  performance: { now(): number };
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setImmediate?: (fn: () => void) => unknown;
  MessageChannel: new () => { readonly port1: YieldPort; readonly port2: YieldPort };
}

/** A yield through a message the scope posts to itself over a `MessageChannel`, for a scope without `setImmediate`. */
function channelYield(scope: TimerScope): (fn: () => void) => void {
  const channel = new scope.MessageChannel();
  const queue: (() => void)[] = [];
  channel.port1.onmessage = () => {
    queue.shift()?.();
  };
  return (fn) => {
    queue.push(fn);
    channel.port2.postMessage(null);
  };
}

/**
 * The timers of `scope`, by default the one the code runs in: `performance.now`, `setTimeout`, `clearTimeout`,
 * `Atomics.wait` as the wait, and as the yield `setImmediate` where the scope has it, as in Node.js, and otherwise a
 * message the scope posts to itself over a `MessageChannel`, made once here (ADR-1045).
 */
export function systemTimers(scope: TimerScope = globalThis as unknown as TimerScope): Timers {
  const setImmediate = scope.setImmediate;
  return {
    now: scope.performance.now.bind(scope.performance),
    setTimeout: scope.setTimeout.bind(scope),
    clearTimeout: scope.clearTimeout.bind(scope),
    wait: (header, index, value, ms) => Atomics.wait(header, index, value, ms),
    yield:
      setImmediate === undefined
        ? channelYield(scope)
        : (fn) => {
            setImmediate.call(scope, fn);
          },
  };
}

/** Works out the whole cycles owed at a clock, keeping the fraction, capped after a stall. */
export class TimerPacer {
  private readonly clockHz: number;
  private last = 0;
  private owed = 0;

  constructor(clockHz: number) {
    this.clockHz = clockHz;
  }

  start(nowMs: number): void {
    this.last = nowMs;
    this.owed = 0;
  }

  due(nowMs: number): number {
    const elapsed = Math.min(Math.max(nowMs - this.last, 0), PACER_MAX_CATCH_UP_MS);
    this.last = nowMs;
    this.owed += (elapsed * this.clockHz) / MS_PER_SECOND;
    const whole = Math.floor(this.owed);
    this.owed -= whole;
    return whole;
  }
}
