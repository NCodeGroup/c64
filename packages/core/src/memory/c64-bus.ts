// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The C64's bus: RAM, colour RAM, the ROM images, the PLA's banking, the processor port at $00 and $01, the I/O area,
// open addresses, the VIC-II's 16 KB view and its colour reads, as docs/designs/cpu.md section 8 and
// docs/designs/vic-ii.md section 14 describe. Its logic is ported from VCCore/Components/Memory/Memory.cpp,
// VCCore/Components/CPU/CPU.cpp, VCCore/Components/VICII/VICIIMemory.cpp and VCCore/Components/VICII/VICIICycles.cpp
// of VirtualC64 v6.2, commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a, as docs/references/virtualc64-memory.md and
// docs/references/virtualc64-vicii.md quote them.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// Those files are dual-licensed, GPL-3.0-or-later OR MPL-2.0, and are used under GPL-3.0-or-later (ADR-1009).

import { type Cia, REGISTER_MASK } from '../cia/cia.ts';
import type { Clock } from '../clock/clock.ts';
import type { Bus } from '../cpu/bus.ts';
import { SID_REGISTER_MASK, type SidRegisters } from '../sid/engine.ts';
import { checkBlock } from '../state/block.ts';
import {
  MEM_COLOR_RAM,
  MEM_COLOR_RAM_SIZE,
  MEM_EXROM,
  MEM_FOURCC,
  MEM_GAME,
  MEM_PORT_CHARGE,
  MEM_PORT_DATA,
  MEM_PORT_DIRECTION,
  MEM_RAM,
  MEM_RAM_SIZE,
  MEM_SIZE,
  MEM_VERSION,
  MEM_VIC_BANK,
  SLOT_PORT_FADE6,
  SLOT_PORT_FADE7,
} from '../state/layout.ts';
import type { Vic, VicMemory } from '../vic/vic.ts';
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
} from './bank-map.ts';

/** What the bus reads of the CPU: its program counter, for the c-access the VIC-II makes before it holds the bus. */
export interface ProgramCounter {
  readonly pc: number;
}

/** The power-on RAM patterns of VirtualC64's `eraseWithPattern`; `'vice'` is its default (virtualc64-memory.md). */
export type RamPattern = 'vice' | 'ccs' | 'zeroes' | 'ones';

// The ROM images' sizes (docs/designs/emulator-design.md section 9) and where `rom` holds them, as the oracle does.
export const BASIC_SIZE = 0x2000;
export const KERNAL_SIZE = 0x2000;
export const CHARGEN_SIZE = 0x1000;
export const BASIC_BASE = 0xa000;
export const CHARGEN_BASE = 0xd000;
export const KERNAL_BASE = 0xe000;

/** The port's bits that keep a charge while they are inputs: 3, 6 and 7 (virtualc64-memory.md). */
export const PORT_FLOATING = 0xc8;
/** What the port's input lines read with no charge: the pull-ups of bits 0 to 2, and bit 4 with no PLAY key down. */
export const PORT_PULLED_UP = 0x17;
/** The port's data register after a power-on: Peddle's reset (virtualc64-memory.md). */
export const PORT_DATA_POWER_ON = 0xff;
/** Cycles until a charged bit 6 or 7 of the port reads 0: the oracle's `dischargeCyclesVICE` (virtualc64-memory.md). */
export const PORT_FADE_CYCLES = 350000;
const PORT_BIT6 = 0x40;
const PORT_BIT7 = 0x80;

