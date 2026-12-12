// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  REG_CRA,
  REG_ICR,
  REG_TA_HI,
  REG_TA_LO,
  REG_TOD_TENTH,
  TOD_POWER_PHASE,
} from '../../packages/core/src/cia/cia.ts';
import { Cia1 } from '../../packages/core/src/cia/cia1.ts';
import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { IRQ_CIA1, IRQ_VIC, NMI_RESTORE } from '../../packages/core/src/clock/lines.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CIA1_FOURCC,
  CIA2_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  SLOT_TOD1,
} from '../../packages/core/src/state/layout.ts';

const throwingHandler: EventHandler = {
  dispatch(slot: number): void {
    throw new Error(`unexpected event in slot ${slot}`);
  },
};

function createClock(): Clock {
  return new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), throwingHandler);
}

describe('CIA 1', () => {
  it('rejects a block of another chip', () => {
    expect(() => new Cia1(createBlock(CIA2_FOURCC, CIA_VERSION, CIA_SIZE), createClock())).toThrow(
      /'CIA2', expected 'CIA1'/,
    );
  });

  it('pulls bit 1 of the IRQ line and leaves the other bits alone', () => {
    const clock = createClock();
    const cia = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock);
    clock.lines.irqLine = IRQ_VIC;
    clock.lines.nmiLine = NMI_RESTORE;
    cia.write(REG_TA_LO, 1);
    cia.write(REG_TA_HI, 0);
    cia.write(REG_ICR, 0x81);
    cia.write(REG_CRA, 0x01);
    for (let i = 0; i < 6; i++) cia.cycle();
    expect(clock.lines.irqLine).toBe(IRQ_VIC | IRQ_CIA1);
    expect(clock.lines.nmiLine).toBe(NMI_RESTORE);
    expect(cia.read(REG_ICR)).toBe(0x81);
    cia.cycle();
    expect(clock.lines.irqLine).toBe(IRQ_VIC);
    expect(clock.lines.nmiLine).toBe(NMI_RESTORE);
  });

  it('schedules its time of day on the slot TOD1', () => {
    const clock = createClock();
    const cia = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock);
    clock.cycle = 7;
    cia.write(REG_TOD_TENTH, 0);
    expect(clock.due[SLOT_TOD1]).toBe(TOD_POWER_PHASE);
    const first = clock.due.findIndex((due) => due !== Number.POSITIVE_INFINITY);
    expect(first).toBe(SLOT_TOD1);
  });
});
