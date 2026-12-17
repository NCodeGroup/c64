// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Sid } from '../../packages/core/src/sid/sid.ts';
import { SID_MAX, SIDW_CLOCK, SIDW_SID_SIZE, SIDW_SIDS, SIDW_SIZE } from '../../packages/core/src/state/layout.ts';
import { createSidRig } from './sid-rig.ts';
import { STAND_IN_ONE_SID, STAND_IN_STATE, type StandInEngine } from './stand-in-engine.ts';

/** The state region's header: the clock, the rate, the count and the engine's bytes for each SID. */
const REGION_HEADER = SIDW_SIDS - SIDW_CLOCK;

/** The stand-in's state region, as long as the image a `SIDW` block holds. */
function region(engine: StandInEngine): Uint8Array {
  return new Uint8Array(engine.memory.buffer, STAND_IN_STATE, SIDW_SIZE - SIDW_CLOCK);
}

/** The image of the state region that the `SIDW` block holds after its header. */
function image(sid: Sid): Uint8Array {
  return new Uint8Array(sid.stateBlock, SIDW_CLOCK);
}

function all(view: Uint8Array, value: number): boolean {
  return view.every((byte) => byte === value);
}

describe("the SIDs' flush", () => {
  it('runs the engine up to the cycle of a flush, then saves its state', () => {
    const { sid, clock, engine } = createSidRig();
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 100;
    engine.calls.length = 0;
    sid.flush();
    expect(engine.runs).toEqual([{ cycles: 100, writes: [[1, 0, 0x18, 0x0f]] }]);
    expect(engine.calls).toEqual([['sid_state_save']]);
  });

  it('copies the bytes the engine saved into the SIDW block after its header', () => {
    const { sid, engine } = createSidRig();
    region(engine).fill(0xa5);
    sid.flush();
    expect(all(image(sid).subarray(0, STAND_IN_ONE_SID), 0xa5)).toBe(true);
  });

  it('zeroes the SIDW block after the last SID the engine saved', () => {
    const { sid, engine } = createSidRig();
    region(engine).fill(0xa5);
    image(sid).fill(0xee);
    sid.flush();
    expect(all(image(sid).subarray(STAND_IN_ONE_SID), 0)).toBe(true);
  });

  it.each([
    ['an error', -2],
    ['no SID', REGION_HEADER],
    ['part of a SID', STAND_IN_ONE_SID + 1],
    ['four SIDs', REGION_HEADER + (SID_MAX + 1) * SIDW_SID_SIZE],
  ])('refuses a save of %s and leaves the SIDW block as it was', (_, bytes) => {
    const { sid, engine } = createSidRig();
    engine.saveAnswer = bytes;
    image(sid).fill(0xee);
    expect(() => sid.flush()).toThrow(`the SID module saved ${bytes} bytes of state`);
    expect(all(image(sid), 0xee)).toBe(true);
  });
});
