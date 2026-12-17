// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BANK_MAP,
  bankConfig,
  MT_BASIC,
  MT_CHAR,
  MT_IO,
  MT_KERNAL,
  MT_NONE,
  MT_PORT,
  MT_RAM,
  MT_ROMH,
  MT_ROML,
} from '../../packages/core/src/memory/bank-map.ts';
import { DEBUG_CART_ADDRESS, PORT_FLOATING } from '../../packages/core/src/memory/c64-bus.ts';
import type { SidRegisters } from '../../packages/core/src/sid/engine.ts';
import {
  BLOCK_VERSION,
  MEM_COLOR_RAM,
  MEM_EXROM,
  MEM_GAME,
  MEM_PORT_CHARGE,
  MEM_PORT_DATA,
  MEM_PORT_DIRECTION,
  MEM_RAM,
  MEM_VIC_BANK,
} from '../../packages/core/src/state/layout.ts';
import { BASIC_BYTE, CHARGEN_BYTE, createBusRig, KERNAL_BYTE, setConfig } from './helpers.ts';

const RAM_BYTE = 0x11;
const OPEN_BYTE = 0x5a;
const PROBE = 0x020;

function expectedByte(type: number): number {
  switch (type) {
    case MT_RAM:
    case MT_PORT:
      return RAM_BYTE;
    case MT_BASIC:
      return BASIC_BYTE;
    case MT_CHAR:
      return CHARGEN_BYTE;
    case MT_KERNAL:
      return KERNAL_BYTE;
    case MT_IO:
      return 0xf0;
    case MT_ROML:
    case MT_ROMH:
      return 0;
    default:
      return OPEN_BYTE;
  }
}

/** A SID that answers a read of register r with $80 + r and records each call. */
class FakeSid implements SidRegisters {
  readonly reads: number[][] = [];
  readonly writes: number[][] = [];

  read(index: number, register: number): number {
    this.reads.push([index, register]);
    return 0x80 + register;
  }

  write(index: number, register: number, value: number): void {
    this.writes.push([index, register, value]);
  }
}

