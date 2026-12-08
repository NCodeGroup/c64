// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The VIC-II's raster and bus timing core on the 6569, as docs/designs/vic-ii.md describes. Its logic is ported from
// VCCore/Components/VICII/VICII.cpp, VICIICycles.cpp and VICIIMemory.cpp of VirtualC64 v6.2, commit
// 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// Those files are dual-licensed, GPL-3.0-or-later OR MPL-2.0, and are used under GPL-3.0-or-later (ADR-1009).

import { BA_VIC, IRQ_VIC, type LineState } from '../clock/lines.ts';
import { VIC_GEOMETRY } from '../lookups/vic-cycles.ts';
import { checkBlock } from '../state/block.ts';
import {
  VIC_BA_COUNT,
  VIC_BAD_LINE,
  VIC_DEN_SEEN,
  VIC_FOURCC,
  VIC_IMR,
  VIC_IRR,
  VIC_LAST_PHI1,
  VIC_LINE,
  VIC_LINE_CYCLE,
  VIC_RASTER,
  VIC_RASTER_MATCH,
  VIC_REFRESH,
  VIC_REGS,
  VIC_SIZE,
  VIC_SPRITE_DMA,
  VIC_VERSION,
} from '../state/layout.ts';
import {
  compileVicTable,
  VT_BA_BAD_LINE,
  VT_BA_SPRITES,
  VT_PHI1_G,
  VT_PHI1_POINTER,
  VT_PHI1_REFRESH,
  VT_PHI1_SHIFT,
  VT_SPRITE_SHIFT,
} from './vic-table.ts';

