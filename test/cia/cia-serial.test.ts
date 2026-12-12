// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  CR_START,
  CRA_SP_OUT,
  ICR_SP,
  REG_CRA,
  REG_ICR,
  REG_SDR,
  REG_TA_HI,
  REG_TA_LO,
} from '../../packages/core/src/cia/cia.ts';
import { IRQ_CIA1 } from '../../packages/core/src/clock/lines.ts';
import { type CiaRig, createCia, record, step } from './helpers.ts';

/** Cycle 0 writes timer A's latch and the ICR's mask, cycle 1 the CRA and cycle 2 each byte to the SDR. */
function startSerial(rig: CiaRig, cra: number, bytes: number[]): void {
  record(rig, 3, (cia) => {
    const cycle = rig.clock.cycle;
    if (cycle === 0) {
      cia.write(REG_TA_LO, 2);
      cia.write(REG_TA_HI, 0);
      cia.write(REG_ICR, 0x88);
    } else if (cycle === 1) {
      cia.write(REG_CRA, cra);
    } else {
      for (const byte of bytes) cia.write(REG_SDR, byte);
    }
  });
}

/** Runs `n` cycles; each that finds the serial port's bit in the ICR notes its cycle and reads the ICR. */
function serialCycles(rig: CiaRig, n: number): number[] {
  const cycles: number[] = [];
  record(rig, n, (cia) => {
    if ((cia.icr & ICR_SP) !== 0) {
      cycles.push(rig.clock.cycle);
      cia.read(REG_ICR);
    }
  });
  return cycles;
}

describe('the CIA serial register', () => {
  it('shifts a byte out at half of timer A’s underflow rate and interrupts after the eighth bit', () => {
    const rig = createCia();
    startSerial(rig, 0x41, [0xa5]);
    const counters = record(rig, 49, (cia) => cia.serCounter);
    expect(counters.slice(0, 8)).toEqual([0, 0, 8, 8, 8, 8, 8, 7]);
    expect(counters.slice(-5)).toEqual([1, 1, 1, 1, 1]);
    expect(rig.cia.icr & ICR_SP).toBe(ICR_SP);
    expect(rig.clock.cycle).toBe(52);
    step(rig);
    expect(rig.cia.icr).toBe(0x89);
    expect(rig.clock.lines.irqLine).toBe(IRQ_CIA1);
    expect(rig.cia.serLoaded).toBe(0);
  });

  it('shifts a second byte that waits in the register after the first', () => {
    const rig = createCia();
    startSerial(rig, 0x41, [0xa5, 0x5a]);
    expect(serialCycles(rig, 120)).toEqual([51, 99]);
    expect(rig.cia.serLoaded).toBe(0);
    expect(rig.cia.serPending).toBe(0);
  });

  it('raises no interrupt line when the serial port is masked', () => {
    const rig = createCia();
    startSerial(rig, 0x41, [0xa5]);
    step(rig, (cia) => cia.write(REG_ICR, 0x08));
    record(rig, 50, () => 0);
    expect(rig.cia.icr & ICR_SP).toBe(ICR_SP);
    expect(rig.clock.lines.irqLine).toBe(0);
  });

  it('shifts nothing while the CRA leaves the serial port in input mode', () => {
    const rig = createCia();
    startSerial(rig, 0x01, [0xa5]);
    expect(serialCycles(rig, 100)).toEqual([]);
    expect(rig.cia.serCounter).toBe(0);
    expect(rig.cia.serLoaded).toBe(1);
  });

  it('raises the serial port’s flag three cycles after a switch to input cuts a byte short', () => {
    const rig = createCia();
    startSerial(rig, CRA_SP_OUT | CR_START, [0xa5]);
    record(rig, 20, () => 0);
    step(rig, (cia) => cia.write(REG_CRA, CR_START));
    expect(serialCycles(rig, 10), 'a switch to input that cuts a byte short raises the flag').toEqual([26]);
  });
});
