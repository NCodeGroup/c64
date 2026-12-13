// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  S_CYCLE_HI,
  S_CYCLE_LO,
  S_FRAME,
} from '../../packages/core/src/protocol/layout.ts';
import { FRAME_STATS_WINDOW, FrameStats, StatusBlock } from '../../packages/core/src/worker/status.ts';

function block(): { words: Int32Array; status: StatusBlock } {
  const words = new Int32Array(CTL_STATUS_WORDS);
  return { words, status: new StatusBlock(words) };
}

describe('StatusBlock', () => {
  it('returns what set stored', () => {
    const { status } = block();
    status.set(S_FRAME, 1234);
    expect(status.get(S_FRAME)).toBe(1234);
  });

  it('rejects a word below the status area', () => {
    expect(() => block().status.set(CTL_STATUS_FIRST - 1, 1)).toThrow(RangeError);
  });

  it('rejects a word above the status area', () => {
    expect(() => block().status.get(CTL_STATUS_FIRST + CTL_STATUS_WORDS)).toThrow(RangeError);
  });

  it('rejects a view of the wrong length', () => {
    expect(() => new StatusBlock(new Int32Array(CTL_STATUS_WORDS - 1))).toThrow(RangeError);
  });

  it('stores the low word of a cycle count', () => {
    const { status } = block();
    status.setCycle(2 ** 32 + 5);
    expect(status.get(S_CYCLE_LO)).toBe(5);
  });

  it('stores the high word of a cycle count', () => {
    const { status } = block();
    status.setCycle(2 ** 32 + 5);
    expect(status.get(S_CYCLE_HI)).toBe(1);
  });

  it('returns a snapshot that is a copy', () => {
    const { status, words } = block();
    status.set(S_FRAME, 7);
    const copy = status.snapshot();
    copy[S_FRAME - CTL_STATUS_FIRST] = 99;
    expect(words[S_FRAME - CTL_STATUS_FIRST]).toBe(7);
  });
});

describe('FrameStats', () => {
  it('averages the pushed times', () => {
    const stats = new FrameStats();
    for (const us of [100, 200, 300]) {
      stats.push(us);
    }
    expect(stats.average).toBe(200);
  });

  it('reports the worst pushed time', () => {
    const stats = new FrameStats();
    for (const us of [100, 300, 200]) {
      stats.push(us);
    }
    expect(stats.worst).toBe(300);
  });

  it('averages only the last window', () => {
    const stats = new FrameStats();
    for (let i = 0; i < 70; i++) {
      stats.push(10);
    }
    for (let i = 0; i < FRAME_STATS_WINDOW; i++) {
      stats.push(20);
    }
    expect(stats.average).toBe(20);
  });

  it('is zero when empty', () => {
    const stats = new FrameStats();
    expect([stats.average, stats.worst]).toEqual([0, 0]);
  });

  it('is empty after clear', () => {
    const stats = new FrameStats();
    stats.push(50);
    stats.clear();
    expect([stats.average, stats.worst]).toEqual([0, 0]);
  });
});
