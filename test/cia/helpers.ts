// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { Cia } from '../../packages/core/src/cia/cia.ts';
import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { IRQ_CIA1 } from '../../packages/core/src/clock/lines.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CIA1_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  SLOT_TOD1,
} from '../../packages/core/src/state/layout.ts';

export class CiaEvents implements EventHandler {
  cia: Cia | null = null;

  dispatch(slot: number): void {
    if (slot !== SLOT_TOD1) throw new Error(`unexpected event in slot ${slot}`);
    this.cia!.todTick();
  }
}

export interface CiaRig {
  cia: Cia;
  clock: Clock;
}

/** A `Clock` and a `Cia` on new blocks, with the `CIA1` FourCC, the first time-of-day slot and the IRQ line's CIA 1 bit. */
export function createCia(): CiaRig {
  const events = new CiaEvents();
  const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), events);
  const cia = new Cia(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), CIA1_FOURCC, clock, SLOT_TOD1, IRQ_CIA1, 0);
  events.cia = cia;
  return { cia, clock };
}

/** Runs the time of day's event at its due cycle and returns that cycle. */
export function todTick(rig: CiaRig): number {
  const due = rig.clock.due[SLOT_TOD1]!;
  if (due === Number.POSITIVE_INFINITY) throw new Error('the time of day has no event scheduled');
  rig.clock.cycle = due;
  rig.clock.runDue(due);
  return due;
}

/** One cycle as the loop runs it: the due events, the CIA's cycle, then `access` in the CPU's place. */
export function step<T = void>(rig: CiaRig, access?: (cia: Cia) => T): T | undefined {
  const { cia, clock } = rig;
  const c = clock.cycle;
  if (c >= clock.nextDue) clock.runDue(c);
  cia.cycle();
  const result = access?.(cia);
  clock.cycle = c + 1;
  return result;
}

/** Runs `n` steps and collects what `access` returns in each. */
export function record<T>(rig: CiaRig, n: number, access: (cia: Cia) => T): T[] {
  const results: T[] = [];
  for (let i = 0; i < n; i++) results.push(step(rig, access) as T);
  return results;
}
