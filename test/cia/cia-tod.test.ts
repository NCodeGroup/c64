// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  type Cia,
  CRA_TOD_50,
  CRB_ALARM,
  REG_CRA,
  REG_CRB,
  REG_TOD_HOUR,
  REG_TOD_MIN,
  REG_TOD_SEC,
  REG_TOD_TENTH,
  TOD_DIV_MAX,
  TOD_INT0,
  TOD_POWER_PHASE,
  TOD_PULSE,
} from '../../packages/core/src/cia/cia.ts';
import { CIA_TOD_DIV, CIA_TOD_LATE, SLOT_TOD1 } from '../../packages/core/src/state/layout.ts';
import { type CiaRig, createCia, todEvent, todPulse, todTick } from './helpers.ts';

/** Writes the hours, minutes, seconds and tenths, in that order. */
function setTime(cia: Cia, hour: number, min: number, sec: number, tenth: number): void {
  cia.write(REG_TOD_HOUR, hour);
  cia.write(REG_TOD_MIN, min);
  cia.write(REG_TOD_SEC, sec);
  cia.write(REG_TOD_TENTH, tenth);
}

/** Reads the hours, minutes, seconds and tenths, in that order. */
function readTime(cia: Cia): number[] {
  return [cia.read(REG_TOD_HOUR), cia.read(REG_TOD_MIN), cia.read(REG_TOD_SEC), cia.read(REG_TOD_TENTH)];
}

/** Runs `count` pulses of the mains and returns the tenths after each, read without the latch. */
function tenthsOver(rig: CiaRig, count: number): number[] {
  const tenths: number[] = [];
  for (let i = 0; i < count; i++) {
    todPulse(rig);
    tenths.push(rig.cia.read(REG_TOD_TENTH));
  }
  return tenths;
}

