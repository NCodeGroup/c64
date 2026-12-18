// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Timers that run only when a test advances them, so the shell's pacing is deterministic.

import { AUDIO_HEADER_BYTES } from '../../packages/core/src/protocol/layout.ts';
import type { Timers } from '../../packages/core/src/worker/pacer.ts';

interface FakeTimer {
  readonly id: number;
  readonly due: number;
  readonly fn: () => void;
}

/** A wait the code under test made: the word, the value it waited on and the timeout. */
export interface FakeWait {
  readonly index: number;
  readonly value: number;
  readonly ms: number;
}

/** The step, in milliseconds, by which `runFor` moves the time on while no yield is queued. */
const RUN_STEP_MS = 1;
/** The rounds of yields in a row that `runFor` runs while the time stands still before it throws, not hangs. */
const RUNAWAY_ROUNDS = 100_000;

/** What a wait answers, as `Atomics.wait` does. */
export type WaitResult = ReturnType<Timers['wait']>;

/** What a wait does in place of moving the time on, such as the quanta of a simulated worklet. */
export type WaitHook = (header: Int32Array, index: number, value: number, ms: number) => WaitResult;

export class FakeTimers implements Timers {
  time = 0;
  /** The waits made so far, oldest first. */
  readonly waits: FakeWait[] = [];
  /** Where it is set, each wait is recorded and then handed to it, and it alone moves the time. */
  onWait: WaitHook | undefined;
  private nextId = 1;
  private timers: FakeTimer[] = [];
  private yields: (() => void)[] = [];

  now(): number {
    return this.time;
  }

  setTimeout(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.push({ id, due: this.time + ms, fn });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.timers = this.timers.filter((timer) => timer.id !== handle);
  }

  /** Runs each timer due within the next `ms`, in due order, and leaves the time at the end of the span. */
  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      let next: FakeTimer | undefined;
      for (const timer of this.timers) {
        if (timer.due <= target && (next === undefined || timer.due < next.due)) next = timer;
      }
      if (next === undefined) break;
      this.timers = this.timers.filter((timer) => timer !== next);
      this.time = Math.max(this.time, next.due);
      next.fn();
    }
    this.time = Math.max(this.time, target);
  }

  /** Moves the time on without running a timer, as a slow callback would. */
  skip(ms: number): void {
    this.time += ms;
  }

  get pending(): number {
    return this.timers.length;
  }

  /**
   * Records the wait and never blocks: hands it to `onWait` where that is set, and otherwise returns 'not-equal' where
   * the word holds another value, or moves the time on by `ms` without running a timer, as a thread blocked in
   * `Atomics.wait` would, and returns 'timed-out'.
   */
  wait(header: Int32Array, index: number, value: number, ms: number): WaitResult {
    this.waits.push({ index, value, ms });
    if (this.onWait !== undefined) return this.onWait(header, index, value, ms);
    if (Atomics.load(header, index) !== value) return 'not-equal';
    this.time += ms;
    return 'timed-out';
  }

  /** Queues `fn` until `runYields` runs it. */
  yield(fn: () => void): void {
    this.yields.push(fn);
  }

  /** Runs the yields queued before the call, oldest first, and returns their count; a yield they queue waits. */
  runYields(): number {
    const due = this.yields;
    this.yields = [];
    for (const fn of due) fn();
    return due.length;
  }

  get pendingYields(): number {
    return this.yields.length;
  }

  /**
   * Runs the code under test for `ms` of fake time, as a scope runs its tasks: the queued yields and then the timers
   * due by the time they leave, and where no yield is queued, the timers of the next RUN_STEP_MS. A wait moves the time
   * on, so the time can end past the span. Throws where RUNAWAY_ROUNDS rounds of yields leave the time where it was.
   */
  runFor(ms: number): void {
    const end = this.time + ms;
    let still = 0;
    while (this.time < end) {
      const before = this.time;
      if (this.runYields() === 0) {
        this.advance(Math.min(RUN_STEP_MS, end - this.time));
      } else {
        this.advance(0);
      }
      still = this.time === before ? still + 1 : 0;
      if (still === RUNAWAY_ROUNDS) {
        throw new Error(`${RUNAWAY_ROUNDS} rounds of yields left the time at ${this.time} ms`);
      }
    }
  }
}

/** An audio ring header whose words are all 0, for a test of a wait on one of its words. */
export function makeWakeHeader(): Int32Array {
  return new Int32Array(new SharedArrayBuffer(AUDIO_HEADER_BYTES));
}
