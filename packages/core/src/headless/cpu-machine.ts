// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Scope `cpu` of the headless runner: the 6510 alone over 64 KB of RAM, as `docs/designs/emulator-design.md` sections
// 11.1 to 11.3 define it.

import { Clock } from '../clock/clock.ts';
import type { EventHandler } from '../clock/clock.ts';
import { IRQ_CIA1, NMI_CIA2 } from '../clock/lines.ts';
import { FlatBus } from '../cpu/bus.ts';
import { FETCH } from '../cpu/cpu-states.ts';
import { Cpu6510 } from '../cpu/cpu.ts';
import { STOP_BUDGET } from '../machine.ts';
import { createBlock } from '../state/block.ts';
import { CLK_FOURCC, CLK_SIZE, CLK_VERSION, CPU_FOURCC, CPU_SIZE, CPU_VERSION, SLOT_INJECT } from '../state/layout.ts';
import type { PreparedStart } from './start-state.ts';
import { TraceWriter } from './trace-writer.ts';
import type { TraceSink } from './trace-writer.ts';

/** The program counter stayed on one address (`"pcLoop": true`); `STOP_BUDGET` is 1 and the other `STOP_*` bits are 2 to 32. */
export const STOP_PC_LOOP = 64;

/**
 * The ANE and LXA constant of every trace comparison, in both scopes: MAGIC.oracle of docs/lookups/opcodes.ts, the
 * oracle's (ADR-1021 item 3).
 */
export const ORACLE_MAGIC = 0xee;

// The cycle of the first opcode fetch: in cycles 0 and 1, reset's vector reads, pc0 is still 0.
const FIRST_FETCH_CYCLE = 2;

function checkBudget(maxCycles: number, name: string): void {
  if (!Number.isSafeInteger(maxCycles) || maxCycles < 0)
    throw new RangeError(`${name}(${maxCycles}): not a cycle count`);
}

/** The CPU over `FlatBus` with the clock: no chip, no PLA. Its hot loops are `runPlain` and `runTraced`. */
export class CpuMachine implements EventHandler {
  readonly clock: Clock;
  readonly bus = new FlatBus();
  readonly cpu: Cpu6510;

  private readonly start: PreparedStart;
  private nextInjection = 0;
  private nextLineEvent = 0;

  constructor(start: PreparedStart) {
    this.start = start;
    this.clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), this);
    this.cpu = new Cpu6510(this.bus, this.clock.lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
  }

  /**
   * Loads the RAM and runs reset's cycles 1 to 5, untraced and uncounted, so that cycle 0 is the read of `$FFFC`
   * (`docs/designs/emulator-design.md` section 11.2; `docs/designs/cpu.md` section 6.5).
   */
  powerOn(): void {
    this.bus.ram.set(this.start.ram);
    this.clock.powerOn();
    this.nextInjection = 0;
    this.nextLineEvent = 0;
    this.cpu.aneMagic = this.cpu.lxaMagic = ORACLE_MAGIC;
    this.cpu.powerOn();
    for (let i = 0; i < 5; i++) this.cpu.cycle();
    this.scheduleNext();
  }

  private scheduleNext(): void {
    const injection = this.start.injections[this.nextInjection];
    const lineEvent = this.start.lineEvents[this.nextLineEvent];
    const at = Math.min(
      injection === undefined ? Number.POSITIVE_INFINITY : injection.cycle,
      lineEvent === undefined ? Number.POSITIVE_INFINITY : lineEvent.cycle,
    );
    if (Number.isFinite(at)) this.clock.schedule(SLOT_INJECT, at);
  }

  dispatch(slot: number, cycle: number): void {
    if (slot !== SLOT_INJECT) throw new Error(`scheduler slot ${slot} has no handler (cycle ${cycle})`);
    const { injections, lineEvents } = this.start;
    for (
      let i = injections[this.nextInjection];
      i !== undefined && i.cycle <= cycle;
      i = injections[this.nextInjection]
    ) {
      this.bus.ram.set(i.bytes, i.address);
      this.nextInjection++;
    }
    const lines = this.clock.lines;
    for (
      let e = lineEvents[this.nextLineEvent];
      e !== undefined && e.cycle <= cycle;
      e = lineEvents[this.nextLineEvent]
    ) {
      if (e.line === 'irq') lines.irqLine = e.asserted ? IRQ_CIA1 : 0;
      else lines.nmiLine = e.asserted ? NMI_CIA2 : 0;
      this.nextLineEvent++;
    }
    this.scheduleNext();
  }

  /** Runs `maxCycles` cycles untraced; returns a bitmask of `STOP_*` bits. */
  runPlain(maxCycles: number): number {
    checkBudget(maxCycles, 'runPlain');
    const clock = this.clock;
    const cpu = this.cpu;
    const end = clock.cycle + maxCycles;
    const pcLoop = this.start.pcLoop;
    let stop = 0;
    while (clock.cycle < end) {
      const c = clock.cycle;
      if (c >= clock.nextDue) clock.runDue(c);
      cpu.cycle();
      clock.cycle = c + 1;
      if (pcLoop && cpu.state === FETCH && cpu.pc === cpu.pc0 && c >= FIRST_FETCH_CYCLE) {
        stop = STOP_PC_LOOP;
        break;
      }
    }
    return clock.cycle >= end ? stop | STOP_BUDGET : stop;
  }

  /** Runs `maxCycles` cycles, writing each one to `writer`; the same loop as `runPlain`. */
  runTraced(maxCycles: number, writer: TraceWriter): number {
    checkBudget(maxCycles, 'runTraced');
    const clock = this.clock;
    const cpu = this.cpu;
    const lines = clock.lines;
    const end = clock.cycle + maxCycles;
    const pcLoop = this.start.pcLoop;
    let stop = 0;
    while (clock.cycle < end) {
      const c = clock.cycle;
      if (c >= clock.nextDue) clock.runDue(c);
      cpu.cycle();
      writer.cycle(c, cpu, lines);
      clock.cycle = c + 1;
      if (pcLoop && cpu.state === FETCH && cpu.pc === cpu.pc0 && c >= FIRST_FETCH_CYCLE) {
        stop = STOP_PC_LOOP;
        break;
      }
    }
    return clock.cycle >= end ? stop | STOP_BUDGET : stop;
  }
}

/** Runs the start state from power-on, writing its header and its trace to `sink`; returns the `STOP_*` bits. */
export function traceStart(
  start: PreparedStart,
  startSha256: string,
  sink: TraceSink,
  maxCycles: number = start.stopCycles,
): number {
  const machine = new CpuMachine(start);
  machine.powerOn();
  const writer = new TraceWriter(sink);
  writer.header(startSha256);
  const stop = machine.runTraced(maxCycles, writer);
  writer.end();
  return stop;
}
