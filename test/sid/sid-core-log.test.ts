// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { SID_REGS, SID_REGS_SIZE, SLOT_SID_FLUSH } from '../../packages/core/src/state/layout.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { BLOCK_48000 as B, createClock, createSid, createSidRig, fireAt } from './sid-rig.ts';
import { StandInEngine } from './stand-in-engine.ts';

describe("the SIDs' write log and audio block", () => {
  it('starts one 6581 at pan 1 and 1 on the clock and the rate', () => {
    const { engine } = createSidRig();
    expect(engine.calls).toEqual([
      ['sid_init', PAL_PHI2_HZ, 48000, 1],
      ['sid_set_model', 0, 0],
      ['sid_set_pan', 0, 1, 1],
    ]);
  });

  it('arms slot SID_FLUSH a block after the cycle it starts in', () => {
    const clock = createClock();
    clock.cycle = 1000;
    createSid(clock, new StandInEngine());
    expect(clock.due[SLOT_SID_FLUSH]).toBe(1000 + B);
  });

  it.each([
    [2627, PAL_PHI2_HZ, 48000],
    [2859, PAL_PHI2_HZ, 44100],
    [17600, 1100000, 8000],
    [600, 900000, 192000],
  ])('counts %i cycles for a block on a clock of %d Hz at %i Hz', (cycles, clockHz, sampleRate) => {
    expect(createSid(createClock(), new StandInEngine(), clockHz, sampleRate).blockCycles).toBe(cycles);
  });

  it.each(['initAnswer', 'modelAnswer', 'panAnswer'] as const)(
    'refuses to start where the engine answers -1 to %s',
    (answer) => {
      const clock = createClock();
      const engine = new StandInEngine();
      engine[answer] = -1;
      expect(() => createSid(clock, engine)).toThrow(RangeError);
      expect(clock.due[SLOT_SID_FLUSH]).toBe(Number.POSITIVE_INFINITY);
    },
  );

  it('stamps a write of cycle c with c + 1 less the cycles the engine has clocked', () => {
    const rig = createSidRig();
    rig.clock.cycle = 100;
    rig.sid.write(0, 0x18, 0x0f);
    fireAt(rig, B);
    expect(rig.engine.runs).toEqual([{ cycles: B, writes: [[101, 0, 0x18, 0x0f]] }]);
  });

  it('stamps a write after a catch-up from the cycle the engine reached', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    rig.clock.cycle = B + 3;
    rig.sid.write(0, 0x04, 0x21);
    fireAt(rig, 2 * B);
    expect(rig.engine.runs[1]).toEqual({ cycles: B, writes: [[4, 0, 0x04, 0x21]] });
  });

  it('logs the two writes of a read-modify-write instruction as two entries', () => {
    const rig = createSidRig();
    rig.clock.cycle = 10;
    rig.sid.write(0, 0x04, 0x20);
    rig.clock.cycle = 11;
    rig.sid.write(0, 0x04, 0x21);
    fireAt(rig, B);
    expect(rig.engine.runs[0]!.writes).toEqual([
      [11, 0, 0x04, 0x20],
      [12, 0, 0x04, 0x21],
    ]);
  });

  it('runs the engine up to the cycle of slot SID_FLUSH', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    expect([rig.engine.runs.length, rig.engine.runs[0]!.cycles, rig.sid.engineCycle]).toEqual([1, 2627, 2627]);
  });

  it('arms the next block from the cycle of slot SID_FLUSH', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    expect(rig.events.fired).toEqual([[SLOT_SID_FLUSH, B]]);
    expect(rig.clock.due[SLOT_SID_FLUSH]).toBe(2 * B);
  });

  it('keeps the last value written in the shadow register of its SID', () => {
    const rig = createSidRig();
    rig.sid.write(0, 0x18, 0x0f);
    rig.sid.write(1, 0x04, 0x21);
    const regs = new Uint8Array(rig.sid.block, SID_REGS, SID_REGS_SIZE);
    expect([regs[0x18], regs[32 + 0x04]]).toEqual([0x0f, 0x21]);
  });
});
