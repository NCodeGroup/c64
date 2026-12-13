// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Timers that run only when a test advances them, so the shell's pacing is deterministic.

import type { Timers } from '../../packages/core/src/worker/pacer.ts';

interface FakeTimer {
  readonly id: number;
  readonly due: number;
  readonly fn: () => void;
}

export class FakeTimers implements Timers {
  time = 0;
  private nextId = 1;
  private timers: FakeTimer[] = [];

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
}