describe('the time of day', () => {
  it('takes a pulse of the mains every 19705 cycles, the first 18070 cycles after power-on', () => {
    const { clock } = createCia();
    expect([TOD_PULSE, TOD_POWER_PHASE]).toEqual([19705, 18070]);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE);
  });

  it('starts on a write of the tenths and stops on a write of the hours, and neither moves the pulses', () => {
    const { cia, clock } = createCia();
    clock.cycle = 100;
    cia.write(REG_TOD_TENTH, 0);
    expect(cia.todStopped).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE);
    cia.write(REG_TOD_HOUR, 0x08);
    expect(cia.todStopped).toBe(1);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE);
    cia.write(REG_TOD_MIN, 0x30);
    cia.write(REG_TOD_SEC, 0x15);
    expect(cia.todStopped).toBe(1);
    cia.write(REG_TOD_TENTH, 0x04);
    expect(cia.todStopped).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE);
  });

  it('counts no pulse while the clock is stopped', () => {
    const rig = createCia();
    expect(tenthsOver(rig, 7)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(rig.cia.todDiv).toBe(0);
    expect(readTime(rig.cia)).toEqual([0x01, 0x00, 0x00, 0x00]);
  });

  it('passes a tenth on the sixth pulse while CRA selects 60 Hz and on the fifth while it selects 50 Hz', () => {
    const rig = createCia();
    setTime(rig.cia, 0x08, 0x30, 0x15, 0x04);
    expect(tenthsOver(rig, 12)).toEqual([4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 6]);
    expect(readTime(rig.cia)).toEqual([0x08, 0x30, 0x15, 0x06]);
    rig.cia.write(REG_CRA, CRA_TOD_50);
    expect(tenthsOver(rig, 10)).toEqual([6, 6, 6, 6, 7, 7, 7, 7, 7, 8]);
  });

  it('times each pulse from the cycle the one before was due', () => {
    const rig = createCia();
    setTime(rig.cia, 0x08, 0x30, 0x15, 0x04);
    expect(todTick(rig)).toBe(TOD_POWER_PHASE + 5 * TOD_PULSE);
    expect(rig.clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE + 6 * TOD_PULSE);
  });

  it.each([
    [
      [0x08, 0x59, 0x59, 0x09],
      [0x09, 0x00, 0x00, 0x00],
    ],
    [
      [0x09, 0x59, 0x59, 0x09],
      [0x10, 0x00, 0x00, 0x00],
    ],
    [
      [0x10, 0x29, 0x59, 0x09],
      [0x10, 0x30, 0x00, 0x00],
    ],
    [
      [0x10, 0x30, 0x19, 0x09],
      [0x10, 0x30, 0x20, 0x00],
    ],
  ])('carries %j to %j', (from, to) => {
    const rig = createCia();
    setTime(rig.cia, from[0]!, from[1]!, from[2]!, from[3]!);
    todTick(rig);
    expect(readTime(rig.cia)).toEqual(to);
  });

  it.each([
    [
      [0x08, 0x30, 0x69, 0x09],
      [0x08, 0x30, 0x70, 0x00],
    ],
    [
      [0x08, 0x30, 0x79, 0x09],
      [0x08, 0x30, 0x00, 0x00],
    ],
    [
      [0x08, 0x69, 0x59, 0x09],
      [0x08, 0x70, 0x00, 0x00],
    ],
    [
      [0x08, 0x79, 0x59, 0x09],
      [0x08, 0x00, 0x00, 0x00],
    ],
  ])('carries from 59 only, as TOD::increment() does: %j to %j', (from, to) => {
    const rig = createCia();
    setTime(rig.cia, from[0]!, from[1]!, from[2]!, from[3]!);
    todTick(rig);
    expect(readTime(rig.cia)).toEqual(to);
  });

  it('flips AM and PM when the hours leave 11', () => {
    const rig = createCia();
    setTime(rig.cia, 0x11, 0x59, 0x59, 0x09);
    todTick(rig);
    expect(rig.cia.read(REG_TOD_HOUR)).toBe(0x92);
    rig.cia.read(REG_TOD_TENTH);
    setTime(rig.cia, 0x12, 0x59, 0x59, 0x09);
    expect(rig.cia.read(REG_TOD_HOUR)).toBe(0x92);
    rig.cia.read(REG_TOD_TENTH);
    todTick(rig);
    expect(rig.cia.read(REG_TOD_HOUR)).toBe(0x81);
  });

  it('flips AM and PM on a write of 12 to the hours', () => {
    const { cia } = createCia();
    cia.write(REG_TOD_HOUR, 0x92);
    expect(cia.read(REG_TOD_HOUR)).toBe(0x12);
    cia.read(REG_TOD_TENTH);
    cia.write(REG_TOD_HOUR, 0x12);
    expect(cia.read(REG_TOD_HOUR)).toBe(0x92);
  });

  it('holds the time in a latch from a read of the hours to a read of the tenths', () => {
    const rig = createCia();
    setTime(rig.cia, 0x08, 0x59, 0x59, 0x09);
    expect(rig.cia.read(REG_TOD_HOUR)).toBe(0x08);
    todTick(rig);
    expect(readTime(rig.cia)).toEqual([0x08, 0x59, 0x59, 0x09]);
    expect(readTime(rig.cia)).toEqual([0x09, 0x00, 0x00, 0x00]);
  });

  it('masks the bits a register does not hold', () => {
    const { cia } = createCia();
    setTime(cia, 0xff, 0xff, 0xff, 0xff);
    expect(readTime(cia)).toEqual([0x9f, 0x7f, 0x7f, 0x0f]);
  });

  it('writes the alarm, not the time, while CRB selects it, and neither starts nor stops the clock', () => {
    const rig = createCia();
    const { cia } = rig;
    cia.write(REG_CRB, CRB_ALARM);
    setTime(cia, 0x08, 0x30, 0x15, 0x05);
    expect(readTime(cia)).toEqual([0x01, 0x00, 0x00, 0x00]);
    expect(cia.todStopped).toBe(1);
    expect([...cia.tod.subarray(8, 12)]).toEqual([0x05, 0x15, 0x30, 0x08]);
    cia.write(REG_CRB, 0);
    cia.write(REG_TOD_TENTH, 0);
    tenthsOver(rig, 3);
    cia.write(REG_CRB, CRB_ALARM);
    setTime(cia, 0x08, 0x30, 0x15, 0x05);
    expect(cia.todStopped).toBe(0);
    expect(cia.todDiv).toBe(3);
  });

  it('raises the alarm on the edge where the time equals it', () => {
    const rig = createCia();
    const { cia } = rig;
    cia.write(REG_CRB, CRB_ALARM);
    setTime(cia, 0x08, 0x30, 0x15, 0x05);
    cia.write(REG_CRB, 0);
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    expect(cia.delayHi & TOD_INT0).toBe(0);
    todTick(rig);
    expect(cia.delayHi & TOD_INT0).toBe(TOD_INT0);
    expect(cia.todMatching).toBe(1);
    cia.delayHi = 0;
    todTick(rig);
    expect(cia.delayHi & TOD_INT0).toBe(0);
    expect(cia.todMatching).toBe(0);
  });

  it('counts a pulse in the first cycle of the next raster line and times the next from the due cycle', () => {
    const rig = createCia();
    const { cia, clock, events } = rig;
    events.toNextLine = 40;
    cia.write(REG_TOD_TENTH, 0);
    expect(todEvent(rig)).toBe(TOD_POWER_PHASE);
    expect(cia.todDiv).toBe(0);
    expect(cia.todLate).toBe(40);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE + 40);
    events.toNextLine = 63;
    expect(todEvent(rig)).toBe(TOD_POWER_PHASE + 40);
    expect(cia.todDiv).toBe(1);
    expect(cia.todLate).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE + TOD_PULSE);
    expect(todEvent(rig)).toBe(TOD_POWER_PHASE + TOD_PULSE);
    expect(cia.todLate).toBe(63);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE + TOD_PULSE + 63);
  });

  it("reads CRA's bit 7 at each pulse: a switch to 50 Hz at a count of five misses the match, as hzsync6 has it", () => {
    const rig = createCia();
    const { cia } = rig;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    expect(tenthsOver(rig, 5)).toEqual([4, 4, 4, 4, 4]);
    expect(cia.todDiv).toBe(TOD_DIV_MAX);
    cia.write(REG_CRA, CRA_TOD_50);
    expect(tenthsOver(rig, 5)).toEqual([4, 4, 4, 4, 4]);
    expect(cia.todDiv).toBe(4);
    expect(tenthsOver(rig, 1)).toEqual([5]);
    expect(cia.todDiv).toBe(0);
  });

  it('counts on through a switch to 60 Hz below the 50 Hz match, as hzsync4 has it', () => {
    const rig = createCia();
    const { cia } = rig;
    cia.write(REG_CRA, CRA_TOD_50);
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    expect(tenthsOver(rig, 3)).toEqual([4, 4, 4]);
    cia.write(REG_CRA, 0);
    expect(tenthsOver(rig, 3)).toEqual([4, 4, 5]);
  });

  it('keeps the divider through a write of the time while the clock runs, as hzsync1 and hzsync3 have it', () => {
    const rig = createCia();
    const { cia } = rig;
    cia.write(REG_CRA, CRA_TOD_50);
    cia.write(REG_TOD_TENTH, 0);
    expect(tenthsOver(rig, 3)).toEqual([0, 0, 0]);
    cia.write(REG_TOD_MIN, 0);
    cia.write(REG_TOD_SEC, 0);
    cia.write(REG_TOD_TENTH, 0);
    expect(cia.todDiv).toBe(3);
    expect(tenthsOver(rig, 2)).toEqual([0, 1]);
  });

  it('sets the divider to 0 on the start that follows a stop, as hzsync0, hzsync2 and hzsync5 have it', () => {
    const rig = createCia();
    const { cia } = rig;
    cia.write(REG_CRA, CRA_TOD_50);
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    expect(tenthsOver(rig, 3)).toEqual([4, 4, 4]);
    cia.write(REG_TOD_HOUR, 0x08);
    expect(cia.todDiv).toBe(3);
    expect(tenthsOver(rig, 2)).toEqual([4, 4]);
    expect(cia.todDiv).toBe(3);
    cia.write(REG_TOD_TENTH, 0x04);
    expect(cia.todDiv).toBe(0);
    expect(tenthsOver(rig, 5)).toEqual([4, 4, 4, 4, 5]);
  });

  it('keeps a waiting pulse through a write of the tenths and counts it', () => {
    const rig = createCia();
    const { cia, clock, events } = rig;
    events.toNextLine = 40;
    cia.write(REG_TOD_TENTH, 0x07);
    const due = todEvent(rig);
    clock.cycle = due + 10;
    cia.write(REG_TOD_TENTH, 0x07);
    expect(cia.todLate).toBe(40);
    expect(clock.due[SLOT_TOD1]).toBe(due + 40);
    expect(todEvent(rig)).toBe(due + 40);
    expect(cia.todDiv).toBe(1);
  });

  it('keeps a waiting pulse through a write of the hours and counts none of it', () => {
    const rig = createCia();
    const { cia, clock } = rig;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    const due = todEvent(rig);
    expect(cia.todLate).toBe(1);
    cia.write(REG_TOD_HOUR, 0x08);
    expect(cia.todLate).toBe(1);
    expect(clock.due[SLOT_TOD1]).toBe(due + 1);
    todEvent(rig);
    expect(cia.todDiv).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(due + TOD_PULSE);
  });

  it('stops the clock on a reset and lets the mains pulse on', () => {
    const rig = createCia();
    const { cia, clock } = rig;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    tenthsOver(rig, 2);
    const due = todEvent(rig);
    expect(cia.todLate).toBe(1);
    cia.reset();
    expect(cia.todStopped).toBe(1);
    expect(cia.todDiv).toBe(0);
    expect(cia.todLate).toBe(1);
    expect(clock.due[SLOT_TOD1]).toBe(due + 1);
    expect(readTime(cia)).toEqual([0x01, 0x00, 0x00, 0x00]);
  });

  it('times the first pulse from each power-on', () => {
    const rig = createCia();
    const { cia, clock } = rig;
    todEvent(rig);
    clock.cycle = 500;
    cia.powerOn();
    expect(cia.todLate).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(500 + TOD_POWER_PHASE);
  });

  it('keeps a waiting pulse and the divider across flush() and adopt()', () => {
    const rig = createCia();
    const { cia, events } = rig;
    events.toNextLine = 40;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    tenthsOver(rig, 2);
    todEvent(rig);
    cia.flush();
    expect(new Uint8Array(cia.block)[CIA_TOD_LATE]).toBe(40);
    expect(new Uint8Array(cia.block)[CIA_TOD_DIV]).toBe(2);
    cia.todLate = 0;
    cia.todDiv = 0;
    cia.adopt();
    expect(cia.todLate).toBe(40);
    expect(cia.todDiv).toBe(2);
  });

  it('loads a block whose divider is exactly its last count', () => {
    const { cia } = createCia();
    new Uint8Array(cia.block)[CIA_TOD_DIV] = TOD_DIV_MAX;
    cia.adopt();
    expect(cia.todDiv).toBe(TOD_DIV_MAX);
  });

  it('refuses a block whose divider is past its last count and keeps its fields', () => {
    const { cia } = createCia();
    cia.latchA = 0x1234;
    new Uint8Array(cia.block)[CIA_TOD_DIV] = TOD_DIV_MAX + 1;
    expect(() => cia.adopt()).toThrow("'CIA1' block holds time-of-day divider 6");
    expect(cia.latchA).toBe(0x1234);
  });
});
