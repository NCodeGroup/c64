// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import type { SidEngine } from '../../packages/core/src/sid/engine.ts';
import { Sid } from '../../packages/core/src/sid/sid.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  SID_FOURCC,
  SID_SIZE,
  SID_VERSION,
  SIDW_FOURCC,
  SIDW_SIZE,
  SIDW_VERSION,
  SLOT_SID_FLUSH,
} from '../../packages/core/src/state/layout.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { StandInEngine } from './stand-in-engine.ts';

/** The cycles of an audio block on the PAL clock at 48,000 Hz. */
export const BLOCK_48000 = 2627;

/** The rig's scheduler events: slot `SID_FLUSH` goes to the SIDs, as the machine sends it. */
export class SidEvents implements EventHandler {
  sid: Sid | null = null;
  readonly fired: number[][] = [];

  dispatch(slot: number, cycle: number): void {
    this.fired.push([slot, cycle]);
    if (slot === SLOT_SID_FLUSH) this.sid!.catchUpEvent(cycle);
  }
}

export interface SidRig {
  clock: Clock;
  events: SidEvents;
  engine: StandInEngine;
  sid: Sid;
}

/** A clock at cycle 0 on a new block. */
export function createClock(events: SidEvents = new SidEvents()): Clock {
  return new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), events);
}

/** New SIDs on new blocks, on `clock` and `engine`, the stand-in or an instance of the module. */
export function createSid(clock: Clock, engine: SidEngine, clockHz = PAL_PHI2_HZ, sampleRate = 48000): Sid {
  return new Sid(
    createBlock(SID_FOURCC, SID_VERSION, SID_SIZE),
    createBlock(SIDW_FOURCC, SIDW_VERSION, SIDW_SIZE),
    clock,
    engine,
    clockHz,
    sampleRate,
  );
}

/** A clock, a stand-in engine and the SIDs on them, on the PAL clock at 48,000 Hz. */
export function createSidRig(): SidRig {
  const events = new SidEvents();
  const clock = createClock(events);
  const engine = new StandInEngine();
  const sid = createSid(clock, engine);
  events.sid = sid;
  return { clock, events, engine, sid };
}

/** Moves the clock to `cycle` and runs the events due in it, as the machine's loop does before the chips step. */
export function fireAt(rig: SidRig, cycle: number): void {
  rig.clock.cycle = cycle;
  rig.clock.runDue(cycle);
}
