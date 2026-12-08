// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  PB67,
  REG_CRA,
  REG_CRB,
  REG_DDRB,
  REG_ICR,
  REG_PRB,
  REG_TA_HI,
  REG_TA_LO,
  REG_TB_HI,
  REG_TB_LO,
  REG_TOD_HOUR,
  REG_TOD_MIN,
  REG_TOD_SEC,
  REG_TOD_TENTH,
  TOD_TENTH_60,
} from '../../packages/core/src/cia/cia.ts';
import { IRQ_CIA1 } from '../../packages/core/src/clock/lines.ts';
import { type CiaRig, createCia, record, step } from './helpers.ts';

/** Cycle 0 writes timer A's latch, cycle 1 the ICR's mask and cycle 2 starts the timer. */
function startTimerA(rig: CiaRig, latch: number, mask: number): void {
  record(rig, 3, (cia) => {
    const cycle = rig.clock.cycle;
    if (cycle === 0) {
      cia.write(REG_TA_LO, latch);
      cia.write(REG_TA_HI, 0);
    } else if (cycle === 1) {
      cia.write(REG_ICR, mask);
    } else {
      cia.write(REG_CRA, 0x01);
    }
  });
}

function icrAndLine(rig: CiaRig): number[] {
  return [rig.cia.icr, rig.clock.lines.irqLine];
}

/** Writes timer `lo` and `hi` in the cycle the rig is at, and runs that one cycle. */
function loadTimer(rig: CiaRig, lo: number, hi: number, value: number): void {
  step(rig, (cia) => {
    cia.write(lo, value);
    cia.write(hi, 0);
  });
}

