// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { Cia1 } from '../../packages/core/src/cia/cia1.ts';
import { Cia2 } from '../../packages/core/src/cia/cia2.ts';
import { BASIC_SIZE, C64Bus, CHARGEN_SIZE, KERNAL_SIZE } from '../../packages/core/src/memory/c64-bus.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CIA1_FOURCC,
  CIA2_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  MEM_FOURCC,
  MEM_SIZE,
  MEM_VERSION,
  SLOT_TOD1,
  SLOT_TOD2,
  VIC_FOURCC,
  VIC_SIZE,
  VIC_VERSION,
} from '../../packages/core/src/state/layout.ts';
import { Vic } from '../../packages/core/src/vic/vic.ts';

export const BASIC_BYTE = 0xbb;
export const KERNAL_BYTE = 0xee;
export const CHARGEN_BYTE = 0xcc;

export class BusEvents implements EventHandler {
  bus: C64Bus | null = null;
  cia1: Cia1 | null = null;
  cia2: Cia2 | null = null;

  // The rig steps no VIC-II, so every cycle counts as a raster line's last: a due tick waits one cycle.
  dispatch(slot: number, cycle: number): void {
    if (slot === SLOT_TOD1) this.cia1!.todEvent(cycle, 1);
    else if (slot === SLOT_TOD2) this.cia2!.todEvent(cycle, 1);
    else this.bus!.portFade(slot);
  }
}

export interface BusRig {
  bus: C64Bus;
  clock: Clock;
  vic: Vic;
  cia1: Cia1;
  cia2: Cia2;
}

/**
 * A `Clock`, a `C64Bus`, a `Vic`, a `Cia1` and a `Cia2` on new blocks, with the three ROM images filled with one byte
 * each.
 */
export function createBusRig(): BusRig {
  const events = new BusEvents();
  const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), events);
  const bus = new C64Bus(createBlock(MEM_FOURCC, MEM_VERSION, MEM_SIZE), clock);
  events.bus = bus;
  const vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), clock.lines, bus);
  bus.attachVic(vic);
  const cia1 = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock);
  events.cia1 = cia1;
  bus.attachCia1(cia1);
  const cia2 = new Cia2(createBlock(CIA2_FOURCC, CIA_VERSION, CIA_SIZE), clock, bus);
  events.cia2 = cia2;
  bus.attachCia2(cia2);
  bus.setRoms(
    new Uint8Array(BASIC_SIZE).fill(BASIC_BYTE),
    new Uint8Array(KERNAL_SIZE).fill(KERNAL_BYTE),
    new Uint8Array(CHARGEN_SIZE).fill(CHARGEN_BYTE),
  );
  return { bus, clock, vic, cia1, cia2 };
}

/** Puts the bus in one of the 32 configurations: the port's three low bits and the cartridge lines. */
export function setConfig(bus: C64Bus, config: number): void {
  bus.write(0x0000, 0x07);
  bus.write(0x0001, config & 7);
  bus.setCartridgeLines((config >> 3) & 1, (config >> 4) & 1);
}
