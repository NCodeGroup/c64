// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { checkBlock } from '../state/block.ts';
import {
  CLK_BA_LOW,
  CLK_CYCLE,
  CLK_DRIVE8_ACC,
  CLK_DRIVE9_ACC,
  CLK_DUE,
  CLK_FOURCC,
  CLK_IRQ_LINE,
  CLK_NMI_LINE,
  CLK_SIZE,
  CLK_VERSION,
  SLOT_COUNT,
} from '../state/layout.ts';
import { LineState } from './lines.ts';

/** The owner of the events of the scheduler's slots: the machine. */
export interface EventHandler {
  /** Runs the event of one slot that is due; `cycle` is the master cycle in progress. */
  dispatch(slot: number, cycle: number): void;
}

/**
 * The master cycle counter, the 32-slot scheduler, the lines and the two drive accumulators. The clock has a chip's
 * shape: `flush()` writes its numeric fields into its `CLK ` block and `adopt()` reads them back. `due` is a view on
 * the block, so it needs no flush.
 */
export class Clock {
  readonly block: ArrayBuffer;
  /** The lines of the whole design; the clock owns the object. */
  readonly lines: LineState;
  /** The cycle at which each slot's event is due, `Infinity` when nothing is scheduled; a view on the block. */
  readonly due: Float64Array;
  /** Master cycles completed. */
  cycle = 0;
  /** The smallest entry of `due`; derived, not part of the block. */
  nextDue = Number.POSITIVE_INFINITY;
  drive8Acc = 0;
  drive9Acc = 0;

  private readonly handler: EventHandler;
  // Views on the whole block, indexed by a field's offset divided by the view's element size.
  private readonly f64: Float64Array;
  private readonly u32: Uint32Array;
  private readonly u8: Uint8Array;

  constructor(block: ArrayBuffer, handler: EventHandler) {
    checkBlock(block, CLK_FOURCC, CLK_VERSION, CLK_SIZE);
    this.block = block;
    this.handler = handler;
    this.f64 = new Float64Array(block);
    this.u32 = new Uint32Array(block);
    this.u8 = new Uint8Array(block);
    this.due = new Float64Array(block, CLK_DUE, SLOT_COUNT);
    this.lines = new LineState();
    this.powerOn();
  }

  /** Writes the block's reset image and adopts it. */
  powerOn(): void {
    this.f64[CLK_CYCLE / 8] = 0;
    this.due.fill(Number.POSITIVE_INFINITY);
    this.u32[CLK_DRIVE8_ACC / 4] = 0;
    this.u32[CLK_DRIVE9_ACC / 4] = 0;
    this.u8[CLK_IRQ_LINE] = 0;
    this.u8[CLK_NMI_LINE] = 0;
    this.u8[CLK_BA_LOW] = 0;
    this.adopt();
  }

  /**
   * Schedules the slot's event for `atCycle`; only ever lowers `nextDue`: moving a slot later leaves `nextDue` early,
   * which costs one `runDue` that fires nothing and recomputes it. The arguments are not checked.
   */
  schedule(slot: number, atCycle: number): void {
    this.due[slot] = atCycle;
    if (atCycle < this.nextDue) this.nextDue = atCycle;
  }

  /** Cancels the slot's event. The argument is not checked. */
  cancel(slot: number): void {
    this.due[slot] = Number.POSITIVE_INFINITY;
    this.nextDue = this.minDue();
  }

  /**
   * One ascending pass over the slots. A slot is cleared before its handler runs, so a handler may reschedule its own
   * slot. An event a handler schedules at or before the running cycle fires in the same pass when its slot is higher
   * than the running one, and at the start of the next cycle otherwise.
   */
  runDue(cycle: number): void {
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      if (this.due[slot]! <= cycle) {
        this.due[slot] = Number.POSITIVE_INFINITY;
        this.handler.dispatch(slot, cycle);
      }
    }
    this.nextDue = this.minDue();
  }

  /** Writes the numeric fields into the block, at a cycle boundary. */
  flush(): void {
    this.f64[CLK_CYCLE / 8] = this.cycle;
    this.u32[CLK_DRIVE8_ACC / 4] = this.drive8Acc;
    this.u32[CLK_DRIVE9_ACC / 4] = this.drive9Acc;
    this.u8[CLK_IRQ_LINE] = this.lines.irqLine;
    this.u8[CLK_NMI_LINE] = this.lines.nmiLine;
    this.u8[CLK_BA_LOW] = this.lines.baLow;
  }

  /** Reads the block back, at a cycle boundary; refuses a bad block and then changes no field. */
  adopt(): void {
    checkBlock(this.block, CLK_FOURCC, CLK_VERSION, CLK_SIZE);
    const c = this.f64[CLK_CYCLE / 8]!;
    if (!Number.isSafeInteger(c) || c < 0) {
      throw new Error(`'CLK ' block holds cycle ${c}`);
    }
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      const d = this.due[slot]!;
      if (!(d >= 0)) {
        throw new Error(`'CLK ' block holds due[${slot}] = ${d}`);
      }
    }
    this.cycle = c;
    this.drive8Acc = this.u32[CLK_DRIVE8_ACC / 4]!;
    this.drive9Acc = this.u32[CLK_DRIVE9_ACC / 4]!;
    this.lines.irqLine = this.u8[CLK_IRQ_LINE]!;
    this.lines.nmiLine = this.u8[CLK_NMI_LINE]!;
    this.lines.baLow = this.u8[CLK_BA_LOW]!;
    this.nextDue = this.minDue();
  }

  private minDue(): number {
    let min = Number.POSITIVE_INFINITY;
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      if (this.due[slot]! < min) min = this.due[slot]!;
    }
    return min;
  }
}
