// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// CIA 2 of the C64: its block is `CIA2`, its time of day runs on the slot TOD2 and its interrupt pulls bit 0 of the NMI
// line, as CIA2::pullDownInterruptLine and releaseInterruptLine of VCCore/Components/CIA/CIA.cpp of VirtualC64 v6.2,
// commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a, wire it. Bits 0 and 1 of its port A choose the VIC-II's bank at
// once, as CIA2::pokePRA and pokeDDRA and VICII::switchBank with the discrete glue logic of the PAL scheme do, and bits
// 3 to 5 drive the serial bus's ATN, CLK and DATA lines. Where they are inputs, its port A's bits 6 and 7 read the
// CLK and DATA lines, which with no device on the bus are low only while its own bits 4 and 5 pull them, as
// CIA2::portAexternal and SerialPort::_updateIecLines compute them; VirtualC64 updates the lines in the cycle after
// a write, before the CPU can read them (docs/references/virtualc64-cia.md). Its port B reads as `Cia`'s does until
// the user port is wired.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// That file is dual-licensed, GPL-3.0-or-later OR MPL-2.0, and is used under GPL-3.0-or-later (ADR-1009).

import type { Clock } from '../clock/clock.ts';
import { NMI_CIA2 } from '../clock/lines.ts';
import { CIA2_FOURCC, SLOT_TOD2 } from '../state/layout.ts';
import { Cia } from './cia.ts';

/** Port A's bits 0 and 1, VA14 and VA15, which choose the VIC-II's bank inverted (virtualc64-cia.md). */
export const PA_VIC_BANK = 0x03;
/** Port A's bits 3 to 5: ATN, CLK and DATA out, each 1 where the C64 pulls its serial bus line low. */
export const PA_SERIAL_OUT = 0x38;
/** Port A's bit 4, CLK out: 1 where the C64 pulls the serial bus's CLK line low. */
export const PA_CLK_OUT = 0x10;
/** Port A's bit 5, DATA out: 1 where the C64 pulls the serial bus's DATA line low. */
export const PA_DATA_OUT = 0x20;
/** Port A's bit 6, CLK in: 1 while the serial bus's CLK line is high. */
export const PA_CLK_IN = 0x40;
/** Port A's bit 7, DATA in: 1 while the serial bus's DATA line is high. */
export const PA_DATA_IN = 0x80;

/** What takes the VIC-II's bank from CIA 2's port A: `C64Bus.setVicBank`. */
export interface VicBankSelect {
  setVicBank(bits: number): void;
}

export class Cia2 extends Cia {
  // Undefined while `Cia`'s constructor powers the chip on, before this constructor sets it.
  private readonly bank: VicBankSelect | undefined;

  constructor(block: ArrayBuffer, clock: Clock, bank: VicBankSelect) {
    super(block, CIA2_FOURCC, clock, SLOT_TOD2, 0, NMI_CIA2);
    this.bank = bank;
    bank.setVicBank(this.pa & PA_VIC_BANK);
  }

  /** ATN, CLK and DATA as port A drives them: bits 3 to 5, each 1 where the C64 pulls its serial bus line low. */
  serialOut(): number {
    return this.pa & PA_SERIAL_OUT;
  }

  /**
   * Port A's pins as `Cia` computes them, with each of bits 6 and 7 that is an input reading its serial bus line, then
   * bits 0 and 1 to the VIC-II's bank. With no device on the bus, CLK is high unless bit 4 pulls it low, and DATA
   * unless bit 5 does (virtualc64-cia.md).
   */
  protected override updatePA(): void {
    super.updatePA();
    const lines = (this.pa & PA_CLK_OUT ? 0 : PA_CLK_IN) | (this.pa & PA_DATA_OUT ? 0 : PA_DATA_IN);
    const inputs = (PA_CLK_IN | PA_DATA_IN) & ~this.ddra;
    this.pa = (this.pa & ~inputs) | (lines & inputs);
    this.bank?.setVicBank(this.pa & PA_VIC_BANK);
  }
}
