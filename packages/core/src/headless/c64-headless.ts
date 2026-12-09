// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Scope `c64` of the headless runner: the whole machine on the ROMs a start state names, with its injections and its
// events applied in the cycle they name, as `docs/designs/emulator-design.md` sections 11.1 to 11.3 define it.

import { RESET_CYCLES_BEFORE_VECTOR } from '../cpu/cpu-states.ts';
import { INPUT_KEYS_HI, INPUT_KEYS_LO } from '../input/input.ts';
import { C64Machine } from '../machine.ts';
import type { RomSet } from '../machine.ts';
import { INP_WORD_COUNT, SLOT_INJECT, SLOT_INPUT_LATCH } from '../state/layout.ts';
import type { PreparedC64Start } from './c64-start-state.ts';
import { C64TraceWriter } from './c64-trace-writer.ts';
import { ORACLE_MAGIC } from './cpu-machine.ts';
import type { TraceSink } from './trace-writer.ts';

/** The whole machine with a start state's RAM, injections and events, tracing every cycle it runs to `writer`. */
export class HeadlessC64 extends C64Machine {
  private readonly start: PreparedC64Start;
  private readonly writer: C64TraceWriter;
  private nextInjection = 0;
  private nextEvent = 0;

  constructor(start: PreparedC64Start, roms: RomSet, writer: C64TraceWriter) {
    super();
    this.start = start;
    this.writer = writer;
    this.setRoms(roms);
    this.cpu.aneMagic = this.cpu.lxaMagic = ORACLE_MAGIC;
    this.powerOn();
    if (start.ram !== null) this.bus.ram.set(start.ram);
    this.scheduleNext();
  }

  private scheduleNext(): void {
    const injection = this.start.injections[this.nextInjection];
    const event = this.start.events[this.nextEvent];
    const at = Math.min(
      injection === undefined ? Number.POSITIVE_INFINITY : injection.cycle,
      event === undefined ? Number.POSITIVE_INFINITY : event.cycle,
    );
    if (Number.isFinite(at)) this.clock.schedule(SLOT_INJECT, at);
  }

  override dispatch(slot: number, cycle: number): void {
    if (slot !== SLOT_INJECT) {
      super.dispatch(slot, cycle);
      return;
    }
    const { injections, events } = this.start;
    for (
      let i = injections[this.nextInjection];
      i !== undefined && i.cycle <= cycle;
      i = injections[this.nextInjection]
    ) {
      this.bus.ram.set(i.bytes, i.address);
      this.nextInjection++;
    }
    for (let e = events[this.nextEvent]; e !== undefined && e.cycle <= cycle; e = events[this.nextEvent]) {
      if (e.type === 'keys') {
        const words = new Int32Array(INP_WORD_COUNT);
        words[INPUT_KEYS_LO] = e.lo;
        words[INPUT_KEYS_HI] = e.hi;
        this.setInput(words);
        // The latch's slot is below the injection's, so it would run in the next cycle: latch now, before any chip steps.
        this.clock.cancel(SLOT_INPUT_LATCH);
        super.dispatch(SLOT_INPUT_LATCH, cycle);
      } else {
        this.reset();
        this.writer.resetSequence(cycle + RESET_CYCLES_BEFORE_VECTOR);
      }
      this.nextEvent++;
    }
    this.scheduleNext();
  }

  /** Runs, tracing, until the cycle counter is `cycles`; returns the last run's `STOP_*` bits. */
  runTo(cycles: number): number {
    let stop = 0;
    // `runTraced` returns at every frame and in every jammed cycle.
    while (this.cycle < cycles) stop = this.runTraced(cycles - this.cycle, this.writer);
    return stop;
  }
}

/** Runs the start state from power-on, writing its header and its trace to `sink`; returns the last `STOP_*` bits. */
export function traceC64Start(
  start: PreparedC64Start,
  roms: RomSet,
  startSha256: string,
  sink: TraceSink,
  cycles: number = start.stopCycles,
): number {
  const writer = new C64TraceWriter(sink);
  writer.header(startSha256);
  const machine = new HeadlessC64(start, roms, writer);
  const stop = machine.runTo(cycles);
  writer.end();
  return stop;
}
