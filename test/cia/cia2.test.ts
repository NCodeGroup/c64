// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  REG_CRA,
  REG_DDRA,
  REG_ICR,
  REG_PRA,
  REG_TA_HI,
  REG_TA_LO,
  REG_TOD_TENTH,
  TOD_POWER_PHASE,
} from '../../packages/core/src/cia/cia.ts';
import { Cia2, type VicBankSelect } from '../../packages/core/src/cia/cia2.ts';
import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { IRQ_VIC, NMI_CIA2, NMI_RESTORE } from '../../packages/core/src/clock/lines.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CIA1_FOURCC,
  CIA2_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  SLOT_TOD2,
} from '../../packages/core/src/state/layout.ts';

const throwingHandler: EventHandler = {
  dispatch(slot: number): void {
    throw new Error(`unexpected event in slot ${slot}`);
  },
};

class BankRecorder implements VicBankSelect {
  readonly calls: number[] = [];

  setVicBank(bits: number): void {
    this.calls.push(bits);
  }
}

function createClock(): Clock {
  return new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), throwingHandler);
}

function createCia2(clock: Clock, bank = new BankRecorder()): Cia2 {
  return new Cia2(createBlock(CIA2_FOURCC, CIA_VERSION, CIA_SIZE), clock, bank);
}

describe('CIA 2', () => {
  it('rejects a block of another chip', () => {
    expect(() => new Cia2(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), createClock(), new BankRecorder())).toThrow(
      /'CIA1', expected 'CIA2'/,
    );
  });

  it('pulls bit 0 of the NMI line beside a RESTORE bit the test holds, and leaves the IRQ line alone', () => {
    const clock = createClock();
    const cia = createCia2(clock);
    clock.lines.irqLine = IRQ_VIC;
    clock.lines.nmiLine = NMI_RESTORE;
    cia.write(REG_TA_LO, 1);
    cia.write(REG_TA_HI, 0);
    cia.write(REG_ICR, 0x81);
    cia.write(REG_CRA, 0x01);
    for (let i = 0; i < 6; i++) cia.cycle();
    expect(clock.lines.nmiLine).toBe(NMI_RESTORE | NMI_CIA2);
    expect(clock.lines.irqLine).toBe(IRQ_VIC);
    expect(cia.read(REG_ICR)).toBe(0x81);
    cia.cycle();
    expect(clock.lines.nmiLine).toBe(NMI_RESTORE);
    expect(clock.lines.irqLine).toBe(IRQ_VIC);
  });

  it('schedules its time of day on the slot TOD2', () => {
    const clock = createClock();
    const cia = createCia2(clock);
    clock.cycle = 7;
    cia.write(REG_TOD_TENTH, 0);
    expect(clock.due[SLOT_TOD2]).toBe(TOD_POWER_PHASE);
    const first = clock.due.findIndex((due) => due !== Number.POSITIVE_INFINITY);
    expect(first).toBe(SLOT_TOD2);
  });

  it("gives port A's bits 0 and 1 to the VIC-II's bank at power-on, on each write and at reset", () => {
    const bank = new BankRecorder();
    const cia = createCia2(createClock(), bank);
    cia.write(REG_DDRA, 0x03);
    cia.write(REG_PRA, 0x02);
    cia.write(REG_DDRA, 0x00);
    cia.reset();
    expect(bank.calls).toEqual([3, 0, 2, 3, 3]);
  });

  it("drives ATN, CLK and DATA on port A's bits 3 to 5", () => {
    const cia = createCia2(createClock());
    expect(cia.serialOut()).toBe(0x38);
    cia.write(REG_DDRA, 0x3f);
    cia.write(REG_PRA, 0x08);
    expect(cia.serialOut()).toBe(0x08);
    cia.write(REG_PRA, 0x30);
    expect(cia.serialOut()).toBe(0x30);
  });

  it("reads port A's input bits 6 and 7 as the serial bus's CLK and DATA, low where bits 4 and 5 pull them", () => {
    const cia = createCia2(createClock());
    expect(cia.read(REG_PRA)).toBe(0x3f);
    cia.write(REG_DDRA, 0x3f);
    cia.write(REG_PRA, 0x07);
    expect(cia.read(REG_PRA)).toBe(0xc7);
    cia.write(REG_PRA, 0xd7);
    expect(cia.read(REG_PRA)).toBe(0x97);
    cia.write(REG_PRA, 0x27);
    expect(cia.read(REG_PRA)).toBe(0x67);
    cia.write(REG_PRA, 0x30);
    expect(cia.read(REG_PRA)).toBe(0x30);
    cia.write(REG_DDRA, 0xff);
    expect(cia.read(REG_PRA)).toBe(0x30);
    cia.write(REG_PRA, 0xc7);
    expect(cia.read(REG_PRA)).toBe(0xc7);
  });
});
