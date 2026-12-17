// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The SIDs as the core sees them: the write log, the lazy catch-up, the frames a host takes and the `SID ` and `SIDW`
// blocks, as docs/designs/sid.md sections 4, 7 and 8 describe. The engine is the SID module, which the core calls
// once per audio block, before a read and when the log is full, and never per cycle (ADR-1001).

import type { Clock } from '../clock/clock.ts';
import { INPUT_POT1, INPUT_POT2, type Input, POT_X, POT_Y, POT_Y_SHIFT, potLines } from '../input/input.ts';
import { checkBlock } from '../state/block.ts';
import {
  SID_COUNT,
  SID_FOURCC,
  SID_MAX,
  SID_MODEL,
  SID_PAN,
  SID_PAN_COUNT,
  SID_REGS,
  SID_REGS_PER_SID,
  SID_REGS_SIZE,
  SID_SIZE,
  SID_VERSION,
  SIDW_CLOCK,
  SIDW_COUNT,
  SIDW_FOURCC,
  SIDW_SID_SIZE,
  SIDW_SIDS,
  SIDW_SIZE,
  SIDW_VERSION,
  SLOT_SID_FLUSH,
} from '../state/layout.ts';
import {
  SID_BLOCK_FRAMES,
  SID_LOG_ENTRIES,
  SID_LOG_ENTRY_BYTES,
  SID_LOG_REGISTER,
  SID_LOG_RESERVED,
  SID_LOG_SID,
  SID_LOG_STAMP,
  SID_LOG_VALUE,
  SID_MODEL_8580,
  SID_OUT_FRAMES,
  SID_POTX,
  SID_POTY,
  SID_RUN_MAX_CYCLES,
  type SidEngine,
  type SidRegisters,
} from './engine.ts';

/** The most frames the SIDs hold for `takeAudio`: the most one run gives. */
export const SID_HELD_FRAMES = SID_OUT_FRAMES;

/** CIA 1's port A as its pins read, whose PA7 and PA6 put a control port's paddle lines on SID 0. */
export interface PotSelect {
  readonly pa: number;
}

/** The state region's header: the clock, the rate, the count and the engine's bytes for each SID. */
export const REGION_HEADER = SIDW_SIDS - SIDW_CLOCK;
/** The most gain a side of a SID's pan takes. */
export const PAN_MAX = 1;

/** The cycles of an audio block on a clock of `clockHz` Hz at `sampleRate` Hz: SID_BLOCK_FRAMES frames' worth. */
function cyclesPerBlock(clockHz: number, sampleRate: number): number {
  return Math.floor((SID_BLOCK_FRAMES * clockHz) / sampleRate);
}

/** The SIDs of a machine: the write log, the lazy catch-up of the engine, the frames and the two state blocks. */
export class Sid implements SidRegisters {
  /** The `SID ` block: the pans, the count, the models and the shadow registers, each a view's home. */
  readonly block: ArrayBuffer;
  /** The `SIDW` block: the image of the module's state region that flush writes, all zero at a power-on. */
  readonly stateBlock: ArrayBuffer;
  /** E: the master cycles the engine has clocked. */
  engineCycle = 0;
  /** The log's entries that no run has taken yet. */
  entries = 0;
  /** The frames held for `takeAudio`, at most SID_HELD_FRAMES. */
  held = 0;
  /** The frames dropped, oldest first, because nobody took them. */
  dropped = 0;
  /** The rate in Hz of the frames, which setSampleRate changes. */
  sampleRate: number;
  /** The cycles of an audio block: SID_BLOCK_FRAMES frames' worth at the rate, rounded down. */
  blockCycles: number;

  private readonly clock: Clock;
  private readonly engine: SidEngine;
  private readonly clockHz: number;
  private readonly pans: Float32Array;
  private readonly u8: Uint8Array;
  private readonly regs: Uint8Array;
  private readonly log32: Uint32Array;
  private readonly log8: Uint8Array;
  private readonly out: Float32Array;
  /** The image of the module's state region that the `SIDW` block holds after its header. */
  private readonly image: Uint8Array;
  /** The module's state region, as long as the image. */
  private readonly region: Uint8Array;
  private readonly stateU32: Uint32Array;
  private readonly stateF64: Float64Array;
  private readonly store = new Float32Array(SID_HELD_FRAMES * 2);
  /** The counts of SID 0's POTX and POTY, POTX in bits 0 to 7 and POTY in 8 to 15, or null: attachPots wired none. */
  private pots: (() => number) | null = null;

