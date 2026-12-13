// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { HiddenPause } from '../../packages/web/src/machine/visibility.ts';

class FakeDocument extends EventTarget {
  hidden = false;

  show(hidden: boolean): void {
    this.hidden = hidden;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

function setUp(keepRunning = false, hidden = false): { page: FakeDocument; calls: string[]; pause: HiddenPause } {
  const page = new FakeDocument();
  page.hidden = hidden;
  const calls: string[] = [];
  const pause = new HiddenPause(page, { run: () => calls.push('run'), pause: () => calls.push('pause') }, keepRunning);
  return { page, calls, pause };
}

describe('HiddenPause', () => {
  it('pauses the machine when the page is hidden', () => {
    const { page, calls } = setUp();
    page.show(true);
    expect(calls).toEqual(['pause']);
  });

  it('runs the machine again when the page is shown', () => {
    const { page, calls } = setUp();
    page.show(true);
    page.show(false);
    expect(calls).toEqual(['pause', 'run']);
  });

  it('pauses at once when the page is hidden as it starts', () => {
    const { calls } = setUp(false, true);
    expect(calls).toEqual(['pause']);
  });

  it('leaves the machine running when the page is hidden and the setting keeps it running', () => {
    const { page, calls } = setUp(true);
    page.show(true);
    expect(calls).toEqual([]);
  });

  it('runs the machine it paused when the setting turns on while the page is hidden', () => {
    const { page, calls, pause } = setUp();
    page.show(true);
    pause.keepRunning = true;
    expect(calls).toEqual(['pause', 'run']);
  });

  it('pauses the machine when the setting turns off while the page is hidden', () => {
    const { page, calls, pause } = setUp(true);
    page.show(true);
    pause.keepRunning = false;
    expect(calls).toEqual(['pause']);
  });

  it('reports the setting', () => {
    const { pause } = setUp(true);
    expect(pause.keepRunning).toBe(true);
  });

  it('runs nothing when a shown page is shown again', () => {
    const { page, calls } = setUp();
    page.show(false);
    expect(calls).toEqual([]);
  });

  it('stops watching the page once disposed', () => {
    const { page, calls, pause } = setUp();
    pause.dispose();
    page.show(true);
    expect(calls).toEqual([]);
  });
});
