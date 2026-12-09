// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The VIC-II's raster and bus timing core and its display unit's bus accesses on the 6569, as docs/designs/vic-ii.md
// describes. Its logic is ported from VCCore/Components/VICII/VICII.cpp, VICIICycles.cpp and VICIIMemory.cpp of
// VirtualC64 v6.2, commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// Those files are dual-licensed, GPL-3.0-or-later OR MPL-2.0, and are used under GPL-3.0-or-later (ADR-1009).

import { BA_VIC, IRQ_VIC, type LineState } from '../clock/lines.ts';
import { VIC_GEOMETRY } from '../lookups/vic-cycles.ts';
import { checkBlock } from '../state/block.ts';
import {
  VIC_BA_COUNT,
  VIC_BAD_LINE,
  VIC_COLOR_LINE,
  VIC_DEN_SEEN,
  VIC_DISPLAY_STATE,
  VIC_FOURCC,
  VIC_IMR,
  VIC_IRR,
  VIC_LAST_PHI1,
  VIC_LINE,
  VIC_LINE_CYCLE,
  VIC_MATRIX,
  VIC_MATRIX_SIZE,
  VIC_RASTER,
  VIC_RASTER_MATCH,
  VIC_RC,
  VIC_REFRESH,
  VIC_REGS,
  VIC_SIZE,
  VIC_SPRITE_DMA,
  VIC_VC,
  VIC_VC_BASE,
  VIC_VERSION,
  VIC_VMLI,
} from '../state/layout.ts';
import {
  compileVicTable,
  VT_BA_BAD_LINE,
  VT_BA_SPRITES,
  VT_MARK_RC,
  VT_MARK_VC,
  VT_PHI1_G,
  VT_PHI1_POINTER,
  VT_PHI1_REFRESH,
  VT_PHI1_SHIFT,
  VT_PHI2_C,
  VT_PHI2_SHIFT,
  VT_SPRITE_SHIFT,
} from './vic-table.ts';

// The registers the core reads or writes by number, as offsets from $D000 (Bauer 3.2).
export const REG_CTRL1 = 0x11; // $D011: RST8, ECM, BMM, DEN, RSEL, YSCROLL
export const REG_RASTER = 0x12; // $D012
export const REG_LPX = 0x13; // $D013: the light pen's X
export const REG_LPY = 0x14; // $D014: the light pen's Y
export const REG_CTRL2 = 0x16; // $D016
export const REG_MEMPTR = 0x18; // $D018
export const REG_IRR = 0x19; // $D019
export const REG_IMR = 0x1a; // $D01A
export const REG_SPRITE_COLLISION = 0x1e; // $D01E: sprite-sprite collisions
export const REG_DATA_COLLISION = 0x1f; // $D01F: sprite-data collisions
export const REG_COLOR_FIRST = 0x20; // $D020: the first colour register
export const REG_UNUSED_FIRST = 0x2f; // $D02F: the first unused register

// The bits of $D011, $D018, $D019 and $D01A the core reads.
export const CTRL1_YSCROLL = 0x07;
export const CTRL1_DEN = 0x10;
export const CTRL1_BMM = 0x20;
export const CTRL1_ECM = 0x40;
export const CTRL1_RST8 = 0x80;
export const MEMPTR_VM = 0xf0; // the video matrix base, whose sprite pointers the p-access reads
export const MEMPTR_CB = 0x0e; // the character base CB13 to CB11
export const MEMPTR_CB13 = 0x08; // the bitmap base CB13
export const IRQ_SOURCES = 0x0f; // the four interrupt bits of $D019 and $D01A
export const IRR_RASTER = 0x01; // the raster interrupt's bit

// The bad line condition's range of raster lines; DEN is sampled in its first line (Bauer 3.5).
export const BAD_LINE_FIRST = 0x30;
export const BAD_LINE_LAST = 0xf7;

// The display unit's counters (Bauer 3.7): VC and VCBASE are 10 bits, VMLI 6 bits, and RC 3 bits, whose last value 7
// ends a character row.
export const VC_MASK = 0x3ff;
export const VMLI_MASK = 0x3f;
export const RC_LAST = 7;
export const DISPLAY_STATE_MASK = 0x01; // the display state is one bit