  /**
   * Starts the SIDs on `engine`, an instance of the module whose `_initialize` has run, at the clock's cycle; throws a
   * `RangeError` where the engine refuses the clock or the rate, and then schedules nothing.
   */
  constructor(
    block: ArrayBuffer,
    stateBlock: ArrayBuffer,
    clock: Clock,
    engine: SidEngine,
    clockHz: number,
    sampleRate: number,
  ) {
    checkBlock(block, SID_FOURCC, SID_VERSION, SID_SIZE);
    checkBlock(stateBlock, SIDW_FOURCC, SIDW_VERSION, SIDW_SIZE);
    this.block = block;
    this.stateBlock = stateBlock;
    this.clock = clock;
    this.engine = engine;
    this.clockHz = clockHz;
    this.sampleRate = sampleRate;
    this.blockCycles = cyclesPerBlock(clockHz, sampleRate);
    this.pans = new Float32Array(block, SID_PAN, SID_PAN_COUNT);
    this.u8 = new Uint8Array(block);
    this.regs = new Uint8Array(block, SID_REGS, SID_REGS_SIZE);
    const memory = engine.memory.buffer;
    this.log32 = new Uint32Array(memory, engine.sid_log_ptr(), (SID_LOG_ENTRIES * SID_LOG_ENTRY_BYTES) / 4);
    this.log8 = new Uint8Array(memory, engine.sid_log_ptr(), SID_LOG_ENTRIES * SID_LOG_ENTRY_BYTES);
    this.out = new Float32Array(memory, engine.sid_out_ptr(), SID_OUT_FRAMES * 2);
    this.image = new Uint8Array(stateBlock, SIDW_CLOCK);
    this.region = new Uint8Array(memory, engine.sid_state_ptr(), this.image.length);
    this.stateU32 = new Uint32Array(stateBlock);
    this.stateF64 = new Float64Array(stateBlock);
    this.pans.fill(1);
    this.u8[SID_COUNT] = 1;
    this.powerOn();
  }

  /**
   * A power-on at the clock's cycle: new SIDs with the block's count, models and pans, which are configuration, the
   * shadow registers and the `SIDW` image at zero, an empty log and the next audio block armed. The frames held stay.
   */
  powerOn(): void {
    this.start();
    this.regs.fill(0);
    this.image.fill(0);
    this.engineCycle = this.clock.cycle;
    this.entries = 0;
    this.clock.schedule(SLOT_SID_FLUSH, this.clock.cycle + this.blockCycles);
  }

  /**
   * A CPU write in the clock's cycle c: a log entry stamped c + 1 - E, and the shadow register. The write that fills
   * the log runs the engine through c.
   */
  write(index: number, register: number, value: number): void {
    this.append(this.clock.cycle + 1 - this.engineCycle, index, register, value);
    this.regs[index * SID_REGS_PER_SID + register] = value;
    if (this.entries === SID_LOG_ENTRIES) this.runTo(this.clock.cycle + 1);
  }

  /**
   * Wires SID 0's POTX and POTY to the control ports: before each read of either, the engine takes the counts that
   * `potLines` makes of `cia1`'s port A and of `input`'s latched I_POT1 and I_POT2 words. Without this call the
   * engine keeps its own counts. Configuration, not state: a power-on keeps it.
   */
  attachPots(cia1: PotSelect, input: Input): void {
    this.pots = () => potLines(cia1.pa, input.words[INPUT_POT1]!, input.words[INPUT_POT2]!);
  }

  /**
   * A CPU read in the clock's cycle c: the engine runs through c, then answers; the answer is limited to 8 bits. A read
   * of SID 0's POTX or POTY first gives the engine the counts attachPots wired, and the engine's read makes the count
   * the bus value.
   */
  read(index: number, register: number): number {
    this.runTo(this.clock.cycle + 1);
    if (this.pots !== null && index === 0 && (register === SID_POTX || register === SID_POTY)) {
      const lines = this.pots();
      // The counts are 0 to 255 and SID 0 exists after any sid_init, so the engine cannot refuse them.
      this.engine.sid_set_paddles(0, lines & POT_X, (lines >>> POT_Y_SHIFT) & POT_Y);
    }
    return this.engine.sid_read(index, register) & 0xff;
  }

  /** The event of slot `SID_FLUSH` in cycle `cycle`: the engine runs up to it, and the next block is armed. */
  catchUpEvent(cycle: number): void {
    this.runTo(cycle);
    this.clock.schedule(SLOT_SID_FLUSH, cycle + this.blockCycles);
  }

