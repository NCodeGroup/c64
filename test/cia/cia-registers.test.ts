// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  ACK_ICR0,
  CLEAR_ICR0,
  CLEAR_ICR2,
  CLEAR_INT0,
  Cia,
  COUNT_A0,
  COUNT_A1,
  COUNT_B0,
  COUNT_B1,
  CR_START,
  CRA_SP_OUT,
  LOAD_A0,
  LOAD_A2,
  LOAD_B0,
  LOAD_B2,
  ONE_SHOT_A0,
  PB6,
  PB7,
  PB7_LOW1,
  READ_ICR0,
  READ_ICR1,
  REG_CRA,
  REG_CRB,
  REG_DDRA,
  REG_DDRB,
  REG_ICR,
  REG_PRA,
  REG_PRB,
  REG_SDR,
  REG_TA_HI,
  REG_TA_LO,
  REG_TB_HI,
  REG_TB_LO,
  REG_TOD_HOUR,
  REG_TOD_MIN,
  REG_TOD_SEC,
  REG_TOD_TENTH,
  SDR_ALL_CNT,
  SDR_ALL_TOGGLE,
  SDR_CNT0,
  SDR_CNT2,
  SDR_MASK,
  SDR_SET_SDR_IRQ2,
  SDR_SET1,
  SDR_TOGGLE_CNT1,
  SET_ICR0,
  SET_ICR1,
  SET_INT0,
  SET_INT1,
  SR_RELOAD,
  TOD_POWER_PHASE,
} from '../../packages/core/src/cia/cia.ts';
import { IRQ_CIA1, IRQ_VIC } from '../../packages/core/src/clock/lines.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  BLOCK_VERSION,
  CIA1_FOURCC,
  CIA2_FOURCC,
  CIA_COUNTER_A,
  CIA_IMR,
  CIA_SDR_DELAY,
  CIA_SIZE,
  CIA_SR_BITS,
  CIA_VERSION,
  SLOT_TOD1,
} from '../../packages/core/src/state/layout.ts';
import { createCia } from './helpers.ts';

