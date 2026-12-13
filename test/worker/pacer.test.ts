// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { PACER_MAX_CATCH_UP_MS, systemTimers, TimerPacer } from '../../packages/core/src/worker/pacer.ts';

const HZ = 1000;
const WAIT_MS = 20;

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
});