  /**
   * Moves the oldest frames held into `out`, interleaved left and right, as many as it has room for, and returns
   * their count. It runs no engine.
   */
  takeAudio(out: Float32Array): number {
    const frames = Math.min(this.held, out.length >>> 1);
    out.set(this.store.subarray(0, frames * 2));
    this.store.copyWithin(0, frames * 2, this.held * 2);
    this.held -= frames;
    return frames;
  }

  /** The reset line, at a cycle boundary: the engine runs to the clock's cycle, then `sid_reset`. */
  reset(): void {
    this.runTo(this.clock.cycle);
    this.engine.sid_reset();
    this.regs.fill(0);
  }

  /**
   * Makes SID `index` a 6581 or an 8580, SID_MODEL_6581 or SID_MODEL_8580, at a cycle boundary: the engine runs to the
   * clock's cycle first, and the `SID ` block keeps the model. Throws a `RangeError` where the engine refuses the index
   * or the model, and then leaves the block as it was.
   */
  setModel(index: number, model: number): void {
    this.runTo(this.clock.cycle);
    if (this.engine.sid_set_model(index, model) !== 0) {
      throw new RangeError(`the SID module refused model ${model} for SID ${index}`);
    }
    this.u8[SID_MODEL + index] = model;
  }

  /**
   * Gives SID `index` its left and right gain, each 0 to 1, at a cycle boundary: the engine runs to the clock's cycle
   * first, and the `SID ` block keeps the pan. Throws a `RangeError` where the engine refuses the index or a gain, and
   * then leaves the block as it was.
   */
  setPan(index: number, left: number, right: number): void {
    this.runTo(this.clock.cycle);
    if (this.engine.sid_set_pan(index, left, right) !== 0) {
      throw new RangeError(`the SID module refused the pan ${left} and ${right} for SID ${index}`);
    }
    this.pans[index * 2] = left;
    this.pans[index * 2 + 1] = right;
  }

  /**
   * Resamples at `sampleRate` Hz from the clock's cycle, at a cycle boundary: the engine runs to the cycle and takes
   * the rate, and the next audio block, of the new rate's length, is armed from the cycle. Throws a `RangeError` where
   * the engine refuses the rate, and then keeps the rate, the block's length and the armed block.
   */
  setSampleRate(sampleRate: number): void {
    this.runTo(this.clock.cycle);
    if (this.engine.sid_set_sample_rate(sampleRate) !== 0) {
      throw new RangeError(`the SID module refused a sample rate of ${sampleRate} Hz`);
    }
    this.sampleRate = sampleRate;
    this.blockCycles = cyclesPerBlock(this.clockHz, sampleRate);
    this.clock.schedule(SLOT_SID_FLUSH, this.clock.cycle + this.blockCycles);
  }

  /**
   * Writes the `SIDW` block, at a cycle boundary: the engine runs to the clock's cycle, which empties the log, and
   * saves its state, and the block takes the image of the state region, zero after the last SID. Throws an `Error`
   * where the engine answers a size other than the region's header and one to SID_MAX SIDs, and then leaves the block
   * as it was. The `SID ` block is the home of its fields and needs no flush.
   */
  flush(): void {
    this.runTo(this.clock.cycle);
    const bytes = this.engine.sid_state_save();
    const sids = (bytes - REGION_HEADER) / SIDW_SID_SIZE;
    if (!Number.isInteger(sids) || sids < 1 || sids > SID_MAX) {
      throw new Error(`the SID module saved ${bytes} bytes of state`);
    }
    this.image.set(this.region.subarray(0, bytes));
    this.image.fill(0, bytes);
  }

  /**
   * Reads the blocks back, at a cycle boundary, as section 7 of docs/designs/sid.md says. A `SIDW` block that holds no
   * SID starts new SIDs with the `SID ` block's count, models and pans and replays each shadow register as a write;
   * one that holds SIDs goes to the module's state region once the engine has taken the host's rate, and the engine
   * loads it and takes the rate again. The log is dropped, E becomes the clock's cycle, and the frames held stay.
   * Refuses a bad block or a rate the engine refuses, and then changes no field.
   */
  adopt(): void {
    checkBlock(this.block, SID_FOURCC, SID_VERSION, SID_SIZE);
    checkBlock(this.stateBlock, SIDW_FOURCC, SIDW_VERSION, SIDW_SIZE);
    const count = this.u8[SID_COUNT]!;
    this.checkConfig(count);
    const saved = this.stateU32[SIDW_COUNT / 4]!;
    if (saved === 0) {
      this.start();
      this.entries = 0;
      for (let index = 0; index < count; index++) {
        for (let register = 0; register < SID_REGS_PER_SID; register++) {
          this.append(0, index, register, this.regs[index * SID_REGS_PER_SID + register]!);
        }
      }
    } else {
      this.load(saved, count);
      this.entries = 0;
    }
    this.engineCycle = this.clock.cycle;
    this.runTo(this.clock.cycle);
  }

