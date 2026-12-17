// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { SID_MODEL_6581, SID_MODEL_8580 } from '../../packages/core/src/sid/engine.ts';
import { SID_MODEL, SID_PAN, SLOT_SID_FLUSH } from '../../packages/core/src/state/layout.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { BLOCK_48000 as B, createSidRig } from './sid-rig.ts';

/** The cycles of an audio block on the PAL clock at 44,100 Hz. */
const BLOCK_44100 = 2859;

describe("the SIDs' model, pan and sample rate", () => {
  it('runs the engine up to the cycle of a change of model, then sets the model', () => {
    const { sid, clock, engine } = createSidRig();
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 100;
    engine.calls.length = 0;
    sid.setModel(0, SID_MODEL_8580);
    expect(engine.runs).toEqual([{ cycles: 100, writes: [[1, 0, 0x18, 0x0f]] }]);
    expect(engine.calls).toEqual([['sid_set_model', 0, SID_MODEL_8580]]);
  });

  it('keeps the model of a change in the SID block', () => {
    const { sid } = createSidRig();
    sid.setModel(0, SID_MODEL_8580);
    expect(new Uint8Array(sid.block)[SID_MODEL]).toBe(SID_MODEL_8580);
  });

  it('refuses a model the engine refuses and keeps the model of the SID block', () => {
    const { sid, engine } = createSidRig();
    engine.modelAnswer = -1;
    expect(() => sid.setModel(0, 2)).toThrow('the SID module refused model 2 for SID 0');
    expect(new Uint8Array(sid.block)[SID_MODEL]).toBe(SID_MODEL_6581);
  });

  it('runs the engine up to the cycle of a change of pan, then sets the pan', () => {
    const { sid, clock, engine } = createSidRig();
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 100;
    engine.calls.length = 0;
    sid.setPan(0, 0.5, 0.25);
    expect(engine.runs).toEqual([{ cycles: 100, writes: [[1, 0, 0x18, 0x0f]] }]);
    expect(engine.calls).toEqual([['sid_set_pan', 0, 0.5, 0.25]]);
  });

  it('keeps the pan of a change in the SID block', () => {
    const { sid } = createSidRig();
    sid.setPan(0, 0.5, 0.25);
    expect(Array.from(new Float32Array(sid.block, SID_PAN, 2))).toEqual([0.5, 0.25]);
  });

  it('refuses a pan the engine refuses and keeps the pan of the SID block', () => {
    const { sid, engine } = createSidRig();
    engine.panAnswer = -1;
    expect(() => sid.setPan(0, 1.5, 1)).toThrow('the SID module refused the pan 1.5 and 1 for SID 0');
    expect(Array.from(new Float32Array(sid.block, SID_PAN, 2))).toEqual([1, 1]);
  });

  it('runs the engine up to the cycle of a change of rate, then sets the rate', () => {
    const { sid, clock, engine } = createSidRig();
    sid.write(0, 0x18, 0x0f);
    clock.cycle = 100;
    engine.calls.length = 0;
    sid.setSampleRate(44100);
    expect(engine.runs).toEqual([{ cycles: 100, writes: [[1, 0, 0x18, 0x0f]] }]);
    expect(engine.calls).toEqual([['sid_set_sample_rate', 44100]]);
  });

  it('counts the cycles of a block at the rate of a change', () => {
    const { sid } = createSidRig();
    sid.setSampleRate(44100);
    expect([sid.sampleRate, sid.blockCycles]).toEqual([44100, BLOCK_44100]);
  });

  it('arms the next block from the cycle of a change of rate', () => {
    const { sid, clock } = createSidRig();
    clock.cycle = 100;
    sid.setSampleRate(44100);
    expect(clock.due[SLOT_SID_FLUSH]).toBe(100 + BLOCK_44100);
  });

  it('refuses a rate the engine refuses and keeps the rate and the armed block', () => {
    const { sid, clock, engine } = createSidRig();
    engine.rateAnswer = -1;
    clock.cycle = 100;
    expect(() => sid.setSampleRate(7999)).toThrow('the SID module refused a sample rate of 7999 Hz');
    expect([sid.sampleRate, sid.blockCycles, clock.due[SLOT_SID_FLUSH]]).toEqual([48000, B, B]);
  });

  it('starts the engine at the rate of the last change at a power-on', () => {
    const { sid, engine } = createSidRig();
    sid.setSampleRate(44100);
    engine.calls.length = 0;
    sid.powerOn();
    expect(engine.calls[0]).toEqual(['sid_init', PAL_PHI2_HZ, 44100, 1]);
  });
});