// The g-access's addresses (Bauer 3.7): the idle address, and ECM's mask, which holds address lines 9 and 10 low.
export const ADDRESS_IDLE = 0x3fff;
export const ADDRESS_ECM_MASK = 0x39ff;
/** What a c-access reads as the character pointer before the VIC-II holds the bus (Q7). */
export const MATRIX_OPEN_BYTE = 0xff;
const COLOR_BITS = 0x0f;

export interface VicMemory {
  /** The byte at a 14-bit VIC-II address. The implementer adds the bank and maps the character ROM. */
  vicRead(address: number): number;
  /**
   * The colour RAM's four bits at the low 10 bits of a VIC-II address, which a c-access reads (Bauer 2.4, 3.7). The
   * VIC-II keeps the low four bits, so an implementer may return the whole byte.
   */
  vicColor(address: number): number;
  /**
   * The low four bits of RAM at the CPU's program counter: a c-access's colour before the VIC-II holds the bus. The
   * VIC-II keeps the low four bits, so an implementer may return the whole byte.
   */
  opcodeNibble(): number;
}

export class Vic {
  readonly block: ArrayBuffer;
  raster = 0;
  line = 0;
  lineCycle = 0;
  irr = 0;
  imr = 0;
  rasterMatch = 0;
  badLine = 0;
  denSeen = 0;
  baCount = 0;
  lastPhi1 = 0;
  refresh = 0;
  spriteDma = 0;
  vc = 0; // the video counter VC, 10 bits
  vcBase = 0; // VCBASE, 10 bits
  rc = 0; // the row counter RC, 3 bits
  vmli = 0; // the video matrix line index VMLI, 0 to 40
  displayState = 0; // 1 in display state, 0 in idle state
  /** The 40 bytes of the video matrix line the c-accesses read, a view on the block. */
  readonly videoMatrix: Uint8Array;
  /** The 40 colour nibbles of the colour line the c-accesses read, a view on the block. */
  readonly colorLine: Uint8Array;

  private readonly lines: LineState;
  private readonly memory: VicMemory;
  private readonly table: Uint32Array;
  private readonly cyclesPerLine: number;
  private readonly linesPerFrame: number;
  private readonly regs: Uint8Array;
  // Views on the whole block, indexed by a field's offset divided by the view's element size.
  private readonly u16: Uint16Array;
  private readonly u8: Uint8Array;

  constructor(block: ArrayBuffer, lines: LineState, memory: VicMemory) {
    checkBlock(block, VIC_FOURCC, VIC_VERSION, VIC_SIZE);
    this.block = block;
    this.lines = lines;
    this.memory = memory;
    const geometry = VIC_GEOMETRY['6569'];
    this.table = compileVicTable(geometry.cycles);
    this.cyclesPerLine = geometry.cyclesPerLine;
    this.linesPerFrame = geometry.lines;
    this.regs = new Uint8Array(block, VIC_REGS, 64);
    this.videoMatrix = new Uint8Array(block, VIC_MATRIX, VIC_MATRIX_SIZE);
    this.colorLine = new Uint8Array(block, VIC_COLOR_LINE, VIC_MATRIX_SIZE);
    this.u16 = new Uint16Array(block);
    this.u8 = new Uint8Array(block);
    this.powerOn();
  }

  /** Writes the reset image (docs/designs/vic-ii.md, section 12) and flushes it into the block. */
  powerOn(): void {
    this.regs.fill(0);
    this.raster = this.linesPerFrame;
    this.line = this.linesPerFrame - 1;
    this.lineCycle = this.cyclesPerLine;
    this.irr = 0;
    this.imr = 0;
    this.rasterMatch = 0;
    this.badLine = 0;
    this.denSeen = 0;
    this.baCount = 0;
    this.lastPhi1 = 0;
    this.refresh = 0xff;
    this.spriteDma = 0;
    this.vc = 0;
    this.vcBase = 0;
    this.rc = 0;
    this.vmli = 0;
    this.displayState = 0;
    this.videoMatrix.fill(0);
    this.colorLine.fill(0);
    this.lines.irqLine &= ~IRQ_VIC;
    this.lines.baLow &= ~BA_VIC;
    this.flush();
  }