  /** New SIDs on the clock and the rate, with the block's count, models and pans. */
  private start(): void {
    const engine = this.engine;
    const count = this.u8[SID_COUNT]!;
    let answer = engine.sid_init(this.clockHz, this.sampleRate, count);
    for (let index = 0; index < count && answer === 0; index++) {
      answer =
        engine.sid_set_model(index, this.u8[SID_MODEL + index]!) |
        engine.sid_set_pan(index, this.pans[index * 2]!, this.pans[index * 2 + 1]!);
    }
    if (answer !== 0) {
      throw new RangeError(
        `the SID module refused ${count} SIDs on a clock of ${this.clockHz} Hz at ${this.sampleRate} Hz`,
      );
    }
  }

  /** Throws an `Error` naming the field where the `SID ` block holds a count, a model or a pan the engine refuses. */
  private checkConfig(count: number): void {
    if (count < 1 || count > SID_MAX) throw new Error(`'SID ' block holds count ${count}`);
    for (let index = 0; index < count; index++) {
      const model = this.u8[SID_MODEL + index]!;
      if (model > SID_MODEL_8580) throw new Error(`'SID ' block holds model ${model} for SID ${index}`);
      const left = this.pans[index * 2]!;
      const right = this.pans[index * 2 + 1]!;
      if (!(left >= 0 && left <= PAN_MAX && right >= 0 && right <= PAN_MAX)) {
        throw new Error(`'SID ' block holds the pan ${left} and ${right} for SID ${index}`);
      }
    }
  }

  /**
   * Gives the engine the host's rate, then copies the image of `saved` SIDs to the module's state region and loads it,
   * and gives the loaded SIDs the rate. Throws an `Error` where the image holds another count than the `SID ` block's
   * `count` or another clock than the SIDs', or where the engine refuses it, and a `RangeError` where the engine
   * refuses the rate, before the load; the SIDs then keep their state.
   */
  private load(saved: number, count: number): void {
    if (saved !== count) throw new Error(`'SIDW' block holds ${saved} SIDs, the 'SID ' block ${count}`);
    const clockHz = this.stateF64[SIDW_CLOCK / 8]!;
    if (clockHz !== this.clockHz) {
      throw new Error(`'SIDW' block holds a clock of ${clockHz} Hz, the SIDs run on ${this.clockHz} Hz`);
    }
    if (this.engine.sid_set_sample_rate(this.sampleRate) < 0) {
      throw new RangeError(`the SID module refused a sample rate of ${this.sampleRate} Hz`);
    }
    const bytes = REGION_HEADER + saved * SIDW_SID_SIZE;
    this.region.set(this.image.subarray(0, bytes));
    if (this.engine.sid_state_load(bytes) < 0) throw new Error("the SID module refused the 'SIDW' block's state");
    // The engine took this rate above and holds SIDs after a load, so it takes the rate again.
    this.engine.sid_set_sample_rate(this.sampleRate);
  }

  private append(stamp: number, index: number, register: number, value: number): void {
    const at = this.entries * SID_LOG_ENTRY_BYTES;
    this.log32[(at + SID_LOG_STAMP) >>> 2] = stamp;
    this.log8[at + SID_LOG_SID] = index;
    this.log8[at + SID_LOG_REGISTER] = register;
    this.log8[at + SID_LOG_VALUE] = value;
    this.log8[at + SID_LOG_RESERVED] = 0;
    this.entries++;
  }

  /**
   * Runs the engine up to master cycle `cycle` with the log, in runs of at most SID_RUN_MAX_CYCLES, the log in the
   * first, and holds the frames. Only a host that moved the counter makes it more than one run.
   */
  private runTo(cycle: number): void {
    let left = Math.max(cycle - this.engineCycle, 0);
    if (left === 0 && this.entries === 0) return;
    do {
      const cycles = Math.min(left, SID_RUN_MAX_CYCLES);
      const frames = Math.min(Math.max(this.engine.sid_run(cycles, this.entries), 0), SID_OUT_FRAMES);
      this.entries = 0;
      left -= cycles;
      const over = this.held + frames - SID_HELD_FRAMES;
      if (over > 0) {
        this.store.copyWithin(0, over * 2, this.held * 2);
        this.held -= over;
        this.dropped += over;
      }
      this.store.set(this.out.subarray(0, frames * 2), this.held * 2);
      this.held += frames;
    } while (left > 0);
    this.engineCycle = Math.max(cycle, this.engineCycle);
  }
}
