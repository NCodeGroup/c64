// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { SID_MODEL_8580 } from '../../packages/core/src/sid/engine.ts';
import {
  SID_MODEL,
  SID_PAN,
  SID_REGS,
  SID_REGS_SIZE,
  SIDW_CLOCK,
  SLOT_SID_FLUSH,
} from '../../packages/core/src/state/layout.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { BLOCK_48000 as B, createSidRig, fireAt } from './sid-rig.ts';

function allZero(view: Uint8Array): boolean {
  return !view.some((value) => value !== 0);
}

describe("the SIDs' power-on and reset", () => {
  it('starts the engine again at a power-on, with the models and pans of its block', () => {
    const { sid, engine } = createSidRig();
    new Uint8Array(sid.block)[SID_MODEL] = SID_MODEL_8580;
    new Float32Array(sid.block, SID_PAN, 2).set([0.5, 0.25]);
    engine.calls.length = 0;
    sid.powerOn();
    expect(engine.calls).toEqual([
      ['sid_init', PAL_PHI2_HZ, 48000, 1],
      ['sid_set_model', 0, 1],
      ['sid_set_pan', 0, 0.5, 0.25],
    ]);
  });

  it('zeroes the shadow registers at a power-on', () => {
    const { sid } = createSidRig();
    const shadows = new Uint8Array(sid.block, SID_REGS, SID_REGS_SIZE);
    sid.write(0, 0x18, 0x0f);
    sid.powerOn();
    expect(allZero(shadows)).toBe(true);
  });

  it('zeroes the image of the SIDW block at a power-on', () => {
    const { sid } = createSidRig();
    const image = new Uint8Array(sid.stateBlock, SIDW_CLOCK);
    image.fill(0xee);
    sid.powerOn();
    expect(allZero(image)).toBe(true);
  });

  it('drops the log at a power-on and counts the engine from the cycle of the clock', () => {
    const { sid, clock, engine } = createSidRig();
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 500;
    sid.powerOn();
    expect([sid.entries, sid.engineCycle, engine.runs.length]).toEqual([0, 500, 0]);
  });

  it('arms slot SID_FLUSH a block after the cycle of a power-on', () => {
    const { sid, clock } = createSidRig();
    clock.powerOn();
    sid.powerOn();
    expect(clock.due[SLOT_SID_FLUSH]).toBe(B);
  });

  it('keeps the frames it holds through a power-on', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    rig.sid.powerOn();
    expect(rig.sid.held).toBe(164);
  });

  it('runs the engine up to the cycle of a reset, then resets it', () => {
    const { sid, clock, engine } = createSidRig();
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 100;
    engine.calls.length = 0;
    sid.reset();
    expect(engine.runs).toEqual([{ cycles: 100, writes: [[1, 0, 0x18, 0x0f]] }]);
    expect(engine.calls).toEqual([['sid_reset']]);
  });

  it('zeroes the shadow registers at a reset', () => {
    const { sid } = createSidRig();
    const shadows = new Uint8Array(sid.block, SID_REGS, SID_REGS_SIZE);
    sid.write(0, 0x18, 0x0f);
    sid.reset();
    expect(allZero(shadows)).toBe(true);
  });

  it('leaves the audio block running through a reset', () => {
    const { sid, clock } = createSidRig();
    clock.cycle = 100;
    sid.reset();
    expect(clock.due[SLOT_SID_FLUSH]).toBe(B);
  });
});
