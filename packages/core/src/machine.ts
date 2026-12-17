// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The whole C64 without pixels: the clock, the input block, the bus with RAM, the ROMs and the PLA, the VIC-II's timing
// core, both CIAs and the 6510, stepped by the loop of docs/designs/emulator-design.md, section 2, in the oracle's
// order (ADR-1022).

import { Cia1 } from './cia/cia1.ts';
import { Cia2 } from './cia/cia2.ts';
import { Clock } from './clock/clock.ts';
import type { EventHandler } from './clock/clock.ts';
import { RESET_CYCLES_BEFORE_VECTOR } from './cpu/cpu-states.ts';
import { Cpu6510 } from './cpu/cpu.ts';
import type { C64TraceWriter } from './headless/c64-trace-writer.ts';
import { INPUT_PEN, Input, PEN_ACTIVE, PEN_X, PEN_Y, PEN_Y_SHIFT } from './input/input.ts';
import { PIXELS_PER_CYCLE } from './lookups/vic-cycles.ts';
import { C64Bus } from './memory/c64-bus.ts';
import type { SidEngine } from './sid/engine.ts';
import { Sid } from './sid/sid.ts';
import { createBlock } from './state/block.ts';
import {
  CIA1_FOURCC,
  CIA2_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  CPU_FOURCC,
  CPU_SIZE,
  CPU_VERSION,
  INP_FOURCC,
  INP_SIZE,
  INP_VERSION,
  MEM_FOURCC,
  MEM_RAM_SIZE,
  MEM_SIZE,
  MEM_VERSION,
  SID_FOURCC,
  SID_SIZE,
  SID_VERSION,
  SIDW_FOURCC,
  SIDW_SIZE,
  SIDW_VERSION,
  SLOT_INPUT_LATCH,
  SLOT_LIGHT_PEN,
  SLOT_PORT_FADE6,
  SLOT_PORT_FADE7,
  SLOT_SID_FLUSH,
  SLOT_TOD1,
  SLOT_TOD2,
  VIC_FOURCC,
  VIC_SIZE,
  VIC_VERSION,
} from './state/layout.ts';
import { LP_PEN, Vic } from './vic/vic.ts';

export const STOP_BUDGET = 1; // the cycle budget is spent
export const STOP_FRAME = 2; // frame complete
export const STOP_AUDIO = 4; // audio block ready
export const STOP_JAM = 8; // CPU jammed
export const STOP_DEBUG_CART = 16; // debug cartridge written
export const STOP_BREAKPOINT = 32;

/** `debugExit` until a program writes the debug cartridge's register. */
export const NO_DEBUG_EXIT = -1;

/** The three images the C64 maps: BASIC and the KERNAL, 8,192 bytes each, and the character ROM, 4,096 bytes. */
export interface RomSet {
  readonly basic: Uint8Array;
  readonly kernal: Uint8Array;
  readonly chargen: Uint8Array;
}

/**
 * The machine's API, as section 1 of `docs/designs/emulator-design.md` has it. A member is declared when what it
 * drives exists.
 */
export interface Machine {
  readonly cycle: number; // master cycle counter: cycles completed
  setRoms(roms: RomSet): void;
  powerOn(): void;
  reset(): void;
  run(maxCycles: number): number; // runs until a stop condition; returns a bitmask of STOP_* bits
  setInput(words: Int32Array): void; // the input block of the design's section 4.3, latched at the next cycle boundary
  poke(address: number, bytes: Uint8Array): void; // writes RAM directly, bypassing the bus
  takeAudio(out: Float32Array): number; // moves produced stereo frames out; returns the frame count
}

function checkBudget(maxCycles: number, name: string): void {
  if (!Number.isSafeInteger(maxCycles) || maxCycles < 0) {
    throw new RangeError(`${name}(${maxCycles}): not a cycle count`);
  }
}

export class C64Machine implements Machine, EventHandler {
  readonly clock: Clock;
  /** The latched input block, the `INP ` state; CIA 1 reads its keys and joysticks. */
  readonly input: Input;
  readonly bus: C64Bus;
  readonly vic: Vic;
  readonly cia1: Cia1;
  readonly cia2: Cia2;
  readonly cpu: Cpu6510;
  /** The SIDs, or null until attachSid gives the machine the SID module: the machine then has no SID. */
  sid: Sid | null = null;
  /** The last byte a program wrote to the debug cartridge's register since power-on, or NO_DEBUG_EXIT. */
  debugExit = NO_DEBUG_EXIT;
  protected stop = 0; // STOP_* bits a handler or a chip sets to end the run after this cycle

