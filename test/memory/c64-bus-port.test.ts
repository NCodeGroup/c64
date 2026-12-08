// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { PORT_FADE_CYCLES } from '../../packages/core/src/memory/c64-bus.ts';
import { MEM_PORT_CHARGE, SLOT_PORT_FADE6, SLOT_PORT_FADE7 } from '../../packages/core/src/state/layout.ts';
import { BASIC_BYTE, type BusRig, createBusRig, KERNAL_BYTE } from './helpers.ts';

const RAM_BYTE = 0x11;

/** A rig whose bits 6 and 7 are charged at cycle 1000: both turned from outputs at 1 to inputs. */
function charged(): BusRig {
  const rig = createBusRig();
  rig.bus.write(0x0000, 0xef);
  rig.bus.write(0x0001, 0xff);
  rig.clock.cycle = 1000;
  rig.bus.write(0x0000, 0x2f);
  return rig;
}

describe('the processor port', () => {
  it('reads $00 and $17 after power-on, with the data register at $FF', () => {
    const { bus } = createBusRig();
    expect(bus.read(0x0000)).toBe(0x00);
    expect(bus.read(0x0001)).toBe(0x17);
    expect(bus.data).toBe(0xff);
    expect(bus.read(0xa000)).toBe(BASIC_BYTE);
  });

  it('clears both registers on reset and keeps the RAM', () => {
    const { bus } = createBusRig();
    const ram = bus.ram;
    bus.write(0x0000, 0x2f);
    bus.write(0x0001, 0x30);
    ram[0xa000] = RAM_BYTE;
    expect(bus.read(0xa000)).toBe(RAM_BYTE);
    bus.reset();
    expect(bus.read(0x0000)).toBe(0x00);
    expect(bus.read(0x0001)).toBe(0x17);
    expect(bus.data).toBe(0x00);
    expect(bus.read(0xa000)).toBe(BASIC_BYTE);
    expect(ram[0xa000]).toBe(RAM_BYTE);
  });

  it('reads outputs from the data register and inputs from their lines', () => {
    const { bus } = createBusRig();
    bus.write(0x0000, 0x2f);
    bus.write(0x0001, 0x37);
    expect(bus.read(0x0000)).toBe(0x2f);
    expect(bus.read(0x0001)).toBe(0x37);
    bus.write(0x0001, 0x00);
    expect(bus.read(0x0001)).toBe(0x10);
  });

  it('writes the VIC-II last phi1 byte into the RAM under $00 and $01', () => {
    const { bus, vic } = createBusRig();
    vic.lastPhi1 = 0x5a;
    bus.write(0x0000, 0x2f);
    expect(bus.ram[0]).toBe(0x5a);
    vic.lastPhi1 = 0xa5;
    bus.write(0x0001, 0x37);
    expect(bus.ram[1]).toBe(0xa5);
    expect([bus.read(0), bus.read(1)]).toEqual([0x2f, 0x37]);
  });

  it('banks from the next access', () => {
    const { bus } = createBusRig();
    bus.ram.fill(RAM_BYTE);
    bus.write(0x0000, 0x2f);
    bus.write(0x0001, 0x37);
    expect([bus.read(0xa000), bus.read(0xe000), bus.read(0xd020)]).toEqual([BASIC_BYTE, KERNAL_BYTE, 0xf0]);
    bus.write(0x0001, 0x35);
    expect([bus.read(0xa000), bus.read(0xe000), bus.read(0xd020)]).toEqual([RAM_BYTE, RAM_BYTE, 0xf0]);
    bus.write(0x0001, 0x34);
    expect([bus.read(0xa000), bus.read(0xe000), bus.read(0xd020)]).toEqual([RAM_BYTE, RAM_BYTE, RAM_BYTE]);
  });

  it('holds a charged bit 6 and 7 for PORT_FADE_CYCLES, then reads 0', () => {
    const { bus, clock } = charged();
    expect(PORT_FADE_CYCLES).toBe(350000);
    expect(bus.read(1) & 0xc0).toBe(0xc0);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(1000 + PORT_FADE_CYCLES);
    expect(clock.due[SLOT_PORT_FADE7]).toBe(1000 + PORT_FADE_CYCLES);
    clock.runDue(1000 + PORT_FADE_CYCLES - 1);
    expect(bus.read(1) & 0xc0).toBe(0xc0);
    clock.runDue(1000 + PORT_FADE_CYCLES);
    expect(bus.read(1) & 0xc0).toBe(0x00);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(Number.POSITIVE_INFINITY);
  });

  it('charges nothing when a bit goes from output at 0 to input', () => {
    const { bus, clock } = createBusRig();
    bus.write(0x0000, 0xef);
    bus.write(0x0001, 0x37);
    bus.write(0x0000, 0x2f);
    expect(bus.read(1) & 0xc0).toBe(0);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(Number.POSITIVE_INFINITY);
    expect(clock.due[SLOT_PORT_FADE7]).toBe(Number.POSITIVE_INFINITY);
  });

  it('cancels one bit and reschedules it on its own', () => {
    const { bus, clock } = charged();
    clock.cycle = 2000;
    bus.write(0x0000, 0x6f);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(Number.POSITIVE_INFINITY);
    expect(clock.due[SLOT_PORT_FADE7]).toBe(1000 + PORT_FADE_CYCLES);
    expect(bus.charge).toBe(0x80);
    clock.cycle = 5000;
    bus.write(0x0000, 0x2f);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(5000 + PORT_FADE_CYCLES);
    expect(bus.read(1) & 0xc0).toBe(0xc0);
    bus.write(0x0000, 0xef);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(Number.POSITIVE_INFINITY);
    expect(clock.due[SLOT_PORT_FADE7]).toBe(Number.POSITIVE_INFINITY);
    expect(bus.charge).toBe(0);
  });

  it('keeps bit 3 charged with no fade', () => {
    const { bus, clock } = createBusRig();
    bus.write(0x0000, 0x2f);
    bus.write(0x0001, 0x0f);
    bus.write(0x0000, 0x27);
    expect(bus.read(1) & 0x08).toBe(0x08);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(Number.POSITIVE_INFINITY);
    clock.runDue(10 * PORT_FADE_CYCLES);
    expect(bus.read(1) & 0x08).toBe(0x08);
  });

  it('clears the charge and both events on reset', () => {
    const { bus, clock } = charged();
    bus.reset();
    expect(bus.read(1)).toBe(0x17);
    expect(clock.due[SLOT_PORT_FADE6]).toBe(Number.POSITIVE_INFINITY);
    expect(clock.due[SLOT_PORT_FADE7]).toBe(Number.POSITIVE_INFINITY);
  });

  it('flushes the charge into the block', () => {
    const { bus } = charged();
    bus.flush();
    expect(new Uint8Array(bus.block)[MEM_PORT_CHARGE]).toBe(0xc0);
  });
});