describe('the CIA registers', () => {
  it('powers on with the oracle image', () => {
    const { cia, clock } = createCia();
    expect(cia.read(REG_TA_LO)).toBe(0xff);
    expect(cia.read(REG_TA_HI)).toBe(0xff);
    expect(cia.read(REG_TB_LO)).toBe(0xff);
    expect(cia.read(REG_TB_HI)).toBe(0xff);
    expect(cia.latchA).toBe(0xffff);
    expect(cia.latchB).toBe(0xffff);
    expect(cia.read(REG_PRA)).toBe(0xff);
    expect(cia.read(REG_PRB)).toBe(0xff);
    expect(cia.read(REG_DDRA)).toBe(0);
    expect(cia.read(REG_DDRB)).toBe(0);
    expect(cia.read(REG_CRA)).toBe(0);
    expect(cia.read(REG_CRB)).toBe(0);
    expect(cia.read(REG_SDR)).toBe(0);
    expect(cia.read(REG_ICR)).toBe(0);
    expect(cia.tod[0]).toBe(0);
    expect(cia.tod[1]).toBe(0);
    expect(cia.tod[2]).toBe(0);
    expect(cia.tod[3]).toBe(0x01);
    expect(cia.read(REG_TOD_HOUR)).toBe(0x01);
    expect(cia.read(REG_TOD_MIN)).toBe(0);
    expect(cia.read(REG_TOD_SEC)).toBe(0);
    expect(cia.read(REG_TOD_TENTH)).toBe(0);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE);
    expect(cia.cnt).toBe(1);
    expect(cia.int).toBe(1);
    expect(cia.todStopped).toBe(1);
    expect(new Uint16Array(cia.block)[CIA_COUNTER_A / 2]).toBe(0xffff);
  });

  it('reads the ports through their direction registers', () => {
    const { cia } = createCia();
    cia.write(REG_DDRA, 0x0f);
    cia.write(REG_PRA, 0x05);
    expect(cia.read(REG_PRA)).toBe(0xf5);
    cia.write(REG_DDRB, 0xf0);
    cia.write(REG_PRB, 0x30);
    expect(cia.read(REG_PRB)).toBe(0x3f);
  });

  it('writes the latches of a stopped timer and loads the counter through the pipeline', () => {
    const { cia } = createCia();
    cia.write(REG_TA_LO, 0x34);
    cia.write(REG_TA_HI, 0x12);
    expect(cia.latchA).toBe(0x1234);
    expect(cia.counterA).toBe(0xffff);
    expect(cia.delayLo & LOAD_A0).toBe(LOAD_A0);
    cia.write(REG_CRA, CR_START);
    cia.write(REG_CRB, CR_START);
    cia.delayLo = 0;
    cia.write(REG_TA_HI, 0x12);
    cia.write(REG_TB_LO, 0x78);
    cia.write(REG_TB_HI, 0x56);
    expect(cia.latchB).toBe(0x5678);
    expect(cia.counterB).toBe(0xffff);
    expect(cia.delayLo & (LOAD_A0 | LOAD_B0)).toBe(0);
  });

  it('writes the counters when the load is in its third stage', () => {
    const { cia } = createCia();
    cia.delayLo = LOAD_A2 | LOAD_B2;
    cia.write(REG_TA_LO, 0x77);
    cia.write(REG_TA_HI, 0x66);
    cia.write(REG_TB_LO, 0x55);
    cia.write(REG_TB_HI, 0x44);
    expect(cia.counterA).toBe(0x6677);
    expect(cia.counterB).toBe(0x4455);
  });

  it('starts, loads and stops timer A through CRA', () => {
    const a = createCia().cia;
    a.write(REG_CRA, 0x19);
    expect(a.read(REG_CRA)).toBe(0x09);
    expect(a.delayLo & (COUNT_A0 | COUNT_A1 | LOAD_A0)).toBe(COUNT_A0 | COUNT_A1 | LOAD_A0);
    expect(a.feedLo).toBe(COUNT_A0 | ONE_SHOT_A0);
    a.write(REG_CRA, 0);
    expect(a.delayLo & (COUNT_A0 | COUNT_A1)).toBe(0);
    expect(a.feedLo).toBe(0);
  });

  it('does not count phi2 in timer A in CNT mode', () => {
    const counted = createCia().cia;
    counted.write(REG_CRA, 0x21);
    expect(counted.delayLo & (COUNT_A0 | COUNT_A1)).toBe(0);
  });

  it('starts, loads and stops timer B through CRB', () => {
    const b = createCia().cia;
    b.write(REG_CRB, 0x19);
    expect(b.read(REG_CRB)).toBe(0x09);
    expect(b.delayLo & (COUNT_B0 | COUNT_B1 | LOAD_B0)).toBe(COUNT_B0 | COUNT_B1 | LOAD_B0);
    expect(b.feedLo & (COUNT_B0 | COUNT_A0)).toBe(COUNT_B0);
    b.write(REG_CRB, 0);
    expect(b.delayLo & (COUNT_B0 | COUNT_B1)).toBe(0);
    expect(b.feedLo).toBe(0);
  });

  it('does not count phi2 in timer B in cascade mode', () => {
    const cascaded = createCia().cia;
    cascaded.write(REG_CRB, 0x41);
    expect(cascaded.delayLo & (COUNT_B0 | COUNT_B1)).toBe(0);
  });

  it('drives PB6 and PB7 from the timers', () => {
    const { cia } = createCia();
    cia.write(REG_DDRB, 0xff);
    cia.write(REG_PRB, 0);
    cia.write(REG_CRA, 0x07);
    expect(cia.pb67Mode).toBe(PB6);
    expect(cia.pb67Toggle).toBe(PB6);
    expect(cia.read(REG_PRB)).toBe(PB6);
    cia.write(REG_CRB, 0x03);
    expect(cia.pb67Mode).toBe(PB6 | PB7);
    expect(cia.read(REG_PRB)).toBe(PB6);
    cia.write(REG_CRB, 0x07);
    expect(cia.read(REG_PRB)).toBe(PB6 | PB7);
    cia.write(REG_CRA, 0);
    cia.write(REG_CRB, 0);
    expect(cia.pb67Mode).toBe(0);
    expect(cia.read(REG_PRB)).toBe(0);
  });

  it('tests timer B pulse flag for both timers outputs, as the oracle does', () => {
    const { cia } = createCia();
    cia.delayLo = PB7_LOW1;
    cia.write(REG_CRA, 0x02);
    expect(cia.pb67Out & PB6).toBe(PB6);
    cia.write(REG_CRB, 0x02);
    expect(cia.pb67Out & PB7).toBe(PB7);
  });

  it('writes the interrupt mask and sets the interrupt of a pending source', () => {
    const { cia } = createCia();
    cia.write(REG_ICR, 0x83);
    expect(cia.imr).toBe(0x03);
    cia.write(REG_ICR, 0x01);
    expect(cia.imr).toBe(0x02);
    const six = createCia().cia;
    six.icr = 0x02;
    six.write(REG_ICR, 0x82);
    expect(six.delayLo).toBe(SET_INT0 | SET_ICR0);
    const eight = createCia().cia;
    eight.model = '8521';
    eight.icr = 0x02;
    eight.write(REG_ICR, 0x82);
    expect(eight.delayLo).toBe(SET_INT1 | SET_ICR1);
    const read = createCia().cia;
    read.model = '8521';
    read.icr = 0x02;
    read.delayLo = READ_ICR1;
    read.write(REG_ICR, 0x82);
    expect(read.delayLo).toBe(READ_ICR1);
  });

  it('cancels a late interrupt on a 6526 only', () => {
    const six = createCia().cia;
    six.delayLo = CLEAR_ICR2 | SET_INT1 | SET_ICR1;
    six.write(REG_ICR, 0);
    expect(six.delayLo).toBe(CLEAR_ICR2);
    const eight = createCia().cia;
    eight.model = '8521';
    eight.delayLo = CLEAR_ICR2 | SET_INT1 | SET_ICR1;
    eight.write(REG_ICR, 0);
    expect(eight.delayLo).toBe(CLEAR_ICR2 | SET_INT1 | SET_ICR1);
  });

  it('reads the ICR as each model does', () => {
    const six = createCia().cia;
    six.icr = 0x83;
    six.int = 0;
    six.delayLo = SET_INT0 | SET_INT1;
    expect(six.read(REG_ICR)).toBe(0x83);
    expect(six.icr).toBe(0x80);
    expect(six.delayLo).toBe(CLEAR_INT0 | CLEAR_ICR0 | READ_ICR0);
    const eight = createCia().cia;
    eight.model = '8521';
    eight.icr = 0x03;
    eight.delayLo = SET_INT1;
    expect(eight.read(REG_ICR)).toBe(0x83);
    expect(eight.icr).toBe(0x83);
    expect(eight.icrAck).toBe(0x83);
    expect(eight.delayLo).toBe(ACK_ICR0 | CLEAR_ICR0 | READ_ICR0);
  });

  it('loads the serial register and clears it when the CRA turns the port around', () => {
    const { cia } = createCia();
    cia.write(REG_SDR, 0xa5);
    expect(cia.sdr).toBe(0xa5);
    expect(cia.sdrDelay).toBe(SDR_ALL_CNT);
    expect(cia.sdrActive).toBe(0);
    cia.write(REG_CRA, CRA_SP_OUT);
    cia.write(REG_SDR, 0x5a);
    expect(cia.read(REG_SDR)).toBe(0x5a);
    expect(cia.sdrDelay).toBe(SDR_ALL_CNT | SDR_SET1);
    expect(cia.sdrActive).toBe(1);
    cia.srBits = 5;
    cia.sdrValid = 1;
    cia.cntOut = 0;
    cia.sdrDelay |= SDR_TOGGLE_CNT1;
    cia.write(REG_CRA, 0);
    expect(cia.srBits).toBe(0);
    expect(cia.sdrValid).toBe(0);
    expect(cia.sdrForceFinish).toBe(0);
    expect(cia.cntOut).toBe(1);
    expect(cia.sdrDelay & (SDR_ALL_TOGGLE | SDR_SET1 | SDR_SET_SDR_IRQ2)).toBe(SDR_SET1 | SDR_SET_SDR_IRQ2);
  });

  it('decodes the low four bits of the address', () => {
    const { cia } = createCia();
    cia.write(0x13, 0xf3);
    expect(cia.read(0x03)).toBe(0xf3);
    expect(cia.read(0xf3)).toBe(0xf3);
  });

  it('flushes its fields into the block and adopts them back', () => {
    const { cia } = createCia();
    cia.write(REG_TA_LO, 0x34);
    cia.write(REG_DDRA, 0x0f);
    cia.write(REG_CRA, 0x07);
    cia.flush();
    cia.latchA = 0;
    cia.ddra = 0;
    cia.pb67Mode = 0;
    cia.imr = 0;
    cia.delayLo = 0;
    new Uint8Array(cia.block)[CIA_IMR] = 0xff;
    cia.adopt();
    expect(cia.latchA).toBe(0xff34);
    expect(cia.ddra).toBe(0x0f);
    expect(cia.pb67Mode).toBe(PB6);
    expect(cia.imr).toBe(0x1f);
    expect(cia.delayLo).toBe(COUNT_A0 | COUNT_A1);
  });

  it('flushes the serial register into the block and adopts it back', () => {
    const { cia } = createCia();
    cia.srBits = SR_RELOAD;
    cia.sdrValid = 1;
    cia.sdrForceFinish = 1;
    cia.cntOut = 0;
    cia.sdrDelay = SDR_TOGGLE_CNT1 | SDR_CNT2;
    cia.flush();
    cia.srBits = 0;
    cia.sdrValid = 0;
    cia.sdrForceFinish = 0;
    cia.cntOut = 1;
    cia.sdrDelay = 0;
    new Int32Array(cia.block)[CIA_SDR_DELAY / 4] = SDR_TOGGLE_CNT1 | SDR_CNT2 | ~SDR_MASK;
    cia.adopt();
    expect([cia.srBits, cia.sdrValid, cia.sdrForceFinish, cia.cntOut]).toEqual([SR_RELOAD, 1, 1, 0]);
    expect(cia.sdrDelay).toBe(SDR_TOGGLE_CNT1 | SDR_CNT2);
    expect(cia.sdrActive).toBe(1);
    cia.sdrDelay = SDR_ALL_CNT;
    cia.flush();
    cia.adopt();
    expect(cia.sdrActive).toBe(0);
    cia.sdrDelay = SDR_CNT0;
    cia.flush();
    cia.adopt();
    expect(cia.sdrActive).toBe(1);
  });

  it('refuses a bad block and keeps its fields', () => {
    const { cia, clock } = createCia();
    cia.latchA = 0x1234;
    new Uint8Array(cia.block)[CIA_SR_BITS] = SR_RELOAD + 1;
    expect(() => cia.adopt()).toThrow("'CIA1' block holds serial bit count 18");
    expect(cia.latchA).toBe(0x1234);
    new Uint8Array(cia.block)[CIA_SR_BITS] = 0;
    new Uint16Array(cia.block)[BLOCK_VERSION / 2] = CIA_VERSION + 1;
    expect(() => cia.adopt()).toThrow(/layout version/);
    expect(
      () => new Cia(createBlock(CIA2_FOURCC, CIA_VERSION, CIA_SIZE), CIA1_FOURCC, clock, SLOT_TOD1, IRQ_CIA1, 0),
    ).toThrow(/'CIA2', expected 'CIA1'/);
  });

  it('takes the power-on image on reset and releases its line', () => {
    const { cia, clock } = createCia();
    cia.write(REG_CRA, CR_START);
    cia.write(REG_TOD_TENTH, 0);
    clock.lines.irqLine = IRQ_CIA1 | IRQ_VIC;
    cia.reset();
    expect(cia.cra).toBe(0);
    expect(cia.delayLo).toBe(0);
    expect(cia.feedLo).toBe(0);
    expect(cia.read(REG_TOD_HOUR)).toBe(0x01);
    expect(clock.lines.irqLine).toBe(IRQ_VIC);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE);
  });
});