  constructor() {
    this.clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), this);
    this.input = new Input(createBlock(INP_FOURCC, INP_VERSION, INP_SIZE), this.clock);
    this.bus = new C64Bus(createBlock(MEM_FOURCC, MEM_VERSION, MEM_SIZE), this.clock);
    this.vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), this.clock.lines, this.bus);
    this.cia1 = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), this.clock, this.input);
    this.cia2 = new Cia2(createBlock(CIA2_FOURCC, CIA_VERSION, CIA_SIZE), this.clock, this.bus);
    this.cpu = new Cpu6510(this.bus, this.clock.lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
    this.bus.attachVic(this.vic);
    this.bus.attachCpu(this.cpu);
    this.bus.attachCia1(this.cia1);
    this.bus.attachCia2(this.cia2);
    this.cia1.attachLightPen(this.vic);
    this.powerOn();
  }

  get cycle(): number {
    return this.clock.cycle;
  }

  /**
   * Gives the machine its SIDs on `engine`, the exports of an instance of the SID module whose `_initialize` the host
   * has called: one 6581 at `$D400`, on a clock of `clockHz` Hz at `sampleRate` Hz, whose POTX and POTY read the
   * control ports CIA 1 selects. A run then stops with STOP_AUDIO at each audio block. Throws a RangeError, and leaves
   * the machine as it was, where the engine refuses the clock or the rate. A second call replaces the SIDs.
   */
  attachSid(engine: SidEngine, clockHz: number, sampleRate: number): void {
    const sid = new Sid(
      createBlock(SID_FOURCC, SID_VERSION, SID_SIZE),
      createBlock(SIDW_FOURCC, SIDW_VERSION, SIDW_SIZE),
      this.clock,
      engine,
      clockHz,
      sampleRate,
    );
    sid.attachPots(this.cia1, this.input);
    this.sid = sid;
    this.bus.attachSid(sid);
  }

  takeAudio(out: Float32Array): number {
    return this.sid === null ? 0 : this.sid.takeAudio(out);
  }

  /** Copies the images into the bus; throws a `RangeError` naming an image of the wrong size. */
  setRoms(roms: RomSet): void {
    this.bus.setRoms(roms.basic, roms.kernal, roms.chargen);
  }

  /**
   * Plugs VICE's debug cartridge in or out: a write to its register ends the run with STOP_DEBUG_CART and keeps the
   * byte in `debugExit` (docs/references/vice-testprogs.md). Configuration, not state: a power-on keeps it.
   */
  setDebugCartridge(on: boolean): void {
    this.bus.debugCartridge = on
      ? (value: number) => {
          this.debugExit = value;
          this.stop |= STOP_DEBUG_CART;
        }
      : null;
  }

  /**
   * The counter at 0, nothing scheduled, nothing held, RAM's pattern, every chip's power-on state, the VIC-II's of
   * docs/designs/vic-ii.md section 12, then the reset line and the CPU's first five reset cycles, with no other chip
   * stepped: cycle 0 is the read of `$FFFC`, and the VIC-II's first step is in it (docs/designs/cpu.md, D8). The
   * processor port keeps the data register `$FF` that its power-on set; only `reset()` zeroes it.
   */
  powerOn(): void {
    this.clock.powerOn();
    this.input.powerOn();
    this.bus.powerOn();
    this.vic.powerOn();
    this.cia1.powerOn();
    this.cia2.powerOn();
    this.sid?.powerOn();
    this.cpu.powerOn();
    this.debugExit = NO_DEBUG_EXIT;
    this.resetChips();
    for (let i = 0; i < RESET_CYCLES_BEFORE_VECTOR; i++) this.cpu.cycle();
  }

  /**
   * The reset line: the processor port, the SIDs, both CIAs and the CPU's reset sequence. The VIC-II takes nothing
   * from it (docs/designs/vic-ii.md section 12), and the counter and the scheduled events run through it.
   */
  reset(): void {
    // The reset line zeroes the processor port's data register; powerOn() skips this call and keeps the $FF of the
    // port's power-on, as the oracle does (docs/references/virtualc64-memory.md).
    this.bus.reset();
    this.sid?.reset();
    this.resetChips();
  }

  /**
   * The chips' part of the reset line, shared by powerOn() and reset(): the VIC-II's, both CIAs' and the CPU's
   * reset, and no stop condition.
   */
  private resetChips(): void {
    this.vic.reset();
    this.cia1.reset();
    this.cia2.reset();
    this.cpu.reset();
    this.stop = 0;
  }

  /** Writes `bytes` into RAM from `address`, bypassing the bus; throws a `RangeError` for bytes outside RAM. */
  poke(address: number, bytes: Uint8Array): void {
    if (!Number.isInteger(address) || address < 0 || address + bytes.length > MEM_RAM_SIZE) {
      throw new RangeError(`poke(${address}, ${bytes.length} bytes): outside RAM`);
    }
    this.bus.ram.set(bytes, address);
  }

  /** Runs untraced: `runPlain`. */
  run(maxCycles: number): number {
    return this.runPlain(maxCycles);
  }

  /**
   * Runs at most `maxCycles` cycles and stops after the cycle in which a stop condition arose: STOP_FRAME when the
   * VIC-II's step moved to line 0, STOP_JAM while the CPU is jammed, or a bit a handler or the debug cartridge set.
   * Returns those bits, with STOP_BUDGET when the budget is spent. `runTraced` copies this loop on purpose, with the
   * writer's call added: keep the two in step.
   */
  runPlain(maxCycles: number): number {
    checkBudget(maxCycles, 'runPlain');
    const clock = this.clock;
    const cia1 = this.cia1;
    const cia2 = this.cia2;
    const vic = this.vic;
    const cpu = this.cpu;
    const end = clock.cycle + maxCycles;
    this.stop = 0;
    while (clock.cycle < end) {
      const c = clock.cycle;
      if (c >= clock.nextDue) clock.runDue(c); // step 0
      cia1.cycle(); // step 1
      cia2.cycle();
      vic.cycle(); // step 2
      if (vic.lineCycle === 1 && vic.line === 0) this.stop |= STOP_FRAME;
      cpu.cycle(); // step 3; steps 4 and 5, the drives and the expansion port, come with their stories
      if (cpu.jammed !== 0) this.stop |= STOP_JAM;
      clock.cycle = c + 1; // step 6
      if (this.stop !== 0) break;
    }
    return clock.cycle >= end ? this.stop | STOP_BUDGET : this.stop;
  }

  /** The loop of `runPlain`, writing each cycle's line of scope `c64` to `writer` after the CPU's step. */
  runTraced(maxCycles: number, writer: C64TraceWriter): number {
    checkBudget(maxCycles, 'runTraced');
    const clock = this.clock;
    const cia1 = this.cia1;
    const cia2 = this.cia2;
    const vic = this.vic;
    const cpu = this.cpu;
    const end = clock.cycle + maxCycles;
    this.stop = 0;
    while (clock.cycle < end) {
      const c = clock.cycle;
      if (c >= clock.nextDue) clock.runDue(c);
      cia1.cycle();
      cia2.cycle();
      vic.cycle();
      if (vic.lineCycle === 1 && vic.line === 0) this.stop |= STOP_FRAME;
      cpu.cycle();
      writer.cycle(c, this);
      if (cpu.jammed !== 0) this.stop |= STOP_JAM;
      clock.cycle = c + 1;
      if (this.stop !== 0) break;
    }
    return clock.cycle >= end ? this.stop | STOP_BUDGET : this.stop;
  }

  setInput(words: Int32Array): void {
    this.input.set(words);
  }

  /** The `switch (slot)` of the design's section 3. */
  dispatch(slot: number, cycle: number): void {
    if (slot === SLOT_SID_FLUSH && this.sid !== null) {
      this.sid.catchUpEvent(cycle);
      this.stop |= STOP_AUDIO;
      return;
    }
    switch (slot) {
      case SLOT_INPUT_LATCH:
        this.input.latch();
        this.aimLightPen(cycle);
        break;
      case SLOT_LIGHT_PEN:
        this.lightPenEvent(cycle);
        break;
      // The time-of-day events run before the VIC-II steps this cycle, so cyclesToNextLine() counts from the cycle before
      // this one (ADR-1025).
      case SLOT_TOD1:
        this.cia1.todEvent(cycle, this.vic.cyclesToNextLine());
        break;
      case SLOT_TOD2:
        this.cia2.todEvent(cycle, this.vic.cyclesToNextLine());
        break;
      case SLOT_PORT_FADE6:
      case SLOT_PORT_FADE7:
        this.bus.portFade(slot);
        break;
      default:
        throw new Error(`scheduler slot ${slot} has no handler (cycle ${cycle})`);
    }
  }

  /**
   * The light pen's pulse: LP low for the one step that draws the pixel the latched I_PEN word names, then high
   * again, and the next pulse a frame later (docs/designs/emulator-design.md, section 4.3; docs/designs/vic-ii.md,
   * section 16).
   */
  private lightPenEvent(cycle: number): void {
    if ((this.vic.lpLines & LP_PEN) === 0) {
      this.vic.setLp(LP_PEN, true);
      this.clock.schedule(SLOT_LIGHT_PEN, cycle + 1);
    } else {
      this.vic.setLp(LP_PEN, false);
      this.aimLightPen(cycle);
    }
  }

  /**
   * Schedules the light pen's next pulse at the step that draws the pixel I_PEN names, or cancels it while the pen is
   * off the screen or names no pixel of the frame. While the pulse holds LP low, its end aims the next one.
   */
  private aimLightPen(cycle: number): void {
    if ((this.vic.lpLines & LP_PEN) !== 0) return;
    const word = this.input.words[INPUT_PEN]!;
    const x = word & PEN_X;
    const y = (word >> PEN_Y_SHIFT) & PEN_Y;
    if ((word & PEN_ACTIVE) === 0 || x >= this.vic.frameWidth || y >= this.vic.frameHeight) {
      this.clock.cancel(SLOT_LIGHT_PEN);
      return;
    }
    this.clock.schedule(SLOT_LIGHT_PEN, cycle + this.vic.cyclesUntil(y, Math.floor(x / PIXELS_PER_CYCLE) + 1));
  }
}
