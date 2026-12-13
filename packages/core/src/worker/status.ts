// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { CTL_STATUS_FIRST, CTL_STATUS_WORDS, S_CYCLE_HI, S_CYCLE_LO } from '../protocol/layout.ts';

/** How many frame times the statistics average over. */
export const FRAME_STATS_WINDOW = 64;

const WORD_RANGE = 2 ** 32;

/** The status words of the `ctl` block, words `CTL_STATUS_FIRST` to the end of the status area. */
export class StatusBlock {
  private readonly words: Int32Array;

  constructor(words: Int32Array) {
    if (words.length !== CTL_STATUS_WORDS) {
      throw new RangeError(`status block needs ${CTL_STATUS_WORDS} words, got ${words.length}`);
    }
    this.words = words;
  }

  set(word: number, value: number): void {
    Atomics.store(this.words, this.index(word), value);
  }

  get(word: number): number {
    return Atomics.load(this.words, this.index(word));
  }

  setCycle(cycle: number): void {
    this.set(S_CYCLE_LO, cycle % WORD_RANGE);
    this.set(S_CYCLE_HI, Math.floor(cycle / WORD_RANGE));
  }

  snapshot(): Int32Array {
    return this.words.slice();
  }

  private index(word: number): number {
    const index = word - CTL_STATUS_FIRST;
    if (!Number.isInteger(word) || index < 0 || index >= CTL_STATUS_WORDS) {
      throw new RangeError(`word ${word} is not a status word`);
    }
    return index;
  }
}

/** The average and the worst of the last `FRAME_STATS_WINDOW` frame times, in microseconds. */
export class FrameStats {
  private readonly ring = new Float64Array(FRAME_STATS_WINDOW);
  private next = 0;
  private count = 0;

  push(us: number): void {
    this.ring[this.next] = us;
    this.next = (this.next + 1) % FRAME_STATS_WINDOW;
    if (this.count < FRAME_STATS_WINDOW) {
      this.count++;
    }
  }

  get average(): number {
    if (this.count === 0) {
      return 0;
    }
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      sum += this.ring[i] ?? 0;
    }
    return Math.round(sum / this.count);
  }

  get worst(): number {
    let worst = 0;
    for (let i = 0; i < this.count; i++) {
      worst = Math.max(worst, this.ring[i] ?? 0);
    }
    return Math.round(worst);
  }

  clear(): void {
    this.next = 0;
    this.count = 0;
  }
}
