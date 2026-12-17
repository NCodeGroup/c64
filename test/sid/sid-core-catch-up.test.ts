// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { SID_LOG_ENTRIES, SID_RUN_MAX_CYCLES } from '../../packages/core/src/sid/engine.ts';
import { SLOT_SID_FLUSH } from '../../packages/core/src/state/layout.ts';
import { BLOCK_48000 as B, createSidRig, fireAt } from './sid-rig.ts';

describe("the SIDs' catch-up before a read and on a full log", () => {
  it('runs the engine through the cycle of a read before it asks the engine', () => {
    const rig = createSidRig();
    rig.clock.cycle = 50;
    rig.sid.read(0, 0x1b);
    expect(rig.engine.runs).toEqual([{ cycles: 51, writes: [] }]);
    expect(rig.engine.reads).toEqual([[0, 0x1b]]);
    expect(rig.sid.engineCycle).toBe(51);
  });

  it.each([
    [0x5a, 0x5a],
    [0x1a5, 0xa5],
    [-1, 0xff],
  ])('answers a read to which the engine answers %i with %i', (answer, expected) => {
    const rig = createSidRig();
    rig.engine.readAnswer = answer;
    expect(rig.sid.read(0, 0x1b)).toBe(expected);
  });

  it('gives the run of a read the writes logged before it', () => {
    const rig = createSidRig();
    rig.clock.cycle = 10;
    rig.sid.write(0, 0x12, 0x41);
    rig.clock.cycle = 12;
    rig.sid.read(0, 0x1b);
    expect(rig.engine.runs).toEqual([{ cycles: 13, writes: [[11, 0, 0x12, 0x41]] }]);
  });

  it('stamps a write after a read of cycle c from c + 1', () => {
    const rig = createSidRig();
    rig.clock.cycle = 50;
    rig.sid.read(0, 0x1b);
    rig.clock.cycle = 53;
    rig.sid.write(0, 0x18, 0x0f);
    fireAt(rig, B);
    expect(rig.engine.runs[1]).toEqual({ cycles: B - 51, writes: [[3, 0, 0x18, 0x0f]] });
  });

  it('runs the engine through the cycle of the write that fills the log', () => {
    const rig = createSidRig();
    rig.clock.cycle = 7;
    for (let entry = 0; entry < SID_LOG_ENTRIES; entry++) rig.sid.write(0, entry & 0x1f, entry & 0xff);
    const run = rig.engine.runs[0]!;
    expect([rig.engine.runs.length, run.cycles, run.writes.length]).toEqual([1, 8, SID_LOG_ENTRIES]);
    expect(run.writes[SID_LOG_ENTRIES - 1]).toEqual([8, 0, 0x1f, 0xff]);
    expect([rig.sid.entries, rig.sid.engineCycle]).toEqual([0, 8]);
  });

  it('does not run the engine for a write that leaves room in the log', () => {
    const rig = createSidRig();
    for (let entry = 0; entry < SID_LOG_ENTRIES - 1; entry++) rig.sid.write(0, 0x18, 0x0f);
    expect([rig.engine.runs.length, rig.sid.entries]).toEqual([0, SID_LOG_ENTRIES - 1]);
  });

  it('cuts a catch-up of more than 32,768 cycles into runs, the log in the first', () => {
    const rig = createSidRig();
    rig.clock.cancel(SLOT_SID_FLUSH);
    rig.sid.write(0, 0x18, 0x0f);
    rig.clock.cycle = 69999;
    rig.sid.read(0, 0x1b);
    expect(rig.engine.runs).toEqual([
      { cycles: SID_RUN_MAX_CYCLES, writes: [[1, 0, 0x18, 0x0f]] },
      { cycles: SID_RUN_MAX_CYCLES, writes: [] },
      { cycles: 4464, writes: [] },
    ]);
    expect(rig.sid.engineCycle).toBe(70000);
  });

  it('calls the engine once for two catch-ups to one cycle', () => {
    const rig = createSidRig();
    rig.sid.catchUpEvent(B);
    rig.sid.catchUpEvent(B);
    expect(rig.engine.runs.length).toBe(1);
  });

  it('runs no cycles, only the log, for a catch-up to a cycle the engine has passed', () => {
    const rig = createSidRig();
    rig.clock.cycle = 50;
    rig.sid.read(0, 0x1b);
    rig.sid.write(0, 0x18, 0x0f);
    rig.sid.catchUpEvent(50);
    expect(rig.engine.runs[1]).toEqual({ cycles: 0, writes: [[0, 0, 0x18, 0x0f]] });
    expect(rig.sid.engineCycle).toBe(51);
  });
});