export interface VicMemory {
  /** The byte at a 14-bit VIC-II address. The implementer adds the bank and maps the character ROM. */
  vicRead(address: number): number;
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
    this.lines.irqLine &= ~IRQ_VIC;
    this.lines.baLow &= ~BA_VIC;
    this.flush();
  }

  reset(): void {
    // The reset line changes nothing in the VIC-II (docs/designs/vic-ii.md, section 12).
  }

  /** One cycle of the 6569: the counters, the first-phase access and the IRQ line. */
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
      if (this.line === 0) this.refresh = 0xff;
      else this.raster = this.raster + 1;
      if (this.line === 0x30) this.denSeen = (regs[0x11]! >> 4) & 1;
      this.checkRaster(this.raster);
    } else if (k === 2 && this.line === 0) {
      // Line 0 resets the counter one cycle late: Bauer 3.4, and cycle2 of VICIICycles.cpp.
      this.raster = 0;
      this.checkRaster(0);
    }
    const raster = this.raster;
    this.badLine = raster >= 0x30 && raster <= 0xf7 && (raster & 7) === (regs[0x11]! & 7) && this.denSeen !== 0 ? 1 : 0;
    const e = this.table[k]!;
    let address = 0x3fff; // the idle access, and a sprite's data while its DMA is off
    switch ((e >> VT_PHI1_SHIFT) & 7) {
      case VT_PHI1_REFRESH:
        address = 0x3f00 | this.refresh;
        this.refresh = (this.refresh - 1) & 0xff;
        break;
      case VT_PHI1_G:
        if ((regs[0x11]! & 0x40) !== 0) address = 0x39ff; // idle state with ECM
        break;
      case VT_PHI1_POINTER:
        address = ((regs[0x18]! & 0xf0) << 6) | 0x3f8 | ((e >> VT_SPRITE_SHIFT) & 7);
        break;
      default:
        break;
    }
    this.lastPhi1 = this.memory.vicRead(address) & 0xff;
    const lines = this.lines;
    if ((this.badLine !== 0 && (e & VT_BA_BAD_LINE) !== 0) || (this.spriteDma & e & VT_BA_SPRITES) !== 0) {
      if (this.baCount < 4) this.baCount++;
      lines.baLow |= BA_VIC;
    } else {
      this.baCount = 0;
      lines.baLow &= ~BA_VIC;
    }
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
    const match = counter === (regs[0x12]! | ((regs[0x11]! & 0x80) << 1)) ? 1 : 0;
    if (match !== 0 && this.rasterMatch === 0) this.irr |= 1;
    this.rasterMatch = match;
  }

  /** The compare a write to `$D011` or `$D012` triggers (docs/designs/vic-ii.md, section 7, "In a write"). */
  private checkRasterOnWrite(): void {
    if (this.lineCycle !== this.cyclesPerLine) this.checkRaster(this.raster);
    else if (this.line !== this.linesPerFrame - 1) this.checkRaster(this.raster + 1);
  }

  read(register: number): number {
    const r = register & 0x3f;
    const regs = this.regs;
    switch (r) {
      case 0x11:
        return (regs[0x11]! & 0x7f) | ((this.raster & 0x100) >> 1);
      case 0x12:
        return this.raster & 0xff;
      case 0x13:
      case 0x14:
      case 0x1e:
      case 0x1f:
        return 0;
      case 0x16:
        return regs[0x16]! | 0xc0;
      case 0x18:
        return regs[0x18]! | 0x01;
      case 0x19:
        return this.irr | ((this.irr & this.imr) !== 0 ? 0xf0 : 0x70);
      case 0x1a:
        return this.imr | 0xf0;
      default:
        if (r >= 0x2f) return 0xff;
        if (r >= 0x20) return regs[r]! | 0xf0;
        return regs[r]!;
    }
  }

  write(register: number, value: number): void {
    const r = register & 0x3f;
    const v = value & 0xff;
    switch (r) {
      case 0x11:
        this.regs[0x11] = v;
        if (this.line === 0x30 && (v & 0x10) !== 0) this.denSeen = 1;
        this.checkRasterOnWrite();
        break;
      case 0x12:
        this.regs[0x12] = v;
        this.checkRasterOnWrite();
        break;
      case 0x19:
        this.irr &= ~v & 0x0f;
        break;
      case 0x1a:
        this.imr = v & 0x0f;
        break;
      case 0x13:
      case 0x14:
      case 0x1e:
      case 0x1f:
        break;
      default:
        if (r < 0x2f) this.regs[r] = v;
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
  }

  /** Reads the block back, at a cycle boundary; refuses a bad block and then changes no field. */
  adopt(): void {
    checkBlock(this.block, VIC_FOURCC, VIC_VERSION, VIC_SIZE);
    const raster = this.u16[VIC_RASTER / 2]!;
    const line = this.u16[VIC_LINE / 2]!;
    const lineCycle = this.u8[VIC_LINE_CYCLE]!;
    const baCount = this.u8[VIC_BA_COUNT]!;
    if (line > this.linesPerFrame - 1) throw new Error(`'VIC ' block holds line ${line}`);
    if (lineCycle === 0 || lineCycle > this.cyclesPerLine) {
      throw new Error(`'VIC ' block holds line cycle ${lineCycle}`);
    }
    if (raster > this.linesPerFrame) throw new Error(`'VIC ' block holds raster ${raster}`);
    if (baCount > 4) throw new Error(`'VIC ' block holds BA count ${baCount}`);
    this.raster = raster;
    this.line = line;
    this.lineCycle = lineCycle;
    this.irr = this.u8[VIC_IRR]! & 0x0f;
    this.imr = this.u8[VIC_IMR]! & 0x0f;
    this.rasterMatch = this.u8[VIC_RASTER_MATCH]! & 1;
    this.badLine = this.u8[VIC_BAD_LINE]! & 1;
    this.denSeen = this.u8[VIC_DEN_SEEN]! & 1;
    this.baCount = baCount;
    this.lastPhi1 = this.u8[VIC_LAST_PHI1]!;
    this.refresh = this.u8[VIC_REFRESH]!;
    this.spriteDma = this.u8[VIC_SPRITE_DMA]!;
  }
}
