// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Scope `c64` of the headless runner: the whole machine on the ROMs a start state names, with its injections and its
// events applied in the cycle they name, as `docs/designs/emulator-design.md` sections 11.1 to 11.3 define it.

import { INPUT_KEYS_HI, INPUT_KEYS_LO } from '../input/input.ts';
import { PIXELS_PER_CYCLE } from '../lookups/vic-cycles.ts';
import { C64Machine } from '../machine.ts';
import type { RomSet } from '../machine.ts';
import { INP_WORD_COUNT, SLOT_INJECT, SLOT_INPUT_LATCH } from '../state/layout.ts';
import { frameText } from './c64-frame.ts';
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
        this.writer.resetSequence();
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
  const { writer, machine } = openTrace(start, roms, sink);
  writer.header(startSha256);
  const stop = machine.runTo(cycles);
  writer.end();
  return stop;
}

// The trace writer of a run and the machine that writes to it, before the header is written.
function openTrace(
  start: PreparedC64Start,
  roms: RomSet,
  sink: TraceSink,
): { writer: C64TraceWriter; machine: HeadlessC64 } {
  const writer = new C64TraceWriter(sink);
  return { writer, machine: new HeadlessC64(start, roms, writer) };
}

/** The error of a frame asked of a run that stops before its first frame's last cycle. */
export const NO_FRAME = 'the run ends before its first frame is complete';

/**
 * Runs the start state as `traceC64Start` does, to its stop, and also returns the last frame complete at the stop as
 * `frameText` writes it: the frame as it stands after the last cycle of the last whole frame the run holds.
 */
export function traceC64StartFrame(
  start: PreparedC64Start,
  roms: RomSet,
  startSha256: string,
  sink: TraceSink,
): { stop: number; frame: string } {
  const { writer, machine } = openTrace(start, roms, sink);
  const frameCycles = (machine.vic.frameWidth / PIXELS_PER_CYCLE) * machine.vic.frameHeight;
  const boundary = start.stopCycles - (start.stopCycles % frameCycles);
  if (boundary === 0) throw new Error(NO_FRAME);
  writer.header(startSha256);
  let stop = machine.runTo(boundary);
  const frame = frameText(machine.vic);
  if (boundary < start.stopCycles) stop = machine.runTo(start.stopCycles);
  writer.end();
  return { stop, frame };
}
