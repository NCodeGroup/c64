// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { Clock } from './clock/clock.ts';
import type { EventHandler } from './clock/clock.ts';
import { Input } from './input/input.ts';
import { createBlock } from './state/block.ts';
import {
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  INP_FOURCC,
  INP_SIZE,
  INP_VERSION,
  SLOT_INPUT_LATCH,
} from './state/layout.ts';

export const STOP_BUDGET = 1; // the cycle budget is spent
export const STOP_FRAME = 2; // frame complete
export const STOP_AUDIO = 4; // audio block ready
export const STOP_JAM = 8; // CPU jammed
export const STOP_DEBUG_CART = 16; // debug cartridge written
export const STOP_BREAKPOINT = 32;

/**
 * The machine's API, as section 1 of `docs/designs/emulator-design.md` has it. A member is declared when what it
 * drives exists.
 */
export interface Machine {
  readonly cycle: number; // master cycle counter: cycles completed
  powerOn(): void;
  reset(): void;
  run(maxCycles: number): number; // runs until a stop condition; returns a bitmask of STOP_* bits
  setInput(words: Int32Array): void; // the input block of the design's section 4.3, latched at the next cycle boundary
}

export class C64Machine implements Machine, EventHandler {
  readonly clock: Clock;
  /** The latched input block, the `INP ` state; CIA 1 reads its keys and joysticks. */
  readonly input: Input;
  protected stop = 0; // STOP_* bits a handler or a chip sets to end the run after this cycle

  constructor() {
    this.clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), this);
    this.input = new Input(createBlock(INP_FOURCC, INP_VERSION, INP_SIZE), this.clock);
  }

  get cycle(): number {
    return this.clock.cycle;
  }

  powerOn(): void {
    this.clock.powerOn();
    this.input.powerOn();
    this.reset();
  }

  reset(): void {
    // The counter and the scheduled events run through a reset.
    this.stop = 0;
  }

  run(maxCycles: number): number {
    if (!Number.isSafeInteger(maxCycles) || maxCycles < 0) throw new RangeError(`run(${maxCycles}): not a cycle count`);
    const clock = this.clock;
    const end = clock.cycle + maxCycles;
    this.stop = 0;
    while (clock.cycle < end) {
      const c = clock.cycle;
      if (c >= clock.nextDue) clock.runDue(c); // step 0
      // Steps 1 to 5 of the design's section 2: both CIAs, the VIC-II, the CPU, the drives, the expansion port.
      clock.cycle = c + 1; // step 6
      if (this.stop !== 0) break;
    }
    return clock.cycle >= end ? this.stop | STOP_BUDGET : this.stop;
  }

  setInput(words: Int32Array): void {
    this.input.set(words);
  }

  dispatch(slot: number, cycle: number): void {
    if (slot === SLOT_INPUT_LATCH) {
      this.input.latch();
      return;
    }
    // The rest of the `switch (slot)` of design section 3 goes here with each handler.
    throw new Error(`scheduler slot ${slot} has no handler (cycle ${cycle})`);
  }
}
