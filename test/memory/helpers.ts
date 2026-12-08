// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { BASIC_SIZE, C64Bus, CHARGEN_SIZE, KERNAL_SIZE } from '../../packages/core/src/memory/c64-bus.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  MEM_FOURCC,
  MEM_SIZE,
  MEM_VERSION,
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

  dispatch(slot: number): void {
    throw new Error(`scheduler slot ${slot} has no handler`);
  }
}

export interface BusRig {
  bus: C64Bus;
  clock: Clock;
  vic: Vic;
}

/** A `Clock`, a `C64Bus` and a `Vic` on new blocks, with the three ROM images filled with one byte each. */
export function createBusRig(): BusRig {
  const events = new BusEvents();
  const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), events);
  const bus = new C64Bus(createBlock(MEM_FOURCC, MEM_VERSION, MEM_SIZE), clock);
  events.bus = bus;
  const vic = new Vic(createBlock(VIC_FOURCC, VIC_VERSION, VIC_SIZE), clock.lines, bus);
  bus.attachVic(vic);
  bus.setRoms(
    new Uint8Array(BASIC_SIZE).fill(BASIC_BYTE),
    new Uint8Array(KERNAL_SIZE).fill(KERNAL_BYTE),
    new Uint8Array(CHARGEN_SIZE).fill(CHARGEN_BYTE),
  );
  return { bus, clock, vic };
}

/** Puts the bus in one of the 32 configurations: the port's three low bits and the cartridge lines. */
export function setConfig(bus: C64Bus, config: number): void {
  bus.write(0x0000, 0x07);
  bus.write(0x0001, config & 7);
  bus.setCartridgeLines((config >> 3) & 1, (config >> 4) & 1);
}