  reset(): void {
    // The reset line changes nothing in the VIC-II (docs/designs/vic-ii.md, section 12).
  }

  /**
   * The cycles from the cycle about to be stepped to the first cycle of the next raster line, 1 to the line's length:
   * 1 before the step of a line's last cycle. Read before `cycle()`, as a scheduler event does.
   */
  cyclesToNextLine(): number {
    return this.cyclesPerLine - (this.lineCycle % this.cyclesPerLine);
  }

  /** One cycle of the 6569: the counters, the accesses of both phases, the display unit and the IRQ line. */
  cycle(): void {
    let k = this.lineCycle + 1;
    if (k > this.cyclesPerLine) {
      k = 1;
      this.line = this.line + 1 === this.linesPerFrame ? 0 : this.line + 1;
    }
    this.lineCycle = k;
    const regs = this.regs;
    if (k === 1) {
      // The start of a line: Bauer 3.4, and beginScanline() and beginFrame() of VICII.cpp.
      if (this.line === 0) {
        this.refresh = 0xff;
        this.vcBase = 0; // Bauer 3.7 rule 1, where beginFrame() of VICII.cpp does it
      } else this.raster = this.raster + 1;
      if (this.line === BAD_LINE_FIRST) this.denSeen = (regs[REG_CTRL1]! & CTRL1_DEN) !== 0 ? 1 : 0;
      this.checkRaster(this.raster);
    } else if (k === 2 && this.line === 0) {
      // Line 0 resets the counter one cycle late: Bauer 3.4, and cycle2 of VICIICycles.cpp.
      this.raster = 0;
      this.checkRaster(0);
    }
    const raster = this.raster;
    this.badLine =
      raster >= BAD_LINE_FIRST &&
      raster <= BAD_LINE_LAST &&
      (raster & CTRL1_YSCROLL) === (regs[REG_CTRL1]! & CTRL1_YSCROLL) &&
      this.denSeen !== 0
        ? 1
        : 0;
    const e = this.table[k]!;
    let address = ADDRESS_IDLE; // the idle access, and a sprite's data while its DMA is off
    switch ((e >> VT_PHI1_SHIFT) & 7) {
      case VT_PHI1_REFRESH:
        address = 0x3f00 | this.refresh;
        this.refresh = (this.refresh - 1) & 0xff;
        break;
      case VT_PHI1_G: {
        // gAccess of VICIICycles.cpp, with the registers as written (docs/designs/vic-ii.md, section 14; Q11).
        const ctrl1 = regs[REG_CTRL1]!;
        if (this.displayState !== 0) {
          address =
            (ctrl1 & CTRL1_BMM) !== 0
              ? ((regs[REG_MEMPTR]! & MEMPTR_CB13) << 10) | (this.vc << 3) | this.rc
              : ((regs[REG_MEMPTR]! & MEMPTR_CB) << 10) | (this.videoMatrix[this.vmli]! << 3) | this.rc;
          this.vc = (this.vc + 1) & VC_MASK;
          this.vmli = (this.vmli + 1) & VMLI_MASK;
        }
        if ((ctrl1 & CTRL1_ECM) !== 0) address &= ADDRESS_ECM_MASK;
        break;
      }
      case VT_PHI1_POINTER:
        address = ((regs[REG_MEMPTR]! & MEMPTR_VM) << 6) | 0x3f8 | ((e >> VT_SPRITE_SHIFT) & 7);
        break;
      default:
        break;
    }
    this.lastPhi1 = this.memory.vicRead(address) & 0xff;
    if ((e & VT_MARK_VC) !== 0) {
      // Bauer 3.7 rule 2; cycle14 of VICIICycles.cpp.
      this.vc = this.vcBase;
      this.vmli = 0;
      if (this.badLine !== 0) this.rc = 0;
    }
    if ((e & VT_MARK_RC) !== 0) {
      // Bauer 3.7 rule 5; cycle58 of VICIICycles.cpp.
      if (this.rc === RC_LAST) {
        this.displayState = this.badLine;
        this.vcBase = this.vc;
      }
      if (this.displayState !== 0) this.rc = (this.rc + 1) & RC_LAST;
    }
    const lines = this.lines;
    if ((this.badLine !== 0 && (e & VT_BA_BAD_LINE) !== 0) || (this.spriteDma & e & VT_BA_SPRITES) !== 0) {
      if (this.baCount < 4) this.baCount++;
      lines.baLow |= BA_VIC;
    } else {
      this.baCount = 0;
      lines.baLow &= ~BA_VIC;
    }
    if (this.badLine !== 0 && ((e >> VT_PHI2_SHIFT) & 3) === VT_PHI2_C) {
      // cAccess of VICIICycles.cpp: Bauer 3.7 rule 3, and before the VIC-II holds the bus, Q7.
      if (this.holdsBus) {
        this.videoMatrix[this.vmli] = this.memory.vicRead(((regs[REG_MEMPTR]! & MEMPTR_VM) << 6) | this.vc) & 0xff;
        this.colorLine[this.vmli] = this.memory.vicColor(this.vc) & COLOR_BITS;
      } else {
        this.videoMatrix[this.vmli] = MATRIX_OPEN_BYTE;
        this.colorLine[this.vmli] = this.memory.opcodeNibble() & COLOR_BITS;
      }
    }
    // The display state starts at the end of the step that sees a bad line: VICSetDisplayState of VICII.cpp.
    if (this.badLine !== 0) this.displayState = 1;
    if ((this.irr & this.imr) !== 0) lines.irqLine |= IRQ_VIC;
    else lines.irqLine &= ~IRQ_VIC;
  }

