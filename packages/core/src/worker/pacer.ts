// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { MS_PER_SECOND } from '../protocol/layout.ts';

export { MS_PER_SECOND };

/** The timer pacer's tick, in milliseconds. */
export const PACER_TICK_MS = 4;

/** The most time, in milliseconds, one tick makes up after a stall. */
export const PACER_MAX_CATCH_UP_MS = 100;

/** The clock and timers the Worker's shell runs on; tests replace them with fakes. */
export interface Timers {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

interface TimerScope {
  performance: { now(): number };
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** The timers of the scope the code runs in: `performance.now`, `setTimeout` and `clearTimeout`. */
export function systemTimers(): Timers {
  const scope = globalThis as unknown as TimerScope;
  return {
    now: scope.performance.now.bind(scope.performance),
    setTimeout: scope.setTimeout.bind(scope),
    clearTimeout: scope.clearTimeout.bind(scope),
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