describe('C64Bus', () => {
  it('reads what the PLA selects in all 32 configurations', () => {
    const { bus, vic } = createBusRig();
    vic.lastPhi1 = OPEN_BYTE;
    const mismatches: string[] = [];
    for (let config = 0; config < 32; config++) {
      setConfig(bus, config);
      expect(bankConfig(bus.direction, bus.data, bus.game, bus.exrom)).toBe(config);
      bus.ram.fill(RAM_BYTE);
      for (let page = 0; page < 16; page++) {
        const expected = expectedByte(BANK_MAP[(config << 4) | page]!);
        const got = bus.read((page << 12) | PROBE);
        if (got !== expected) mismatches.push(`config ${config} page ${page}: ${got} != ${expected}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('writes what the PLA selects in all 32 configurations', () => {
    const { bus } = createBusRig();
    const mismatches: string[] = [];
    for (let config = 0; config < 32; config++) {
      setConfig(bus, config);
      bus.ram.fill(RAM_BYTE);
      for (let page = 0; page < 16; page++) {
        const type = BANK_MAP[(config << 4) | page]!;
        const address = (page << 12) | PROBE;
        bus.write(address, 0x77);
        const ultimaxRom = (type === MT_ROML || type === MT_ROMH) && config >= 16 && config < 24;
        const kept = type === MT_IO || type === MT_NONE || ultimaxRom;
        const expected = kept ? RAM_BYTE : 0x77;
        if (bus.ram[address] !== expected) mismatches.push(`config ${config} page ${page}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('repeats the VIC-II registers every 64 bytes through $D000-$D3FF', () => {
    const { bus, vic } = createBusRig();
    bus.write(0xd3e0, 0x05);
    expect(vic.read(0x20)).toBe(0xf5);
    expect(bus.read(0xd020)).toBe(0xf5);
    expect(bus.read(0xd060)).toBe(0xf5);
    expect(bus.read(0xd3e0)).toBe(0xf5);
  });

  it('keeps four bits of colour RAM and reads the open bus in the upper four', () => {
    const { bus, vic } = createBusRig();
    vic.lastPhi1 = OPEN_BYTE;
    bus.write(0xd800, 0xab);
    expect(bus.colorRam[0]).toBe(0x0b);
    expect(bus.read(0xd800)).toBe(0x5b);
    bus.write(0xdbff, 0x03);
    expect(bus.colorRam[0x3ff]).toBe(0x03);
    expect(bus.read(0xdbff)).toBe(0x53);
  });

  it('reads lastPhi1 and ignores writes where nothing is wired yet', () => {
    const { bus, vic } = createBusRig();
    vic.lastPhi1 = 0xa5;
    for (const address of [0xd400, 0xd7ff, 0xde00, 0xdfff]) {
      bus.ram[address] = RAM_BYTE;
      bus.write(address, 0x77);
      expect(bus.ram[address]).toBe(RAM_BYTE);
      expect(bus.read(address)).toBe(0xa5);
    }
  });

  it('maps CIA 1 into $DC00-$DCFF, its registers repeating every 16 bytes', () => {
    const { bus, cia1 } = createBusRig();
    bus.ram[0xdc03] = RAM_BYTE;
    bus.write(0xdc03, 0x5a);
    expect(cia1.ddrb).toBe(0x5a);
    expect(bus.ram[0xdc03]).toBe(RAM_BYTE);
    expect(bus.read(0xdc03)).toBe(0x5a);
    expect(bus.read(0xdc13)).toBe(0x5a);
    expect(bus.read(0xdcf3)).toBe(0x5a);
    bus.write(0xdcf4, 0x21);
    expect(cia1.latchA).toBe(0xff21);
  });

  it('maps CIA 2 into $DD00-$DDFF, its registers repeating every 16 bytes', () => {
    const { bus, cia2 } = createBusRig();
    bus.ram[0xdd03] = RAM_BYTE;
    bus.write(0xdd03, 0x5a);
    expect(cia2.ddrb).toBe(0x5a);
    expect(bus.ram[0xdd03]).toBe(RAM_BYTE);
    expect(bus.read(0xdd03)).toBe(0x5a);
    expect(bus.read(0xdd13)).toBe(0x5a);
    expect(bus.read(0xddf3)).toBe(0x5a);
    bus.write(0xddf4, 0x21);
    expect(cia2.latchA).toBe(0xff21);
  });

  it("switches the VIC-II's bank from its next first-phase access on a write to $DD00 or $DD02", () => {
    const { bus, vic, cia2 } = createBusRig();
    for (let i = 0; i < 0x10000; i++) bus.ram[i] = 0x40 | (i >>> 14);
    vic.cycle();
    expect(vic.lastPhi1).toBe(0x40);
    bus.write(0xdd02, 0x03);
    expect(bus.vicBank).toBe(0);
    vic.cycle();
    expect(vic.lastPhi1).toBe(0x43);
    bus.write(0xdd00, 0x02);
    expect(bus.vicBank).toBe(2);
    vic.cycle();
    expect(vic.lastPhi1).toBe(0x41);
    cia2.reset();
    expect(bus.vicBank).toBe(3);
    vic.cycle();
    expect(vic.lastPhi1).toBe(0x40);
  });

  it('reads lastPhi1 at the open addresses of Ultimax', () => {
    const { bus, vic } = createBusRig();
    bus.setCartridgeLines(0, 1);
    vic.lastPhi1 = 0x3c;
    expect(bus.read(0x2000)).toBe(0x3c);
    expect(bus.read(0xc000)).toBe(0x3c);
    vic.lastPhi1 = 0xc3;
    expect(bus.read(0x7fff)).toBe(0xc3);
  });

  it('gives the VIC-II its 16 KB bank, with the character ROM in banks 0 and 2', () => {
    const { bus } = createBusRig();
    for (let i = 0; i < 0x10000; i++) bus.ram[i] = i >>> 8;
    for (let bits = 0; bits < 4; bits++) {
      bus.setVicBank(bits);
      expect(bus.vicBank).toBe(bits);
      const base = (3 - bits) * 0x4000;
      expect(bus.vicRead(0x0000)).toBe((base >>> 8) & 0xff);
      expect(bus.vicRead(0x2abc)).toBe(((base + 0x2abc) >>> 8) & 0xff);
      expect(bus.vicRead(0x3fff)).toBe(((base + 0x3fff) >>> 8) & 0xff);
      const charRom = bits === 3 || bits === 1;
      expect(bus.vicRead(0x1234)).toBe(charRom ? CHARGEN_BYTE : ((base + 0x1234) >>> 8) & 0xff);
      expect(bus.vicRead(0x4005)).toBe(bus.vicRead(0x0005));
    }
  });

  it('gives the VIC-II no character ROM in Ultimax', () => {
    const { bus } = createBusRig();
    for (let i = 0; i < 0x10000; i++) bus.ram[i] = i >>> 8;
    bus.setCartridgeLines(0, 1);
    bus.setVicBank(3);
    expect(bus.vicRead(0x1234)).toBe(0x12);
    expect(bus.vicRead(0x2000)).toBe(0x20);
    expect(bus.vicRead(0x3456)).toBe(0);
    bus.setVicBank(0);
    expect(bus.vicRead(0x1234)).toBe(0xd2);
    expect(bus.vicRead(0x3456)).toBe(0);
  });

  it('says the character ROM is at $1000 to $1FFF of banks 0 and 2', () => {
    const { bus } = createBusRig();
    const found: [number, number][] = [];
    for (let bits = 0; bits < 4; bits++) {
      bus.setVicBank(bits);
      for (const address of [0x0fff, 0x1000, 0x1abc, 0x1fff, 0x2000, 0x5abc]) {
        if (bus.isCharRom(address)) found.push([(3 - bits) * 0x4000, address]);
      }
    }
    expect(found).toEqual([
      [0x8000, 0x1000],
      [0x8000, 0x1abc],
      [0x8000, 0x1fff],
      [0x8000, 0x5abc],
      [0x0000, 0x1000],
      [0x0000, 0x1abc],
      [0x0000, 0x1fff],
      [0x0000, 0x5abc],
    ]);
  });

  it('says the character ROM is at $1000 to $1FFF in Ultimax too, as the oracle does', () => {
    const { bus } = createBusRig();
    bus.setCartridgeLines(0, 1);
    bus.setVicBank(3);
    expect([bus.isCharRom(0x1234), bus.isCharRom(0x2345)]).toEqual([true, false]);
  });

  it("gives the VIC-II colour RAM's four bits at a 10-bit address", () => {
    const { bus } = createBusRig();
    bus.colorRam[0x123] = 0xa7;
    bus.colorRam[0x3ff] = 0x3c;
    expect(bus.vicColor(0x123)).toBe(0x07);
    expect(bus.vicColor(0x3d23)).toBe(0x07);
    expect(bus.vicColor(0x3ff)).toBe(0x0c);
  });

  it("reads the low four bits of RAM at the CPU's program counter, under the KERNAL too", () => {
    const { bus } = createBusRig();
    const cpu = { pc: 0x1234 };
    bus.attachCpu(cpu);
    bus.ram[0x1234] = 0xb5;
    expect(bus.opcodeNibble()).toBe(0x05);
    cpu.pc = 0xe000;
    bus.ram[0xe000] = 0x3c;
    expect(bus.read(0xe000)).toBe(KERNAL_BYTE);
    expect(bus.opcodeNibble()).toBe(0x0c);
  });

  it('says so when opcodeNibble runs before attachCpu', () => {
    const { bus } = createBusRig();
    expect(() => bus.opcodeNibble()).toThrow('attachCpu');
  });

  it('holds the ROM images where the oracle does', () => {
    const { bus } = createBusRig();
    expect(bus.rom[0xa000]).toBe(BASIC_BYTE);
    expect(bus.rom[0xbfff]).toBe(BASIC_BYTE);
    expect(bus.rom[0xd000]).toBe(CHARGEN_BYTE);
    expect(bus.rom[0xdfff]).toBe(CHARGEN_BYTE);
    expect(bus.rom[0xe000]).toBe(KERNAL_BYTE);
    expect(bus.rom[0xffff]).toBe(KERNAL_BYTE);
    expect(bus.rom[0x9fff]).toBe(0);
    expect(bus.rom[0xc000]).toBe(0);
  });

  it('refuses a ROM image of the wrong size', () => {
    const { bus } = createBusRig();
    const bad = new Uint8Array(100);
    const basic = new Uint8Array(0x2000);
    const kernal = new Uint8Array(0x2000);
    const chargen = new Uint8Array(0x1000);
    expect(() => bus.setRoms(bad, kernal, chargen)).toThrow(/BASIC image is 100 bytes/);
    expect(() => bus.setRoms(basic, bad, chargen)).toThrow(/KERNAL image is 100 bytes/);
    expect(() => bus.setRoms(basic, kernal, bad)).toThrow(/character ROM image is 100 bytes/);
    expect(() => bus.setRoms(basic, kernal, bad)).toThrow(RangeError);
  });

  it('fills RAM with the power-on pattern', () => {
    const { bus } = createBusRig();
    expect(bus.ramPattern).toBe('vice');
    const start = [0, 0, 0xff, 0xff, 0xff, 0xff, 0, 0];
    const inverse = start.map((b) => b ^ 0xff);
    expect(Array.from(bus.ram.subarray(0x0000, 0x0008))).toEqual(start);
    expect(Array.from(bus.ram.subarray(0x4000, 0x4008))).toEqual(inverse);
    expect(Array.from(bus.ram.subarray(0x8000, 0x8008))).toEqual(start);
    expect(Array.from(bus.ram.subarray(0xfff8, 0x10000))).toEqual(inverse);
    bus.ramPattern = 'ccs';
    bus.powerOn();
    expect([0, 0x3f, 0x40, 0x7f, 0x80].map((i) => bus.ram[i])).toEqual([0xff, 0xff, 0, 0, 0xff]);
    bus.ramPattern = 'zeroes';
    bus.powerOn();
    expect(bus.ram.every((b) => b === 0)).toBe(true);
    bus.ramPattern = 'ones';
    bus.powerOn();
    expect(bus.ram.every((b) => b === 0xff)).toBe(true);
    bus.ramPattern = 'bogus' as never;
    expect(() => bus.powerOn()).toThrow(RangeError);
  });

  it('fills colour RAM with the oracle generator', () => {
    const { bus } = createBusRig();
    const expected = [0x5f, 0x32, 0xe9, 0x34, 0x03, 0x86, 0x2d, 0xa8];
    expect(Array.from(bus.colorRam.subarray(0, 8))).toEqual(expected);
    bus.colorRam.fill(0);
    bus.ramPattern = 'zeroes';
    bus.powerOn();
    expect(Array.from(bus.colorRam.subarray(0, 8))).toEqual(expected);
  });

  it('keeps RAM and colour RAM in the block', () => {
    const { bus } = createBusRig();
    const bytes = new Uint8Array(bus.block);
    bus.write(0x1234, 0x56);
    expect(bytes[MEM_RAM + 0x1234]).toBe(0x56);
    bus.write(0xd805, 0x07);
    expect(bytes[MEM_COLOR_RAM + 5]).toBe(0x07);
  });

  it('flushes and adopts the port, the cartridge lines and the VIC-II bank', () => {
    const { bus } = createBusRig();
    const bytes = new Uint8Array(bus.block);
    bus.write(0x0000, 0x2f);
    bus.write(0x0001, 0x35);
    bus.setCartridgeLines(0, 0);
    bus.setVicBank(1);
    bus.flush();
    expect([bytes[MEM_PORT_DIRECTION], bytes[MEM_PORT_DATA], bytes[MEM_PORT_CHARGE]]).toEqual([0x2f, 0x35, 0]);
    expect([bytes[MEM_GAME], bytes[MEM_EXROM], bytes[MEM_VIC_BANK]]).toEqual([0, 0, 1]);
    bus.write(0x0000, 0);
    bus.setCartridgeLines(1, 1);
    bus.setVicBank(3);
    bus.adopt();
    expect([bus.direction, bus.data, bus.game, bus.exrom, bus.vicBank]).toEqual([0x2f, 0x35, 0, 0, 1]);
    bus.ram[0xa000] = RAM_BYTE;
    expect(bus.read(0xa000)).toBe(RAM_BYTE);
    expect(bus.vicRead(0x1000)).toBe(CHARGEN_BYTE);
  });

  it('masks each field to its width when it adopts', () => {
    const { bus } = createBusRig();
    const bytes = new Uint8Array(bus.block);
    bytes[MEM_PORT_CHARGE] = 0xff;
    bytes[MEM_GAME] = 0xfe;
    bytes[MEM_EXROM] = 0xff;
    bytes[MEM_VIC_BANK] = 0xfe;
    bus.adopt();
    expect([bus.charge, bus.game, bus.exrom, bus.vicBank]).toEqual([PORT_FLOATING, 0, 1, 2]);
  });

  it('refuses to adopt a block of another layout version', () => {
    const { bus } = createBusRig();
    new Uint16Array(bus.block, 0, 8)[BLOCK_VERSION / 2] = 2;
    expect(() => bus.adopt()).toThrow(/layout version 2/);
  });

  it('hands the debug cartridge each byte written to $D7FF while I/O is mapped, and no other write', () => {
    const { bus } = createBusRig();
    const written: number[] = [];
    bus.write(DEBUG_CART_ADDRESS, 0x11);
    bus.debugCartridge = (value) => written.push(value);
    bus.write(DEBUG_CART_ADDRESS, 0x00);
    bus.write(DEBUG_CART_ADDRESS, 0x1ff);
    bus.write(0xd7fe, 0x22);
    setConfig(bus, 0x18);
    bus.write(DEBUG_CART_ADDRESS, 0x33);
    expect(written).toEqual([0x00, 0xff]);
    expect(bus.ram[DEBUG_CART_ADDRESS]).toBe(0x33);
  });

  it("reads SID 0's register for each address of $D400-$D7FF, its 32 registers mirrored", () => {
    const { bus } = createBusRig();
    const sid = new FakeSid();
    bus.attachSid(sid);
    expect([0xd400, 0xd41b, 0xd43c, 0xd5e0, 0xd7ff].map((address) => bus.read(address))).toEqual([
      0x80, 0x9b, 0x9c, 0x80, 0x9f,
    ]);
    expect(sid.reads).toEqual([
      [0, 0x00],
      [0, 0x1b],
      [0, 0x1c],
      [0, 0x00],
      [0, 0x1f],
    ]);
  });

  it("writes SID 0's register for each address of $D400-$D7FF and leaves the RAM below", () => {
    const { bus } = createBusRig();
    const sid = new FakeSid();
    bus.attachSid(sid);
    bus.ram[0xd418] = RAM_BYTE;
    bus.write(0xd418, 0x0f);
    bus.write(0xd7e4, 0x21);
    expect(sid.writes).toEqual([
      [0, 0x18, 0x0f],
      [0, 0x04, 0x21],
    ]);
    expect(bus.ram[0xd418]).toBe(RAM_BYTE);
  });

  it('gives a write to $D7FF to the debug cartridge and to the SID', () => {
    const { bus } = createBusRig();
    const sid = new FakeSid();
    bus.attachSid(sid);
    const written: number[] = [];
    bus.debugCartridge = (value) => written.push(value);
    bus.write(DEBUG_CART_ADDRESS, 0x2a);
    expect([written, sid.writes]).toEqual([[0x2a], [[0, 0x1f, 0x2a]]]);
  });

  it('keeps the SID off the pages of its neighbours and off I/O 1 and I/O 2', () => {
    const { bus, vic } = createBusRig();
    const sid = new FakeSid();
    bus.attachSid(sid);
    vic.lastPhi1 = 0xa5;
    for (const address of [0xd3ff, 0xd800, 0xdc00, 0xdd00, 0xde00, 0xdfff]) {
      bus.write(address, 0x00);
      bus.read(address);
    }
    expect([sid.reads, sid.writes, bus.read(0xde00)]).toEqual([[], [], 0xa5]);
  });

  it('reaches no SID while the RAM or the character ROM is mapped at $D000', () => {
    const { bus } = createBusRig();
    const sid = new FakeSid();
    bus.attachSid(sid);
    setConfig(bus, 0x18);
    bus.write(0xd418, 0x0f);
    bus.read(0xd41b);
    expect([sid.reads, sid.writes, bus.ram[0xd418]]).toEqual([[], [], 0x0f]);
  });
});
