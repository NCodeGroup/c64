// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The VIC-II's raster and bus timing core, its display unit's bus accesses and its border unit on the 6569, as
// docs/designs/vic-ii.md describes. Its logic is ported from VCCore/Components/VICII/VICII.cpp, VICIICycles.cpp and
// VICIIMemory.cpp of VirtualC64 v6.2, commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// Those files are dual-licensed, GPL-3.0-or-later OR MPL-2.0, and are used under GPL-3.0-or-later (ADR-1009).

import { BA_VIC, IRQ_VIC, type LineState } from '../clock/lines.ts';
import { VIC_GEOMETRY } from '../lookups/vic-cycles.ts';
import { checkBlock } from '../state/block.ts';
import {
  VIC_BA_COUNT,
  VIC_BAD_LINE,
  VIC_BORDER,
  VIC_COLOR_LINE,
  VIC_DEN_SEEN,
  VIC_DISPLAY_STATE,
  VIC_FOURCC,
  VIC_G1,
  VIC_G2,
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
  VIC_REGS_DELAYED,
  VIC_REGS_PENDING,
  VIC_SIZE,
  VIC_SPRITE_DMA,
  VIC_SR_CHAR,
  VIC_SR_COLOR,
  VIC_SR_DATA,
  VIC_VC,
  VIC_VC_BASE,
  VIC_VERSION,
  VIC_VMLI,
} from '../state/layout.ts';
import {
  compileVicTable,
  VT_BA_BAD_LINE,
  VT_BA_SPRITES,
  VT_MARK_BRD_L0,
  VT_MARK_BRD_L1,
  VT_MARK_BRD_R0,
  VT_MARK_BRD_R1,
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
export const REG_BORDER = 0x20; // $D020: the border colour EC
export const REG_COLOR_FIRST = REG_BORDER; // $D020: the first colour register
export const REG_BACKGROUND0 = 0x21; // $D021: background colour 0, B0C
export const REG_UNUSED_FIRST = 0x2f; // $D02F: the first unused register

// The bits of $D011, $D018, $D019 and $D01A the core reads.
export const CTRL1_YSCROLL = 0x07;
export const CTRL1_RSEL = 0x08;
export const CTRL1_DEN = 0x10;
export const CTRL1_BMM = 0x20;
export const CTRL1_ECM = 0x40;
export const CTRL1_RST8 = 0x80;
export const CTRL2_XSCROLL = 0x07;
export const CTRL2_CSEL = 0x08;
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

// The frame (docs/designs/emulator-design.md, section 4.2; docs/designs/vic-ii.md, section 15): a cycle is eight
// pixels wide (Bauer 3.4).
export const PIXELS_PER_CYCLE = 8;
// The cycles whose step draws the canvas and the border: the oracle's cycle functions 14 to 61 draw, and the other
// steps show the border colour, which the presenter crops (docs/designs/vic-ii.md, section 15).
export const DRAW_FIRST_CYCLE = 14;
export const DRAW_LAST_CYCLE = 61;
// The border unit's comparison values of the vertical flip-flop with RSEL set and clear (Bauer 3.9). The horizontal
// ones, 24 and 31 on the left and 344 and 335 on the right, are the cycles of the lookup's marks BrdL1, BrdL0, BrdR1
// and BrdR0.
export const BORDER_UPPER_RSEL1 = 51;
export const BORDER_UPPER_RSEL0 = 55;
export const BORDER_LOWER_RSEL1 = 251;
export const BORDER_LOWER_RSEL0 = 247;
// The cycles whose border is cut within the cycle: the left edge with 38 columns, whose first seven pixels are border,
// and the right edge with 38 columns, whose last pixel is (oracle's drawBorder17 and drawBorder55).
// The lines whose cycles all compare the vertical flip-flop, by the raster counter, which reaches 312 at power-on.
const BORDER_COMPARE_LINES = new Uint8Array(313);
for (const line of [BORDER_UPPER_RSEL1, BORDER_UPPER_RSEL0, BORDER_LOWER_RSEL1, BORDER_LOWER_RSEL0]) {
  BORDER_COMPARE_LINES[line] = 1;
}
export const BORDER_CUT_LEFT_CYCLE = 18;
export const BORDER_CUT_RIGHT_CYCLE = 56;
export const BORDER_CUT_LEFT_PIXELS = 7;
// The marks of the cycles in which the main flip-flop is compared.
const BORDER_MARKS = VT_MARK_BRD_L0 | VT_MARK_BRD_L1 | VT_MARK_BRD_R0 | VT_MARK_BRD_R1;
// The bits of the border unit's byte in the block.
export const BORDER_MAIN = 0x01;
export const BORDER_VERTICAL = 0x02;
export const BORDER_SET_COND = 0x04;

// A g-access's result as VIC_G1 and VIC_G2 hold it, three bytes each: its byte, the video matrix byte and the colour
// nibble of its character, and a bit that is set until the result is one cycle old (gAccessResult of VICII.h).
export const G_DATA = 0xff;
export const G_CHAR_SHIFT = 8;
export const G_COLOR_SHIFT = 16;
export const G_FRESH = 1 << 20;
const G_MASK = 0x1fffff;

// Four pixels of one colour as a little-endian word of the frame, and for each four bits of graphics data the bytes
// of its set bits, the leftmost pixel in the lowest byte.
const WORD_OF_COLOR = 0x01010101;
const NIBBLE_MASKS = new Uint32Array(16);
for (let n = 0; n < 16; n++) {
  NIBBLE_MASKS[n] =
    ((n & 8) !== 0 ? 0xff : 0) |
    ((n & 4) !== 0 ? 0xff00 : 0) |
    ((n & 2) !== 0 ? 0xff0000 : 0) |
    ((n & 1) !== 0 ? 0xff000000 : 0);
}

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
  regsPending = 0; // 1 from a register write to the end of the next step
  srData = 0; // the graphics sequencer's shift register
  srChar = 0; // the video matrix byte of the character being shifted out
  srColor = 0; // its colour nibble
  g1 = 0; // the newest g-access's result
  g2 = 0; // the result one cycle older, which the sequencer loads
  borderMain = 0; // the main border flip-flop: 1 shows the border colour
  borderVertical = 0; // the vertical border flip-flop: 1 keeps the main one set and stops the sequencer
  borderSetCond = 0; // 1 when the line has reached the lower comparison value, which sets the vertical flip-flop
  /**
   * The frame: one palette index per pixel, `frameWidth` by `frameHeight`, rows by the line of the frame and columns
   * in cycle order (docs/designs/vic-ii.md, section 15). It is no part of the state block.
   */
  readonly frame: Uint8Array;
  private readonly frame32: Uint32Array;
  readonly frameWidth: number;
  readonly frameHeight: number;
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
  /** The registers one step behind `regs`: what the pixels of a step's first part are drawn from. */
  private readonly regsDelayed: Uint8Array;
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
    this.regsDelayed = new Uint8Array(block, VIC_REGS_DELAYED, 64);
    this.frameWidth = geometry.cyclesPerLine * PIXELS_PER_CYCLE;
    this.frameHeight = geometry.lines;
    this.frame = new Uint8Array(this.frameWidth * this.frameHeight);
    this.frame32 = new Uint32Array(this.frame.buffer);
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
    this.regsDelayed.fill(0);
    this.regsPending = 0;
    this.srData = 0;
    this.srChar = 0;
    this.srColor = 0;
    this.g1 = 0;
    this.g2 = 0;
    this.borderMain = 0;
    this.borderVertical = 0;
    this.borderSetCond = 0;
    this.frame.fill(0);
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
      this.borderSetCond = 0; // beginScanline() of VICII.cpp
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
    // The flip-flops as the cycle starts are the ones the draw shows; the frame logic changes them for the next cycle.
    const mainBefore = this.borderMain;
    const verticalBefore = this.borderVertical;
    if (
      (e & BORDER_MARKS) !== 0 ||
      k === 1 ||
      BORDER_COMPARE_LINES[raster] !== 0
    ) {
      this.checkBorder(k, e, mainBefore, verticalBefore);
    }
    this.draw(k, mainBefore, verticalBefore);
    // The g-access results grow one cycle older: gAccessResult of VICII.h, a TimeDelayed of two cycles.
    this.g2 = this.g1;
    this.g1 &= ~G_FRESH;
    let address = ADDRESS_IDLE; // the idle access, and a sprite's data while its DMA is off
    let latch = 0; // a g-access's fresh bit, video matrix byte and colour nibble
    switch ((e >> VT_PHI1_SHIFT) & 7) {
      case VT_PHI1_REFRESH:
        address = 0x3f00 | this.refresh;
        this.refresh = (this.refresh - 1) & 0xff;
        break;
      case VT_PHI1_G: {
        // gAccess and gAccessAddr65x of VICIICycles.cpp: BMM is set when the register has it or had it a step ago,
        // and ECM is the register's (docs/designs/vic-ii.md, section 14; Q11).
        const ctrl1 = regs[REG_CTRL1]!;
        latch = G_FRESH;
        if (this.displayState !== 0) {
          address =
            ((ctrl1 | this.regsDelayed[REG_CTRL1]!) & CTRL1_BMM) !== 0
              ? ((regs[REG_MEMPTR]! & MEMPTR_CB13) << 10) | (this.vc << 3) | this.rc
              : ((regs[REG_MEMPTR]! & MEMPTR_CB) << 10) | (this.videoMatrix[this.vmli]! << 3) | this.rc;
          latch |= (this.videoMatrix[this.vmli]! << G_CHAR_SHIFT) | (this.colorLine[this.vmli]! << G_COLOR_SHIFT);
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
    if (latch !== 0) this.g1 = latch | this.lastPhi1;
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
    // endScanline() of VICII.cpp: a line that reached the lower comparison value sets the vertical flip-flop.
    if (k === this.cyclesPerLine && this.borderSetCond !== 0) this.borderVertical = 1;
    if ((this.irr & this.imr) !== 0) lines.irqLine |= IRQ_VIC;
    else lines.irqLine &= ~IRQ_VIC;
    if (this.regsPending !== 0) {
      // processDelayedActions of VICII.cpp: reg.delayed = reg.current, at the end of the step after a write.
      this.regsDelayed.set(regs);
      this.regsPending = 0;
    }
  }

  /**
   * The frame logic of the border unit (docs/designs/vic-ii.md, section 15) in the first phase of cycle `k`, whose
   * lookup entry is `e`: the vertical flip-flop's comparisons in every cycle and the main flip-flop's in the cycles of
   * the marks BrdL1, BrdL0, BrdR0 and BrdR1. `mainBefore` and `verticalBefore` are the flip-flops as the cycle began,
   * the oracle's `delayed` ones: a flip-flop changes only when its new value differs from them. Ported from
   * checkVerticalFrameFF, checkFrameFlipflopsLeft, checkFrameFlipflopsRight, setVerticalFrameFF and setMainFrameFF of
   * VICII.cpp.
   */
  private checkBorder(k: number, e: number, mainBefore: number, verticalBefore: number): void {
    const regs = this.regs;
    const ctrl1 = regs[REG_CTRL1]!;
    const rsel = (ctrl1 & CTRL1_RSEL) !== 0;
    const raster = this.raster;
    if (raster === (rsel ? BORDER_UPPER_RSEL1 : BORDER_UPPER_RSEL0)) {
      // Bauer 3.9 rules 3 and 5: the upper comparison clears the vertical flip-flop at once when DEN is set.
      if ((ctrl1 & CTRL1_DEN) !== 0 && verticalBefore !== 0) this.borderVertical = 0;
    } else if (raster === (rsel ? BORDER_LOWER_RSEL1 : BORDER_LOWER_RSEL0)) {
      // Bauer 3.9 rules 2 and 4: the lower comparison sets it at the end of the line, or in the first cycle.
      this.borderSetCond = 1;
    }
    if (k === 1 && this.borderSetCond !== 0 && verticalBefore === 0) this.borderVertical = 1;
    const csel = (regs[REG_CTRL2]! & CTRL2_CSEL) !== 0;
    if ((e & (csel ? VT_MARK_BRD_L1 : VT_MARK_BRD_L0)) !== 0) {
      // Bauer 3.9 rule 6: the left comparison clears the main flip-flop unless the vertical one is set.
      if (this.borderVertical === 0 && this.borderSetCond === 0 && mainBefore !== 0) this.borderMain = 0;
    } else if ((e & (csel ? VT_MARK_BRD_R1 : VT_MARK_BRD_R0)) !== 0) {
      // Bauer 3.9 rule 1: the right comparison sets the main flip-flop.
      if (mainBefore === 0) this.borderMain = 1;
    }
  }

  /**
   * Writes the eight pixels of cycle `k` into the frame (docs/designs/vic-ii.md, section 15): the canvas, the
   * graphics sequencer's output in standard text mode and in standard bitmap mode, under the border, which the main
   * flip-flop shows. Ported from drawBorder, drawBorder17, drawBorder55, drawCanvasSlowPath, drawCanvasPixel and
   * loadShiftRegister of VICIIDraw.cpp. `mainBefore` and `verticalBefore` are the flip-flops as the cycle began.
   */
  private draw(k: number, mainBefore: number, verticalBefore: number): void {
    const regs = this.regs;
    const delayed = this.regsDelayed;
    const p = this.line * this.frameWidth + (k - 1) * PIXELS_PER_CYCLE;
    const q = p >> 2;
    const frame32 = this.frame32;
    const frame = this.frame;
    // A colour written in the cycle before shows from the second pixel.
    const border = (regs[REG_BORDER]! & COLOR_BITS) * WORD_OF_COLOR;
    const borderFirst = (border & 0xffffff00) | (delayed[REG_BORDER]! & COLOR_BITS);
    if (k < DRAW_FIRST_CYCLE || k > DRAW_LAST_CYCLE) {
      // The blanking shows the border colour, which the presenter crops.
      frame32[q] = borderFirst;
      frame32[q + 1] = border;
      return;
    }
    const g = this.g2;
    const mainNow = this.borderMain;
    // The sequencer loads in the cycles 18 to 57, and not while the vertical flip-flop is set.
    const loads = (g & G_FRESH) !== 0 && verticalBefore === 0;
    if (mainBefore !== 0 && mainNow !== 0 && !loads && this.srData === 0) {
      // Nothing of the canvas shows or changes under a closed border: the shift register stays empty.
      frame32[q] = borderFirst;
      frame32[q + 1] = border;
      return;
    }
    const cutLeft = k === BORDER_CUT_LEFT_CYCLE && mainBefore !== 0 && mainNow === 0;
    const xscroll = delayed[REG_CTRL2]! & CTRL2_XSCROLL;
    if (xscroll === 0 && this.regsPending === 0 && (loads || this.srData === 0)) {
      if (loads) {
        this.srChar = (g >> G_CHAR_SHIFT) & 0xff;
        this.srColor = (g >> G_COLOR_SHIFT) & COLOR_BITS;
      }
      const data = loads ? g & G_DATA : 0;
      const char = this.srChar;
      this.srData = 0;
      let one = this.srColor;
      let zero = regs[REG_BACKGROUND0]! & COLOR_BITS;
      if ((regs[REG_CTRL1]! & CTRL1_BMM) !== 0) {
        one = char >> 4;
        zero = char & COLOR_BITS;
      }
      const base = zero * WORD_OF_COLOR;
      const flip = (one ^ zero) * WORD_OF_COLOR;
      frame32[q] = base ^ (flip & NIBBLE_MASKS[data >> 4]!);
      frame32[q + 1] = base ^ (flip & NIBBLE_MASKS[data & 0x0f]!);
    } else {
      let ctrl1 = delayed[REG_CTRL1]!;
      let background = delayed[REG_BACKGROUND0]! & COLOR_BITS;
      let data = this.srData;
      for (let i = 0; i < PIXELS_PER_CYCLE; i++) {
        if (loads && i === xscroll) {
          data = g & G_DATA;
          this.srChar = (g >> G_CHAR_SHIFT) & 0xff;
          this.srColor = (g >> G_COLOR_SHIFT) & COLOR_BITS;
        }
        // A write of the cycle before: a colour shows from the second pixel, the bits it set in $D011 from the fifth
        // and the bits it cleared from the seventh.
        if (i === 1) background = regs[REG_BACKGROUND0]! & COLOR_BITS;
        else if (i === 4) ctrl1 |= regs[REG_CTRL1]!;
        else if (i === 6) ctrl1 = regs[REG_CTRL1]!;
        const one = (data & 0x80) !== 0;
        if ((ctrl1 & CTRL1_BMM) !== 0) frame[p + i] = one ? this.srChar >> 4 : this.srChar & COLOR_BITS;
        else frame[p + i] = one ? this.srColor : background;
        data = (data << 1) & 0xff;
      }
      this.srData = data;
    }
    // The border overlays the canvas: the whole cycle, or the cut part of the cycle that has an edge of 38 columns.
    if (mainBefore !== 0) {
      frame[p] = delayed[REG_BORDER]! & COLOR_BITS;
      const count = cutLeft ? BORDER_CUT_LEFT_PIXELS : PIXELS_PER_CYCLE;
      for (let i = 1; i < count; i++) frame[p + i] = regs[REG_BORDER]! & COLOR_BITS;
    } else if (k === BORDER_CUT_RIGHT_CYCLE && mainNow !== 0) {
      frame[p + PIXELS_PER_CYCLE - 1] = delayed[REG_BORDER]! & COLOR_BITS;
    }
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
        this.regsPending = 1;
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
        if (r < REG_UNUSED_FIRST) {
          this.regs[r] = v;
          this.regsPending = 1;
        }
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
    this.u8[VIC_REGS_PENDING] = this.regsPending;
    this.u8[VIC_SR_DATA] = this.srData;
    this.u8[VIC_SR_CHAR] = this.srChar;
    this.u8[VIC_SR_COLOR] = this.srColor;
    this.u8[VIC_G1] = this.g1 & 0xff;
    this.u8[VIC_G1 + 1] = (this.g1 >> 8) & 0xff;
    this.u8[VIC_G1 + 2] = this.g1 >> 16;
    this.u8[VIC_G2] = this.g2 & 0xff;
    this.u8[VIC_G2 + 1] = (this.g2 >> 8) & 0xff;
    this.u8[VIC_G2 + 2] = this.g2 >> 16;
    this.u8[VIC_BORDER] =
      this.borderMain * BORDER_MAIN + this.borderVertical * BORDER_VERTICAL + this.borderSetCond * BORDER_SET_COND;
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
    this.regsPending = this.u8[VIC_REGS_PENDING]! & 1;
    this.srData = this.u8[VIC_SR_DATA]!;
    this.srChar = this.u8[VIC_SR_CHAR]!;
    this.srColor = this.u8[VIC_SR_COLOR]! & COLOR_BITS;
    this.g1 = (this.u8[VIC_G1]! | (this.u8[VIC_G1 + 1]! << 8) | (this.u8[VIC_G1 + 2]! << 16)) & G_MASK;
    this.g2 = (this.u8[VIC_G2]! | (this.u8[VIC_G2 + 1]! << 8) | (this.u8[VIC_G2 + 2]! << 16)) & G_MASK;
    const border = this.u8[VIC_BORDER]!;
    this.borderMain = (border & BORDER_MAIN) !== 0 ? 1 : 0;
    this.borderVertical = (border & BORDER_VERTICAL) !== 0 ? 1 : 0;
    this.borderSetCond = (border & BORDER_SET_COND) !== 0 ? 1 : 0;
  }
}