// The byte a cartridge's ROML or ROMH gives with no cartridge: the oracle's ExpansionPort::peek.
const NO_CARTRIDGE = 0;
const VIC_REGISTERS = 0x3f; // "the registers repeat every 64 bytes" (docs/designs/vic-ii.md section 1)
const COLOR_RAM_ADDRESS = 0x3ff;
const COLOR_BITS = 0x0f;
const CIA1_PAGE = 0xc; // $DC00-$DCFF: CIA 1, its registers repeating every 16 bytes (virtualc64-memory.md)
const CIA2_PAGE = 0xd; // $DD00-$DDFF: CIA 2, its registers repeating every 16 bytes (virtualc64-memory.md)
const VIC_ADDRESS = 0x3fff; // the VIC-II's 14-bit address
// The VIC-II sees the character ROM where bits 12 to 14 of its address in the bank are CHAR_ROM_PAGES: at $1000 to
// $1FFF of banks 0 and 2 (Bauer 2.4; VICIIMemory.cpp isCharRomAddr, docs/references/virtualc64-vicii.md).
const CHAR_ROM_BITS = 0x7000;
const CHAR_ROM_PAGES = 0x1000;
// The SID's pages, `$D400-$D7FF`, end before page 8 of `$Dxxx`: "every 32-byte area in this 1K block is a mirror of
// every other" (docs/references/c64-memory-map.md).
const SID_PAGES_END = 8;
/** The debug cartridge's register: a test program writes its exit code here (docs/references/vice-testprogs.md). */
export const DEBUG_CART_ADDRESS = 0xd7ff;
// C64::random of the oracle, which fills colour RAM at power-on.
const LCG_A = 1664525;
const LCG_C = 1013904223;

export class C64Bus implements Bus, VicMemory {
  readonly block: ArrayBuffer;
  /** 65,536 bytes, a view on the block. */
  readonly ram: Uint8Array;
  /** 1,024 bytes, a view on the block; the low four bits of each are its colour. */
  readonly colorRam: Uint8Array;
  /** BASIC at `$A000`, the character ROM at `$D000` and the KERNAL at `$E000`, as the oracle's `rom` holds them. */
  readonly rom = new Uint8Array(0x10000);
  /** The pattern `powerOn()` fills RAM with: configuration, not state. */
  ramPattern: RamPattern = 'vice';
  direction = 0; // $00, the port's data direction register
  data = 0; // the port's data register as written
  charge = 0; // the bits of PORT_FLOATING that read 1 while they are inputs
  game = 1; // the cartridge port's GAME line, 1 when high
  exrom = 1; // the cartridge port's EXROM line, 1 when high
  vicBank = 3; // the two bits of CIA 2's port A that choose the VIC-II's bank, as given
  /** Called with each byte written to DEBUG_CART_ADDRESS while I/O is mapped; null with no debug cartridge. */
  debugCartridge: ((value: number) => void) | null = null;

  private readonly clock: Clock;
  private readonly u8: Uint8Array;
  private vic!: Vic;
  private cia1!: Cia;
  private cia2!: Cia;
  private cpu: ProgramCounter | undefined;
  private sid: SidRegisters | null = null; // null: no SID, and its pages are open addresses
  private mapBase = 0; // the configuration's number times 16: its row of BANK_MAP
  private ultimax = 0; // 1 when EXROM is high and GAME low
  private vicBase = 0; // the VIC-II's bank times 16 KB

  constructor(block: ArrayBuffer, clock: Clock) {
    checkBlock(block, MEM_FOURCC, MEM_VERSION, MEM_SIZE);
    this.block = block;
    this.clock = clock;
    this.ram = new Uint8Array(block, MEM_RAM, MEM_RAM_SIZE);
    this.colorRam = new Uint8Array(block, MEM_COLOR_RAM, MEM_COLOR_RAM_SIZE);
    this.u8 = new Uint8Array(block);
    this.setVicBank(this.vicBank);
    this.powerOn();
  }

  /** Gives the bus the VIC-II whose registers fill `$D000-$D3FF` and whose `lastPhi1` is the open bus. */
  attachVic(vic: Vic): void {
    this.vic = vic;
  }

  /**
   * Gives the bus the CPU whose program counter `opcodeNibble` reads. The machine assembly calls it next to attachVic.
   */
  attachCpu(cpu: ProgramCounter): void {
    this.cpu = cpu;
  }