describe('the CIA timers', () => {
  it('starts two clocks after bit 0 of the CRA is set', () => {
    const rig = createCia();
    loadTimer(rig, REG_TA_LO, REG_TA_HI, 5);
    step(rig);
    step(rig);
    const values = record(rig, 10, (cia) => {
      if (rig.clock.cycle === 3) cia.write(REG_CRA, 0x01);
      return cia.read(REG_TA_LO);
    });
    expect(values).toEqual([5, 5, 5, 4, 3, 2, 1, 5, 5, 4]);
  });

  it('raises the interrupt one cycle after the underflow sets the ICR', () => {
    const rig = createCia();
    startTimerA(rig, 3, 0x81);
    expect(record(rig, 6, () => icrAndLine(rig))).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0x01, 0],
      [0x81, IRQ_CIA1],
    ]);
  });

  it('drops the interrupt when the ICR is read in the cycle of the underflow', () => {
    const rig = createCia();
    startTimerA(rig, 3, 0x81);
    const reads = record(rig, 8, (cia) => (rig.clock.cycle === 7 ? cia.read(REG_ICR) : -1));
    expect(reads[4]).toBe(0x01);
    expect(rig.clock.lines.irqLine).toBe(0);
    expect(rig.cia.int).toBe(1);
  });

  it('releases the interrupt line one cycle after a read of the ICR in the cycle the line is pulled', () => {
    const rig = createCia();
    startTimerA(rig, 3, 0x81);
    const values = record(rig, 7, (cia) => [rig.clock.cycle === 8 ? cia.read(REG_ICR) : -1, rig.clock.lines.irqLine]);
    expect(values.slice(-2)).toEqual([
      [0x81, IRQ_CIA1],
      [-1, 0],
    ]);
  });

  it('runs timer B on timer A underflows as Lorenz CIA1TAB does', () => {
    const rig = createCia();
    step(rig, (cia) => {
      cia.write(REG_TA_LO, 2);
      cia.write(REG_TA_HI, 0);
      cia.write(REG_TB_LO, 2);
      cia.write(REG_TB_HI, 0);
      cia.write(REG_ICR, 0x82);
    });
    step(rig);
    step(rig);
    step(rig, (cia) => {
      cia.write(REG_CRB, 0x47);
      cia.write(REG_CRA, 0x03);
    });
    step(rig);
    step(rig);
    const values = record(rig, 12, (cia) => [
      cia.read(REG_TA_LO),
      cia.read(REG_TB_LO),
      cia.read(REG_PRB) & PB67,
      cia.icr,
    ]);
    expect(values.map((v) => v[0])).toEqual([1, 2, 2, 1, 2, 2, 1, 2, 2, 1, 2, 2]);
    expect(values.slice(0, 10).map((v) => v[1])).toEqual([2, 2, 2, 1, 1, 1, 0, 0, 2, 2]);
    expect(values.map((v) => v[2])).toEqual([0x80, 0xc0, 0x80, 0x80, 0xc0, 0x80, 0x80, 0xc0, 0, 0, 0x40, 0]);
    expect(values.map((v) => v[3])).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 3, 0x83, 0x83, 0x83]);
  });

  it('counts timer A underflows in timer B only while CNT is high in the CNT cascade mode', () => {
    const rig = createCia();
    rig.cia.cnt = 0;
    step(rig, (cia) => {
      cia.write(REG_TA_LO, 2);
      cia.write(REG_TA_HI, 0);
      cia.write(REG_TB_LO, 2);
      cia.write(REG_TB_HI, 0);
    });
    step(rig, (cia) => {
      cia.write(REG_CRB, 0x61);
      cia.write(REG_CRA, 0x01);
    });
    expect(record(rig, 12, (cia) => cia.read(REG_TB_LO))).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
    rig.cia.cnt = 1;
    expect(record(rig, 6, (cia) => cia.read(REG_TB_LO))).toEqual([2, 2, 1, 1, 1, 0]);
  });

  it('stops a one-shot timer after its underflow', () => {
    const rig = createCia();
    loadTimer(rig, REG_TA_LO, REG_TA_HI, 3);
    step(rig, (cia) => cia.write(REG_CRA, 0x09));
    expect(record(rig, 8, (cia) => [cia.read(REG_CRA), cia.read(REG_TA_LO)])).toEqual([
      [9, 3],
      [9, 3],
      [9, 2],
      [9, 1],
      [8, 3],
      [8, 3],
      [8, 3],
      [8, 3],
    ]);
    const rigB = createCia();
    loadTimer(rigB, REG_TB_LO, REG_TB_HI, 3);
    step(rigB, (cia) => cia.write(REG_CRB, 0x09));
    expect(record(rigB, 6, (cia) => cia.read(REG_CRB))).toEqual([9, 9, 9, 9, 8, 8]);
  });

  it('removes the next clock from the pipeline on a force load', () => {
    const rig = createCia();
    loadTimer(rig, REG_TA_LO, REG_TA_HI, 0x10);
    step(rig, (cia) => cia.write(REG_CRA, 0x01));
    for (let i = 0; i < 5; i++) step(rig);
    step(rig, (cia) => {
      expect(cia.read(REG_TA_LO)).toBe(0x0c);
      cia.write(REG_TA_LO, 0x40);
      cia.write(REG_CRA, 0x11);
    });
    expect(record(rig, 4, (cia) => cia.read(REG_TA_LO))).toEqual([0x0b, 0x40, 0x40, 0x3f]);
  });

  it('sets the interrupt in the cycle of the underflow on an 8521', () => {
    const rig = createCia();
    rig.cia.model = '8521';
    startTimerA(rig, 3, 0x81);
    expect(record(rig, 5, () => icrAndLine(rig)).slice(-2)).toEqual([
      [0, 0],
      [0x81, IRQ_CIA1],
    ]);

    const afterRead = createCia();
    afterRead.cia.model = '8521';
    startTimerA(afterRead, 3, 0x81);
    const read6 = record(afterRead, 6, (cia) => {
      if (afterRead.clock.cycle === 6) cia.read(REG_ICR);
      return icrAndLine(afterRead);
    });
    expect(read6.slice(-2)).toEqual([
      [0x01, 0],
      [0x81, IRQ_CIA1],
    ]);

    const readLate = createCia();
    readLate.cia.model = '8521';
    startTimerA(readLate, 3, 0x81);
    const read7 = record(readLate, 7, (cia) => [
      readLate.clock.cycle === 7 ? cia.read(REG_ICR) : -1,
      cia.icr,
      readLate.clock.lines.irqLine,
    ]);
    expect(read7.slice(-3)).toEqual([
      [0x81, 0x81, IRQ_CIA1],
      [-1, 0x81, 0],
      [-1, 0, 0],
    ]);
  });

  it('hides the timer B bit of a read ICR with the timer B bug and shows it without', () => {
    for (const timerBBug of [true, false]) {
      const rig = createCia();
      rig.cia.timerBBug = timerBBug;
      step(rig, (cia) => {
        cia.write(REG_TB_LO, 3);
        cia.write(REG_TB_HI, 0);
      });
      step(rig, (cia) => cia.write(REG_ICR, 0x82));
      step(rig, (cia) => cia.write(REG_CRB, 0x01));
      const values = record(rig, 6, (cia) => {
        if (rig.clock.cycle === 6) cia.read(REG_ICR);
        return icrAndLine(rig);
      });
      expect(values[5]).toEqual([timerBBug ? 0x80 : 0x82, IRQ_CIA1]);
    }
  });

  it('toggles PB6 on every underflow of timer A and pulses PB7 for one cycle', () => {
    const rig = createCia();
    loadTimer(rig, REG_TA_LO, REG_TA_HI, 2);
    step(rig, (cia) => cia.write(REG_CRA, 0x07));
    expect(record(rig, 10, (cia) => cia.read(REG_PRB))).toEqual([
      0xff, 0xff, 0xff, 0xbf, 0xbf, 0xbf, 0xff, 0xff, 0xff, 0xbf,
    ]);

    const pulse = createCia();
    step(pulse, (cia) => {
      cia.write(REG_TB_LO, 2);
      cia.write(REG_TB_HI, 0);
      cia.write(REG_DDRB, 0xff);
    });
    step(pulse, (cia) => cia.write(REG_CRB, 0x03));
    expect(record(pulse, 9, (cia) => cia.read(REG_PRB))).toEqual([0, 0, 0, 0x80, 0, 0, 0x80, 0, 0]);
  });

  it('raises the alarm interrupt one cycle after the alarm matches', () => {
    const rig = createCia();
    const { cia, clock } = rig;
    cia.write(REG_ICR, 0x84);
    cia.write(REG_CRB, 0x80);
    cia.write(REG_TOD_HOUR, 1);
    cia.write(REG_TOD_MIN, 0);
    cia.write(REG_TOD_SEC, 0);
    cia.write(REG_TOD_TENTH, 1);
    cia.write(REG_CRB, 0);
    cia.write(REG_TOD_TENTH, 0);
    clock.cycle = TOD_TENTH_60;
    expect(record(rig, 2, () => icrAndLine(rig))).toEqual([
      [0x04, 0],
      [0x84, IRQ_CIA1],
    ]);

    const masked = createCia();
    masked.cia.write(REG_CRB, 0x80);
    masked.cia.write(REG_TOD_HOUR, 1);
    masked.cia.write(REG_TOD_TENTH, 1);
    masked.cia.write(REG_CRB, 0);
    masked.cia.write(REG_TOD_TENTH, 0);
    masked.clock.cycle = TOD_TENTH_60;
    expect(record(masked, 2, () => icrAndLine(masked))).toEqual([
      [0x04, 0],
      [0x04, 0],
    ]);
  });
});