  /** True when the VIC-II owns the second phase: from the fourth consecutive cycle of BA low. */
  get holdsBus(): boolean {
    return this.baCount === 4;
  }

  /** Compares the counter with the compare value on an edge (checkForRasterIrq of VICII.cpp). */
  private checkRaster(counter: number): void {
    const regs = this.regs;
    const match = counter === (regs[REG_RASTER]! | ((regs[REG_CTRL1]! & CTRL1_RST8) << 1)) ? 1 : 0;
    if (match !== 0 && this.rasterMatch === 0) this.irr |= IRR_RASTER;
    this.rasterMatch = match;
  }

  /**
   * The compare a write to `$D011` or `$D012` triggers (docs/designs/vic-ii.md, section 7, "In a write"). In the last
   * cycle of every line the oracle compares with the counter plus 1, the frame's last line included, where it is 312
   * (docs/references/virtualc64-vicii.md).
   */
  private checkRasterOnWrite(): void {
    if (this.lineCycle !== this.cyclesPerLine) this.checkRaster(this.raster);
    else this.checkRaster(this.raster + 1);
  }

  read(register: number): number {
    const r = register & 0x3f;
    const regs = this.regs;
    switch (r) {
      case REG_CTRL1:
        return (regs[REG_CTRL1]! & ~CTRL1_RST8) | ((this.raster & 0x100) >> 1);
      case REG_RASTER:
        return this.raster & 0xff;
      case REG_LPX:
      case REG_LPY:
      case REG_SPRITE_COLLISION:
      case REG_DATA_COLLISION:
        return 0;
      case REG_CTRL2:
        return regs[REG_CTRL2]! | 0xc0;
      case REG_MEMPTR:
        return regs[REG_MEMPTR]! | 0x01;
      case REG_IRR:
        return this.irr | ((this.irr & this.imr) !== 0 ? 0xf0 : 0x70);
      case REG_IMR:
        return this.imr | 0xf0;
      default:
        if (r >= REG_UNUSED_FIRST) return 0xff;
        if (r >= REG_COLOR_FIRST) return regs[r]! | 0xf0;
        return regs[r]!;
    }
  }