  /** Gives the bus the SIDs: SID 0 fills `$D400-$D7FF`, its 32 registers mirrored through the pages. */
  attachSid(sid: SidRegisters): void {
    this.sid = sid;
  }

  /** Gives the bus CIA 1, whose registers fill `$DC00-$DCFF`. */
  attachCia1(cia: Cia): void {
    this.cia1 = cia;
  }

  /** Gives the bus CIA 2, whose registers fill `$DD00-$DDFF`. */
  attachCia2(cia: Cia): void {
    this.cia2 = cia;
  }

  /** Copies the three images into `rom`; throws a `RangeError` naming an image of the wrong size. */
  setRoms(basic: Uint8Array, kernal: Uint8Array, chargen: Uint8Array): void {
    if (basic.length !== BASIC_SIZE) {
      throw new RangeError(`BASIC image is ${basic.length} bytes, expected ${BASIC_SIZE}`);
    }
    if (kernal.length !== KERNAL_SIZE) {
      throw new RangeError(`KERNAL image is ${kernal.length} bytes, expected ${KERNAL_SIZE}`);
    }
    if (chargen.length !== CHARGEN_SIZE) {
      throw new RangeError(`character ROM image is ${chargen.length} bytes, expected ${CHARGEN_SIZE}`);
    }
    this.rom.set(basic, BASIC_BASE);
    this.rom.set(kernal, KERNAL_BASE);
    this.rom.set(chargen, CHARGEN_BASE);
  }

  /** Sets the cartridge port's GAME and EXROM lines, each 1 when high; the next access sees the banking. */
  setCartridgeLines(game: number, exrom: number): void {
    this.game = game !== 0 ? 1 : 0;
    this.exrom = exrom !== 0 ? 1 : 0;
    this.updateBanking();
  }

  /** Sets the VIC-II's bank from bits 0 and 1 of CIA 2's port A, which select it inverted (Bauer 2.4). */
  setVicBank(bits: number): void {
    this.vicBank = bits & 3;
    this.vicBase = (~bits & 3) << 14;
  }

  /** Fills RAM with `ramPattern` and colour RAM as the oracle does, and powers the port on. */
  powerOn(): void {
    const ram = this.ram;
    switch (this.ramPattern) {
      case 'vice':
        // $00 $00 $FF $FF $FF $FF $00 $00 repeated, inverted where bit 14 of the address is set.
        for (let i = 0; i < ram.length; i++) {
          ram[i] = ((i & 6) === 2 || (i & 6) === 4 ? 0xff : 0) ^ ((i & 0x4000) !== 0 ? 0xff : 0);
        }
        break;
      case 'ccs':
        for (let i = 0; i < ram.length; i++) ram[i] = (i & 0x40) !== 0 ? 0 : 0xff;
        break;
      case 'zeroes':
        ram.fill(0);
        break;
      case 'ones':
        ram.fill(0xff);
        break;
      default:
        throw new RangeError(
          `Unknown RAM pattern ${String(this.ramPattern)}; expected 'vice', 'ccs', 'zeroes' or 'ones'`,
        );
    }
    let seed = 0;
    for (let i = 0; i < this.colorRam.length; i++) {
      seed = (Math.imul(LCG_A, seed) + LCG_C) >>> 0;
      this.colorRam[i] = seed & 0xff;
    }
    this.resetPort(PORT_DATA_POWER_ON);
    this.flush();
  }

  /** The reset line: every port line becomes an input and the data register is 0, as in the oracle's soft reset. */
  reset(): void {
    this.resetPort(0);
  }

  read(address: number): number {
    const a = address & 0xffff;
    switch (BANK_MAP[this.mapBase | (a >>> 12)]) {
      case MT_RAM:
        return this.ram[a]!;
      case MT_PORT:
        if (a >= 2) return this.ram[a]!;
        return a === 0 ? this.direction : this.readPort();
      case MT_BASIC:
      case MT_CHAR:
      case MT_KERNAL:
        return this.rom[a]!;
      case MT_IO:
        return this.readIo(a);
      case MT_ROML:
      case MT_ROMH:
        return NO_CARTRIDGE;
      default:
        return this.vic.lastPhi1; // MT_NONE: an open address
    }
  }

