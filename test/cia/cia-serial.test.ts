// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The serial register as VICE's ciacore.c shifts it out (docs/references/cia-6526.md, "Serial port (SDR)").

import { describe, expect, it } from 'vitest';
import {
  CR_START,
  CRA_SP_OUT,
  ICR_IR,
  ICR_SP,
  ICR_TA,
  REG_CRA,
  REG_ICR,
  REG_SDR,
  REG_TA_HI,
  REG_TA_LO,
  SR_BITS,
  SR_LAST_BIT,
} from '../../packages/core/src/cia/cia.ts';
import { IRQ_CIA1 } from '../../packages/core/src/clock/lines.ts';
import { type CiaRig, createCia, record, step } from './helpers.ts';

const LATCH = 2; // timer A underflows every third cycle
const OUT = CRA_SP_OUT | CR_START; // timer A runs and the serial port outputs
const IN = CR_START; // timer A runs and the serial port inputs
const MASK_SP = ICR_IR | ICR_SP; // an ICR write that lets the serial port's flag through to the line
const BYTE = 0xa5;
const NEXT_BYTE = 0x5a;
const CUT = 23; // a cycle in the middle of the byte, with 10 half-bits left
const BACK = 29; // six cycles after CUT
const FLAG_DELAY = 3; // the cycles from a write of the CRA that turns the serial port to the serial port's flag
const BEFORE_FALL = CUT + 1; // the cycle before CNT falls, with CNT high in the two cycles before it
const LAST_FALL = 48; // the cycle before CNT falls for the last bit, with SR_LAST_BIT half-bits left
const BACK_AFTER_LAST = LAST_FALL + 6; // six cycles after LAST_FALL

/** Cycle 0 writes timer A's latch and the ICR's mask, cycle 1 the CRA and cycle 2 the byte to the SDR. */
function startSerial(rig: CiaRig, latch: number, cra: number): void {
  record(rig, 3, (cia) => {
    const cycle = rig.clock.cycle;
    if (cycle === 0) {
      cia.write(REG_TA_LO, latch);
      cia.write(REG_TA_HI, 0);
      cia.write(REG_ICR, MASK_SP);
    } else if (cycle === 1) {
      cia.write(REG_CRA, cra);
    } else {
      cia.write(REG_SDR, BYTE);
    }
  });
}

/**
 * Runs `n` cycles and writes the CRA where `cras` says; a cycle that finds the serial port's flag notes its cycle and
 * reads the ICR.
 */
function serialCycles(rig: CiaRig, n: number, cras: ReadonlyMap<number, number> = new Map()): number[] {
  const cycles: number[] = [];
  record(rig, n, (cia) => {
    const cra = cras.get(rig.clock.cycle);
    if (cra !== undefined) cia.write(REG_CRA, cra);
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
    startSerial(rig, LATCH, OUT);
    const states = record(rig, 49, (cia) => [cia.srBits, cia.cntOut]);
    expect(states.slice(0, 8)).toEqual([
      [0, 1],
      [SR_BITS, 1],
      [SR_BITS, 1],
      [SR_BITS, 1],
      [15, 0],
      [15, 0],
      [15, 0],
      [14, 1],
    ]);
    expect(states.slice(-5)).toEqual([
      [2, 1],
      [2, 1],
      [1, 0],
      [1, 0],
      [1, 0],
    ]);
    expect(rig.cia.icr & ICR_SP).toBe(ICR_SP);
    expect(rig.clock.cycle).toBe(52);
    step(rig);
    expect(rig.cia.icr).toBe(ICR_IR | ICR_SP | ICR_TA);
    expect(rig.clock.lines.irqLine).toBe(IRQ_CIA1);
    expect(rig.cia.sdrValid).toBe(0);
  });

  it('shifts a second byte written while the first shifts', () => {
    const rig = createCia();
    startSerial(rig, LATCH, OUT);
    step(rig, (cia) => cia.write(REG_SDR, NEXT_BYTE));
    expect(serialCycles(rig, 120)).toEqual([51, 99]);
    expect(rig.cia.sdrValid).toBe(0);
    expect(rig.cia.srBits).toBe(0);
  });

  it('raises no interrupt line when the serial port is masked', () => {
    const rig = createCia();
    startSerial(rig, LATCH, OUT);
    step(rig, (cia) => cia.write(REG_ICR, ICR_SP));
    record(rig, 50, () => 0);
    expect(rig.cia.icr & ICR_SP).toBe(ICR_SP);
    expect(rig.clock.lines.irqLine).toBe(0);
  });

  it('shifts nothing while the CRA leaves the serial port in input mode', () => {
    const rig = createCia();
    startSerial(rig, LATCH, IN);
    expect(serialCycles(rig, 100)).toEqual([]);
    expect(rig.cia.srBits).toBe(0);
    expect(rig.cia.sdrValid).toBe(0);
    expect(rig.cia.read(REG_SDR)).toBe(BYTE);
  });

  it('raises the serial port’s flag three cycles after a switch to input cuts a byte short', () => {
    const rig = createCia();
    startSerial(rig, LATCH, OUT);
    record(rig, 20, () => 0);
    step(rig, (cia) => cia.write(REG_CRA, IN));
    expect(serialCycles(rig, 10), 'a switch to input that cuts a byte short raises the flag').toEqual([26]);
  });

  it('raises it again three cycles after the switch back, when CNT turned in the two cycles before the cut', () => {
    const rig = createCia();
    startSerial(rig, LATCH, OUT);
    const cras = new Map([
      [CUT, IN],
      [BACK, OUT],
    ]);
    expect(serialCycles(rig, 40, cras)).toEqual([CUT + FLAG_DELAY, BACK + FLAG_DELAY]);
    expect(rig.cia.sdrForceFinish).toBe(0);
  });

  it('raises it once when CNT stayed high for the two cycles before the cut', () => {
    const rig = createCia();
    startSerial(rig, LATCH, OUT);
    const cras = new Map([
      [CUT + 2, IN],
      [BACK + 2, OUT],
    ]);
    expect(serialCycles(rig, 40, cras)).toEqual([CUT + 2 + FLAG_DELAY]);
  });

  it('raises it again after the switch back, when the switch to input comes in the cycle before CNT falls', () => {
    const rig = createCia();
    startSerial(rig, LATCH, OUT);
    const cras = new Map([
      [BEFORE_FALL, IN],
      [BACK + 1, OUT],
    ]);
    expect(serialCycles(rig, 40, cras), 'CNT would turn in the next cycle, so the byte must finish').toEqual([
      BEFORE_FALL + FLAG_DELAY,
      BACK + 1 + FLAG_DELAY,
    ]);
    expect(rig.cia.sdrForceFinish).toBe(0);
  });

  it('raises it once when the switch to input comes in the cycle before CNT falls for the last bit', () => {
    const rig = createCia();
    startSerial(rig, LATCH, OUT);
    record(rig, LAST_FALL - rig.clock.cycle, () => 0);
    expect(rig.cia.srBits).toBe(SR_LAST_BIT);
    const cras = new Map([
      [LAST_FALL, IN],
      [BACK_AFTER_LAST, OUT],
    ]);
    expect(serialCycles(rig, 20, cras), 'the last bit needs no finish after the switch back').toEqual([
      LAST_FALL + FLAG_DELAY,
    ]);
  });

  it('shifts no further when timer A underflows in every cycle, too close to turn CNT', () => {
    const rig = createCia();
    startSerial(rig, 0, OUT);
    expect(serialCycles(rig, 200)).toEqual([]);
    expect(rig.cia.srBits).toBe(15);
    expect(rig.cia.cntOut).toBe(0);
  });
});