  write(register: number, value: number): void {
    const r = register & 0x3f;
    const v = value & 0xff;
    switch (r) {
      case REG_CTRL1:
        this.regs[REG_CTRL1] = v;
        if (this.line === BAD_LINE_FIRST && (v & CTRL1_DEN) !== 0) this.denSeen = 1;
        this.checkRasterOnWrite();
        break;
      case REG_RASTER:
        this.regs[REG_RASTER] = v;
        this.checkRasterOnWrite();
        break;
      case REG_IRR:
        this.irr &= ~v & IRQ_SOURCES;
        break;
      case REG_IMR:
        this.imr = v & IRQ_SOURCES;
        break;
      case REG_LPX:
      case REG_LPY:
      case REG_SPRITE_COLLISION:
      case REG_DATA_COLLISION:
        break;
      default:
        if (r < REG_UNUSED_FIRST) this.regs[r] = v;
        break;
    }
  }

  /** Writes the numeric fields into the block, at a cycle boundary. */
  flush(): void {
    this.u16[VIC_RASTER / 2] = this.raster;
    this.u16[VIC_LINE / 2] = this.line;
    this.u8[VIC_LINE_CYCLE] = this.lineCycle;
    this.u8[VIC_IRR] = this.irr;
    this.u8[VIC_IMR] = this.imr;
    this.u8[VIC_RASTER_MATCH] = this.rasterMatch;
    this.u8[VIC_BAD_LINE] = this.badLine;
    this.u8[VIC_DEN_SEEN] = this.denSeen;
    this.u8[VIC_BA_COUNT] = this.baCount;
    this.u8[VIC_LAST_PHI1] = this.lastPhi1;
    this.u8[VIC_REFRESH] = this.refresh;
    this.u8[VIC_SPRITE_DMA] = this.spriteDma;
    this.u16[VIC_VC / 2] = this.vc;
    this.u16[VIC_VC_BASE / 2] = this.vcBase;
    this.u8[VIC_RC] = this.rc;
    this.u8[VIC_VMLI] = this.vmli;
    this.u8[VIC_DISPLAY_STATE] = this.displayState;
  }

  /** Reads the block back, at a cycle boundary; refuses a bad block and then changes no field. */
  adopt(): void {
    checkBlock(this.block, VIC_FOURCC, VIC_VERSION, VIC_SIZE);
    const raster = this.u16[VIC_RASTER / 2]!;
    const line = this.u16[VIC_LINE / 2]!;
    const lineCycle = this.u8[VIC_LINE_CYCLE]!;
    const baCount = this.u8[VIC_BA_COUNT]!;
    const vmli = this.u8[VIC_VMLI]!;
    if (line > this.linesPerFrame - 1) throw new Error(`'VIC ' block holds line ${line}`);
    if (lineCycle === 0 || lineCycle > this.cyclesPerLine) {
      throw new Error(`'VIC ' block holds line cycle ${lineCycle}`);
    }
    if (raster > this.linesPerFrame) throw new Error(`'VIC ' block holds raster ${raster}`);
    if (baCount > 4) throw new Error(`'VIC ' block holds BA count ${baCount}`);
    if (vmli > VIC_MATRIX_SIZE) throw new Error(`'VIC ' block holds VMLI ${vmli}`);
    this.raster = raster;
    this.line = line;
    this.lineCycle = lineCycle;
    this.irr = this.u8[VIC_IRR]! & IRQ_SOURCES;
    this.imr = this.u8[VIC_IMR]! & IRQ_SOURCES;
    this.rasterMatch = this.u8[VIC_RASTER_MATCH]! & 1;
    this.badLine = this.u8[VIC_BAD_LINE]! & 1;
    this.denSeen = this.u8[VIC_DEN_SEEN]! & 1;
    this.baCount = baCount;
    this.lastPhi1 = this.u8[VIC_LAST_PHI1]!;
    this.refresh = this.u8[VIC_REFRESH]!;
    this.spriteDma = this.u8[VIC_SPRITE_DMA]!;
    this.vc = this.u16[VIC_VC / 2]! & VC_MASK;
    this.vcBase = this.u16[VIC_VC_BASE / 2]! & VC_MASK;
    this.rc = this.u8[VIC_RC]! & RC_LAST;
    this.vmli = vmli;
    this.displayState = this.u8[VIC_DISPLAY_STATE]! & DISPLAY_STATE_MASK;
  }
}