  write(address: number, value: number): void {
    const a = address & 0xffff;
    const v = value & 0xff;
    switch (BANK_MAP[this.mapBase | (a >>> 12)]) {
      case MT_PORT:
        if (a >= 2) this.ram[a] = v;
        else this.writePort(a, v);
        break;
      case MT_IO:
        this.writeIo(a, v);
        break;
      case MT_ROML:
      case MT_ROMH:
        // With no cartridge the write reaches the RAM under it, and in Ultimax nothing (ExpansionPort::poke).
        if (this.ultimax === 0) this.ram[a] = v;
        break;
      case MT_NONE:
        break;
      default:
        this.ram[a] = v; // RAM, and the RAM under BASIC, the character ROM and the KERNAL
        break;
    }
  }

  /** `$01` as the CPU reads it: the outputs from the data register, the inputs from their lines. */
  readPort(): number {
    return ((this.data & this.direction) | ((this.charge | PORT_PULLED_UP) & ~this.direction)) & 0xff;
  }

  /** The event of scheduler slot `PORT_FADE6` or `PORT_FADE7`: that bit's charge is gone. The machine dispatches it. */
  portFade(slot: number): void {
    this.charge &= slot === SLOT_PORT_FADE6 ? ~PORT_BIT6 : ~PORT_BIT7;
  }

  /** The byte at a 14-bit VIC-II address, in the bank `setVicBank` chose (VICII::memAccess). */
  vicRead(address: number): number {
    const a = this.vicBase | (address & VIC_ADDRESS);
    if (this.ultimax !== 0) return (a & 0x3000) === 0x3000 ? NO_CARTRIDGE : this.ram[a]!;
    return (a & CHAR_ROM_BITS) === CHAR_ROM_PAGES ? this.rom[CHARGEN_BASE | (a & 0x0fff)]! : this.ram[a]!;
  }

  /**
   * True where a 14-bit VIC-II address is at $1000 to $1FFF of bank 0 or 2, the character ROM's place outside Ultimax.
   * Like the oracle's `isCharRomAddr`, it does not ask whether Ultimax is on (VICIIMemory.cpp lines 684 to 688).
   */
  isCharRom(address: number): boolean {
    return ((this.vicBase | (address & VIC_ADDRESS)) & CHAR_ROM_BITS) === CHAR_ROM_PAGES;
  }

  /** The colour RAM's four bits at a 10-bit VIC-II address, in every bank (Bauer 2.4; VICIICycles.cpp cAccess). */
  vicColor(address: number): number {
    return this.colorRam[address & COLOR_RAM_ADDRESS]! & COLOR_BITS;
  }

  /** The low four bits of RAM at the CPU's program counter, under any ROM (Q7; VICIICycles.cpp cAccess). */
  opcodeNibble(): number {
    if (this.cpu === undefined) throw new Error('C64Bus.opcodeNibble needs the CPU: call attachCpu first');
    return this.ram[this.cpu.pc & 0xffff]! & COLOR_BITS;
  }

  /** Writes the numeric fields into the block, at a cycle boundary. RAM and colour RAM are views on it. */
  flush(): void {
    const u8 = this.u8;
    u8[MEM_PORT_DIRECTION] = this.direction;
    u8[MEM_PORT_DATA] = this.data;
    u8[MEM_PORT_CHARGE] = this.charge;
    u8[MEM_GAME] = this.game;
    u8[MEM_EXROM] = this.exrom;
    u8[MEM_VIC_BANK] = this.vicBank;
  }

