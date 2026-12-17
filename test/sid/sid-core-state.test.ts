// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { SID_MODEL_8580 } from '../../packages/core/src/sid/engine.ts';
import { PAN_MAX, REGION_HEADER, type Sid } from '../../packages/core/src/sid/sid.ts';
import {
  BLOCK_VERSION,
  SID_COUNT,
  SID_MAX,
  SID_MODEL,
  SID_PAN,
  SID_REGS,
  SID_REGS_PER_SID,
  SIDW_CLOCK,
  SIDW_COUNT,
  SIDW_SID_SIZE,
  SIDW_SIZE,
  SIDW_VERSION,
} from '../../packages/core/src/state/layout.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { createSidRig } from './sid-rig.ts';
import { STAND_IN_ONE_SID, STAND_IN_STATE, type StandInEngine } from './stand-in-engine.ts';

/** A gain under 0, and the least gain above PAN_MAX that a `Float32` holds. */
const UNDER_PAN = -0.01;
const PAST_PAN_MAX = PAN_MAX + 2 ** -23;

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

/** Makes the `SIDW` block hold one SID on the PAL clock, as a flush of the rig's SIDs writes it. */
function holdOneSid(sid: Sid): void {
  new Uint32Array(sid.stateBlock)[SIDW_COUNT / 4] = 1;
  new Float64Array(sid.stateBlock)[SIDW_CLOCK / 8] = PAL_PHI2_HZ;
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

describe("the SIDs' adopt", () => {
  it('starts new SIDs with the models and pans of the SID block where the SIDW block holds no SID', () => {
    const { sid, engine } = createSidRig();
    new Uint8Array(sid.block)[SID_MODEL] = SID_MODEL_8580;
    new Float32Array(sid.block, SID_PAN, 2).set([0.5, 0.25]);
    engine.calls.length = 0;
    sid.adopt();
    expect(engine.calls).toEqual([
      ['sid_init', PAL_PHI2_HZ, 48000, 1],
      ['sid_set_model', 0, SID_MODEL_8580],
      ['sid_set_pan', 0, 0.5, 0.25],
    ]);
  });

  it('replays each shadow register as a write where the SIDW block holds no SID', () => {
    const { sid, engine } = createSidRig();
    const shadows = new Uint8Array(sid.block, SID_REGS, SID_REGS_PER_SID);
    for (let register = 0; register < SID_REGS_PER_SID; register++) {
      shadows[register] = register + 0x40;
    }
    sid.adopt();
    const writes = Array.from(shadows, (value, register) => [0, 0, register, value]);
    expect(engine.runs).toEqual([{ cycles: 0, writes }]);
  });

  it('counts the engine from the cycle of the clock and drops the log at an adopt', () => {
    const { sid, clock, engine } = createSidRig();
    holdOneSid(sid);
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 500;
    sid.adopt();
    expect([sid.entries, sid.engineCycle, engine.runs.length]).toEqual([0, 500, 0]);
  });

  it('takes SID_MAX SIDs from the SID block', () => {
    const { sid, engine } = createSidRig();
    new Uint8Array(sid.block)[SID_COUNT] = SID_MAX;
    engine.calls.length = 0;
    sid.adopt();
    expect(engine.calls[0]).toEqual(['sid_init', PAL_PHI2_HZ, 48000, SID_MAX]);
  });

  it('takes gains of 0 and PAN_MAX from the SID block', () => {
    const { sid, engine } = createSidRig();
    new Uint8Array(sid.block)[SID_COUNT] = 2;
    new Float32Array(sid.block, SID_PAN, 4).set([0, PAN_MAX, PAN_MAX, 0]);
    engine.calls.length = 0;
    sid.adopt();
    expect(engine.calls.filter((call) => call[0] === 'sid_set_pan')).toEqual([
      ['sid_set_pan', 0, 0, PAN_MAX],
      ['sid_set_pan', 1, PAN_MAX, 0],
    ]);
  });

  it.each<[string, (sid: Sid) => void, string]>([
    [
      'another layout version',
      (sid) => {
        new Uint16Array(sid.stateBlock, 0, 8)[BLOCK_VERSION / 2] = SIDW_VERSION + 1;
      },
      'layout version',
    ],
    [
      'no SID',
      (sid) => {
        new Uint8Array(sid.block)[SID_COUNT] = 0;
      },
      "'SID ' block holds count 0",
    ],
    [
      'four SIDs',
      (sid) => {
        new Uint8Array(sid.block)[SID_COUNT] = SID_MAX + 1;
      },
      "'SID ' block holds count 4",
    ],
    [
      'model 2',
      (sid) => {
        new Uint8Array(sid.block)[SID_MODEL] = 2;
      },
      "'SID ' block holds model 2 for SID 0",
    ],
    [
      'a gain of 1.5',
      (sid) => {
        new Float32Array(sid.block, SID_PAN, 1)[0] = 1.5;
      },
      "'SID ' block holds the pan 1.5 and 1 for SID 0",
    ],
    [
      'a gain that is no number',
      (sid) => {
        new Float32Array(sid.block, SID_PAN, 1)[0] = Number.NaN;
      },
      "'SID ' block holds the pan NaN and 1 for SID 0",
    ],
    [
      'a left gain under 0',
      (sid) => {
        new Float32Array(sid.block, SID_PAN, 1)[0] = UNDER_PAN;
      },
      `'SID ' block holds the pan ${Math.fround(UNDER_PAN)} and 1 for SID 0`,
    ],
    [
      'a left gain just past PAN_MAX',
      (sid) => {
        new Float32Array(sid.block, SID_PAN, 1)[0] = PAST_PAN_MAX;
      },
      `'SID ' block holds the pan ${PAST_PAN_MAX} and 1 for SID 0`,
    ],
    [
      'a right gain of 1.5',
      (sid) => {
        new Float32Array(sid.block, SID_PAN, 2)[1] = 1.5;
      },
      "'SID ' block holds the pan 1 and 1.5 for SID 0",
    ],
    [
      'a right gain under 0',
      (sid) => {
        new Float32Array(sid.block, SID_PAN, 2)[1] = UNDER_PAN;
      },
      `'SID ' block holds the pan 1 and ${Math.fround(UNDER_PAN)} for SID 0`,
    ],
    [
      'two saved SIDs',
      (sid) => {
        holdOneSid(sid);
        new Uint32Array(sid.stateBlock)[SIDW_COUNT / 4] = 2;
      },
      "'SIDW' block holds 2 SIDs, the 'SID ' block 1",
    ],
    [
      'another clock',
      (sid) => {
        holdOneSid(sid);
        new Float64Array(sid.stateBlock)[SIDW_CLOCK / 8] = 1000000;
      },
      "'SIDW' block holds a clock of 1000000 Hz",
    ],
  ])('refuses blocks with %s and calls no engine', (_, damage, message) => {
    const { sid, engine } = createSidRig();
    damage(sid);
    engine.calls.length = 0;
    expect(() => sid.adopt()).toThrow(message);
    expect([engine.calls, engine.runs]).toEqual([[], []]);
  });
});

describe("the SIDs' adopt of a saved state", () => {
  it('gives the engine the rate of the host before and after it loads the SIDW block where it holds SIDs', () => {
    const { sid, engine } = createSidRig();
    holdOneSid(sid);
    engine.calls.length = 0;
    sid.adopt();
    expect(engine.calls).toEqual([
      ['sid_set_sample_rate', 48000],
      ['sid_state_load', STAND_IN_ONE_SID],
      ['sid_set_sample_rate', 48000],
    ]);
  });

  it('gives the state region the image of the SIDW block where it holds SIDs', () => {
    const { sid, engine } = createSidRig();
    holdOneSid(sid);
    image(sid).fill(0xa5, REGION_HEADER, STAND_IN_ONE_SID);
    sid.adopt();
    expect(region(engine).subarray(0, STAND_IN_ONE_SID)).toEqual(image(sid).subarray(0, STAND_IN_ONE_SID));
  });

  it('refuses a state the engine refuses to load and keeps the log and E', () => {
    const { sid, clock, engine } = createSidRig();
    holdOneSid(sid);
    engine.loadAnswer = -1;
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 500;
    expect(() => sid.adopt()).toThrow("the SID module refused the 'SIDW' block's state");
    expect([sid.entries, sid.engineCycle]).toEqual([1, 0]);
  });

  it('refuses a rate the engine refuses before it loads the SIDW block and keeps the log and E', () => {
    const { sid, clock, engine } = createSidRig();
    holdOneSid(sid);
    engine.rateAnswer = -1;
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 500;
    engine.calls.length = 0;
    expect(() => sid.adopt()).toThrow('the SID module refused a sample rate of 48000 Hz');
    expect([engine.calls, sid.entries, sid.engineCycle]).toEqual([[['sid_set_sample_rate', 48000]], 1, 0]);
  });
});
