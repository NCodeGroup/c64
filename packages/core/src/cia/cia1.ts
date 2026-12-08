// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// CIA 1 of the C64: its block is `CIA1`, its time of day runs on the slot TOD1 and its interrupt pulls bit 1 of the IRQ
// line, as CIA1::pullDownInterruptLine and releaseInterruptLine of VCCore/Components/CIA/CIA.cpp of VirtualC64 v6.2,
// commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a, wire it (docs/references/virtualc64-cia.md). Its ports read the
// keyboard matrix and the control ports' joystick lines from the latched input block, in the order of that file's
// CIA1::computePA and computePB; the matrix's ghosts are this project's own, as packages/core/src/input/matrix.ts says
// (docs/references/c64-keyboard-matrix.md).
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// That file is dual-licensed, GPL-3.0-or-later OR MPL-2.0, and is used under GPL-3.0-or-later (ADR-1009).

import type { Clock } from '../clock/clock.ts';
import { IRQ_CIA1 } from '../clock/lines.ts';
import {
  INPUT_JOY1,
  INPUT_JOY2,
  INPUT_KEYS_HI,
  INPUT_KEYS_LO,
  INPUT_SPECIAL,
  Input,
  JOY_LINES,
  SPECIAL_SHIFT_LOCK,
} from '../input/input.ts';
import { LINE_MASK, MATRIX_LINES, matrixRows, PORT_B_SHIFT, solvePorts } from '../input/matrix.ts';
import { createBlock } from '../state/block.ts';
import { CIA1_FOURCC, INP_FOURCC, INP_SIZE, INP_VERSION, SLOT_TOD1 } from '../state/layout.ts';
import { BYTE_MASK, Cia } from './cia.ts';

/** SHIFT LOCK closes LEFT SHIFT's switch: port A line 1, port B line 7 (c64-keyboard-matrix.md). */
export const SHIFT_LOCK_PA = 1;
export const SHIFT_LOCK_PB = 0x80;

export class Cia1 extends Cia {
  /** The latched input block whose keys and joysticks the ports read. */
  readonly input: Input;

  private readonly rows = new Uint8Array(MATRIX_LINES);

  /** `input` is the machine's; without one, the CIA reads an input block of its own with nothing held. */
  constructor(block: ArrayBuffer, clock: Clock, input?: Input) {
    super(block, CIA1_FOURCC, clock, SLOT_TOD1, IRQ_CIA1, 0);
    this.input = input ?? new Input(createBlock(INP_FOURCC, INP_VERSION, INP_SIZE), clock);
    // Cia's constructor powered on before `input` was set; the ports are read again with it.
    this.updatePA();
    this.updatePB();
    this.flush();
  }

  /** Port A as CIA1::computePA: the port's own value, then the lines the matrix and control port 2 pull low. */
  protected override updatePA(): void {
    super.updatePA();
    if (this.input) this.pa &= ~this.lowLines() & LINE_MASK;
  }

  /**
   * Port B as CIA1::computePB: the port's own value, the lines the matrix and control port 1 pull low, then the
   * timers' PB6 and PB7.
   */
  protected override updatePB(): void {
    if (!this.input) {
      super.updatePB();
      return;
    }
    const value = ((this.prb & this.ddrb) | ~this.ddrb) & BYTE_MASK;
    this.pb = this.timerOutputs(value & ~(this.lowLines() >>> PORT_B_SHIFT) & LINE_MASK);
  }

  /**
   * The lines that read low: port A's in bits 0 to 7, port B's in bits 8 to 15. A held joystick switch reads low on
   * its line whatever the port drives, as VICE ANDs each port with its control port's lines.
   */
  private lowLines(): number {
    const words = this.input.words;
    const rows = this.rows;
    matrixRows(words[INPUT_KEYS_LO]!, words[INPUT_KEYS_HI]!, rows);
    const shiftLock = (words[INPUT_SPECIAL]! & SPECIAL_SHIFT_LOCK) !== 0;
    if (shiftLock) rows[SHIFT_LOCK_PA]! |= SHIFT_LOCK_PB;
    const joyA = words[INPUT_JOY2]! & JOY_LINES;
    const joyB = words[INPUT_JOY1]! & JOY_LINES;
    const outLowA = this.ddra & ~this.pra & LINE_MASK;
    const outLowB = this.ddrb & ~this.prb & LINE_MASK;
    const lockA = shiftLock ? 1 << SHIFT_LOCK_PA : 0;
    const lowA = outLowA | joyA;
    const lowB = outLowB | joyB;
    const outHighB = this.ddrb & this.prb;
    const lows = solvePorts(rows, lowA, lowB, outLowA, outHighB, lockA);
    return lows | joyA | (joyB << PORT_B_SHIFT);
  }
}
