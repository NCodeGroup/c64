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
  TOD_INT0,
  TOD_TENTH_50,
  TOD_TENTH_60,
} from '../../packages/core/src/cia/cia.ts';
import { CIA_TOD_LATE, SLOT_TOD1 } from '../../packages/core/src/state/layout.ts';
import { createCia, todEvent, todTick } from './helpers.ts';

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

describe('the time of day', () => {
  it('lasts 98524 cycles a tenth on a 50 Hz mains and 118229 on a 60 Hz mains', () => {
    expect([TOD_TENTH_50, TOD_TENTH_60]).toEqual([98524, 118229]);
  });

  it('schedules its tick on a write of the tenths and cancels it on a write of the hours', () => {
    const { cia, clock } = createCia();
    clock.cycle = 100;
    cia.write(REG_TOD_TENTH, 0);
    expect(clock.due[SLOT_TOD1]).toBe(100 + TOD_TENTH_60);
    cia.write(REG_TOD_HOUR, 0x08);
    expect(clock.due[SLOT_TOD1]).toBe(Number.POSITIVE_INFINITY);
    expect(cia.todStopped).toBe(1);
    cia.write(REG_CRA, CRA_TOD_50);
    clock.cycle = 200;
    cia.write(REG_TOD_TENTH, 0x04);
    expect(clock.due[SLOT_TOD1]).toBe(200 + TOD_TENTH_50);
    expect(cia.todStopped).toBe(0);
  });

  it('counts a tenth and schedules the next tick', () => {
    const rig = createCia();
    setTime(rig.cia, 0x08, 0x30, 0x15, 0x04);
    const cycle = todTick(rig);
    expect(readTime(rig.cia)).toEqual([0x08, 0x30, 0x15, 0x05]);
    expect(rig.clock.due[SLOT_TOD1]).toBe(cycle + TOD_TENTH_60);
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

  it('writes the alarm, not the time, while CRB selects it', () => {
    const { cia, clock } = createCia();
    cia.write(REG_CRB, CRB_ALARM);
    setTime(cia, 0x08, 0x30, 0x15, 0x05);
    expect(readTime(cia)).toEqual([0x01, 0x00, 0x00, 0x00]);
    expect(clock.due[SLOT_TOD1]).toBe(Number.POSITIVE_INFINITY);
    expect([...cia.tod.subarray(8, 12)]).toEqual([0x05, 0x15, 0x30, 0x08]);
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

  it('counts a tenth in the first cycle of the next raster line and times the next from the due cycle', () => {
    const rig = createCia();
    const { cia, clock, events } = rig;
    events.toNextLine = 40;
    clock.cycle = 100;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    expect(todEvent(rig)).toBe(100 + TOD_TENTH_60);
    expect(readTime(cia)).toEqual([0x08, 0x30, 0x15, 0x04]);
    expect(cia.todLate).toBe(40);
    expect(clock.due[SLOT_TOD1]).toBe(100 + TOD_TENTH_60 + 40);
    events.toNextLine = 63;
    expect(todEvent(rig)).toBe(100 + TOD_TENTH_60 + 40);
    expect(readTime(cia)).toEqual([0x08, 0x30, 0x15, 0x05]);
    expect(cia.todLate).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(100 + 2 * TOD_TENTH_60);
    expect(todEvent(rig)).toBe(100 + 2 * TOD_TENTH_60);
    expect(cia.todLate).toBe(63);
    expect(clock.due[SLOT_TOD1]).toBe(100 + 2 * TOD_TENTH_60 + 63);
  });

  it("takes the next tenth's length from CRA as it is when the tick counts", () => {
    const rig = createCia();
    const { cia, clock } = rig;
    clock.cycle = 100;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    cia.write(REG_CRA, CRA_TOD_50);
    expect(todEvent(rig)).toBe(100 + TOD_TENTH_60);
    cia.write(REG_CRA, 0);
    todEvent(rig);
    expect(clock.due[SLOT_TOD1]).toBe(100 + 2 * TOD_TENTH_60);
    todEvent(rig);
    cia.write(REG_CRA, CRA_TOD_50);
    todEvent(rig);
    expect(clock.due[SLOT_TOD1]).toBe(100 + 2 * TOD_TENTH_60 + TOD_TENTH_50);
  });

  it('starts a new tenth on a write of the tenths while a tick waits', () => {
    const rig = createCia();
    const { cia, clock, events } = rig;
    events.toNextLine = 40;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    const due = todEvent(rig);
    clock.cycle = due + 10;
    cia.write(REG_TOD_TENTH, 0x07);
    expect(cia.todLate).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(due + 10 + TOD_TENTH_60);
    expect(todEvent(rig)).toBe(due + 10 + TOD_TENTH_60);
    expect(readTime(cia)).toEqual([0x08, 0x30, 0x15, 0x07]);
    expect(cia.todLate).toBe(40);
  });

  it('drops a waiting tick on a write of the hours', () => {
    const rig = createCia();
    const { cia, clock } = rig;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    todEvent(rig);
    expect(cia.todLate).toBe(1);
    cia.write(REG_TOD_HOUR, 0x08);
    expect(cia.todLate).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(Number.POSITIVE_INFINITY);
  });

  it('drops a waiting tick on a reset', () => {
    const rig = createCia();
    const { cia, clock } = rig;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    todEvent(rig);
    expect(cia.todLate).toBe(1);
    cia.reset();
    expect(cia.todLate).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(Number.POSITIVE_INFINITY);
  });

  it('keeps a waiting tick across flush() and adopt()', () => {
    const rig = createCia();
    const { cia, events } = rig;
    events.toNextLine = 40;
    setTime(cia, 0x08, 0x30, 0x15, 0x04);
    todEvent(rig);
    cia.flush();
    expect(new Uint8Array(cia.block)[CIA_TOD_LATE]).toBe(40);
    cia.todLate = 0;
    cia.adopt();
    expect(cia.todLate).toBe(40);
  });
});