  /** Reads the block back, at a cycle boundary, masking each field to its width; refuses a block of another layout. */
  adopt(): void {
    checkBlock(this.block, MEM_FOURCC, MEM_VERSION, MEM_SIZE);
    const u8 = this.u8;
    this.direction = u8[MEM_PORT_DIRECTION]!;
    this.data = u8[MEM_PORT_DATA]!;
    this.charge = u8[MEM_PORT_CHARGE]! & PORT_FLOATING;
    this.game = u8[MEM_GAME]! & 1;
    this.exrom = u8[MEM_EXROM]! & 1;
    this.setVicBank(u8[MEM_VIC_BANK]!);
    this.updateBanking();
  }

  private resetPort(data: number): void {
    this.direction = 0;
    this.data = data;
    this.charge = 0;
    this.clock.cancel(SLOT_PORT_FADE6);
    this.clock.cancel(SLOT_PORT_FADE7);
    this.updateBanking();
  }

  /** A write to `$00` or `$01`: CPU::writePortDir and CPU::writePort of the oracle. */
  private writePort(a: number, v: number): void {
    if (a === 0) {
      const clock = this.clock;
      const cleared = this.charge & v; // charged bits that become outputs
      const charged = this.direction & ~v & this.data & PORT_FLOATING; // outputs at 1 that become inputs
      this.charge = (this.charge & ~v) | charged;
      if ((charged & PORT_BIT6) !== 0) clock.schedule(SLOT_PORT_FADE6, clock.cycle + PORT_FADE_CYCLES);
      else if ((cleared & PORT_BIT6) !== 0) clock.cancel(SLOT_PORT_FADE6);
      if ((charged & PORT_BIT7) !== 0) clock.schedule(SLOT_PORT_FADE7, clock.cycle + PORT_FADE_CYCLES);
      else if ((cleared & PORT_BIT7) !== 0) clock.cancel(SLOT_PORT_FADE7);
      this.direction = v;
    } else {
      this.data = v;
    }
    this.ram[a] = this.vic.lastPhi1; // "the byte read by the VIC in the first clock phase" (cpu.md section 8)
    this.updateBanking();
  }

  private readIo(a: number): number {
    const chip = (a >>> 8) & 0xf; // 0 to 3 the VIC-II, 8 to 11 colour RAM
    if (chip < 4) return this.vic.read(a & VIC_REGISTERS);
    if (chip >= 8 && chip < 12) {
      return (this.colorRam[a & COLOR_RAM_ADDRESS]! & COLOR_BITS) | (this.vic.lastPhi1 & ~COLOR_BITS & 0xff);
    }
    if (chip === CIA1_PAGE) return this.cia1.read(a & REGISTER_MASK);
    if (chip === CIA2_PAGE) return this.cia2.read(a & REGISTER_MASK);
    if (chip < SID_PAGES_END && this.sid !== null) return this.sid.read(0, a & SID_REGISTER_MASK);
    return this.vic.lastPhi1; // I/O 1 and I/O 2 until their stories wire them, and the SID's pages with no SID
  }

  private writeIo(a: number, v: number): void {
    const chip = (a >>> 8) & 0xf;
    if (chip < 4) this.vic.write(a & VIC_REGISTERS, v);
    else if (chip >= 8 && chip < 12) this.colorRam[a & COLOR_RAM_ADDRESS] = v & COLOR_BITS;
    else if (chip === CIA1_PAGE) this.cia1.write(a & REGISTER_MASK, v);
    else if (chip === CIA2_PAGE) this.cia2.write(a & REGISTER_MASK, v);
    else {
      if (a === DEBUG_CART_ADDRESS && this.debugCartridge !== null) this.debugCartridge(v);
      // The debug cartridge's register is also SID 0's register 31, so a write to it reaches both.
      if (chip < SID_PAGES_END && this.sid !== null) this.sid.write(0, a & SID_REGISTER_MASK, v);
      // I/O 1 and I/O 2 take no write until their stories wire them.
    }
  }

  private updateBanking(): void {
    this.mapBase = bankConfig(this.direction, this.data, this.game, this.exrom) << 4;
    this.ultimax = this.exrom !== 0 && this.game === 0 ? 1 : 0;
  }
}
