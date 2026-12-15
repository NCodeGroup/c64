// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The VIC-II's raster and bus timing core, its display unit's bus accesses and pixels, its border unit, its light pen
// and its sprites' DMA, bus accesses, registers, pixels and collisions on the 6569, as docs/designs/vic-ii.md
// describes. Its logic is ported from VCCore/Components/VICII/VICII.cpp, VICII.h, VICIICycles.cpp, VICIIMemory.cpp,
// VICIIDraw.cpp and VICIISprites.cpp of VirtualC64 v6.2, commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// Those files are dual-licensed, GPL-3.0-or-later OR MPL-2.0, and are used under GPL-3.0-or-later (ADR-1009).

import { BA_VIC, IRQ_VIC, type LineState } from '../clock/lines.ts';
import { PIXELS_PER_CYCLE, VIC_GEOMETRY } from '../lookups/vic-cycles.ts';
import { checkBlock } from '../state/block.ts';
import {
  VIC_BA_COUNT,
  VIC_BAD_LINE,
  VIC_BORDER,
  VIC_BUS_PHI2,
  VIC_COLLISION_CLEAR,
  VIC_COLOR_LINE,
  VIC_DATA_COLLISION,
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
  VIC_LP_EDGE,
  VIC_LP_LINES,
  VIC_LP_TRIGGERED,
  VIC_LP_X,
  VIC_LP_Y,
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
  VIC_SPRITE_COLLISION,
  VIC_SPRITE_COLOR_BITS,
  VIC_SPRITE_COUNT,
  VIC_SPRITE_CRUNCH,
  VIC_SPRITE_DATA,
  VIC_SPRITE_DATA_SIZE,
  VIC_SPRITE_DISPLAY,
  VIC_SPRITE_DISPLAY_DELAYED,
  VIC_SPRITE_DMA,
  VIC_SPRITE_EXP,
  VIC_SPRITE_MC,
  VIC_SPRITE_MC_BASE,
  VIC_SPRITE_MC_FLOP,
  VIC_SPRITE_POINTER,
  VIC_SPRITE_SR,
  VIC_SPRITE_SR_ACTIVE,
  VIC_SPRITE_X_FLOP,
  VIC_SR_CHAR,
  VIC_SR_COLOR,
  VIC_SR_COLOR_BITS,
  VIC_SR_DATA,
  VIC_SR_MC_FLOP,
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
  VT_MARK_MCBASE,
  VT_MARK_RC,
  VT_MARK_SPR_CRUNCH,
  VT_MARK_SPR_DISP,
  VT_MARK_SPR_DMA,
  VT_MARK_SPR_EXP,
  VT_MARK_VC,
  VT_PHI1_G,
  VT_PHI1_POINTER,
  VT_PHI1_REFRESH,
  VT_PHI1_SHIFT,
  VT_PHI1_SPRITE,
  VT_PHI2_C,
  VT_PHI2_SHIFT,
  VT_PHI2_SPRITE0,
  VT_PHI2_SPRITE2,
  VT_SPRITE_SHIFT,
} from './vic-table.ts';

// The registers the core reads or writes by number, as offsets from $D000 (Bauer 3.2).
export const REG_SPRITE_X = 0x00; // $D000: the low eight bits of sprite 0's X; sprite n's are two registers further
export const REG_SPRITE_Y = 0x01; // $D001: sprite 0's Y; sprite n's is two registers further for each n
export const REG_SPRITE_X_MSB = 0x10; // $D010: MxX8, bit 8 of each sprite's X
export const REG_CTRL1 = 0x11; // $D011: RST8, ECM, BMM, DEN, RSEL, YSCROLL
export const REG_RASTER = 0x12; // $D012
export const REG_LPX = 0x13; // $D013: the light pen's X
export const REG_LPY = 0x14; // $D014: the light pen's Y
export const REG_SPRITE_ENABLE = 0x15; // $D015: MxE, a sprite's enable bit
export const REG_CTRL2 = 0x16; // $D016
export const REG_SPRITE_EXPAND_Y = 0x17; // $D017: MxYE, a sprite's Y expansion bit
export const REG_MEMPTR = 0x18; // $D018
export const REG_IRR = 0x19; // $D019
export const REG_IMR = 0x1a; // $D01A
export const REG_SPRITE_PRIORITY = 0x1b; // $D01B: MxDP, set where a sprite is behind the foreground
export const REG_SPRITE_MC = 0x1c; // $D01C: MxMC, a sprite's multicolour bit
export const REG_SPRITE_EXPAND_X = 0x1d; // $D01D: MxXE, a sprite's X expansion bit
export const REG_SPRITE_COLLISION = 0x1e; // $D01E: sprite-sprite collisions
export const REG_DATA_COLLISION = 0x1f; // $D01F: sprite-data collisions
export const REG_BORDER = 0x20; // $D020: the border colour EC
export const REG_COLOR_FIRST = REG_BORDER; // $D020: the first colour register
export const REG_BACKGROUND0 = 0x21; // $D021: background colour 0, B0C
export const REG_SPRITE_MC0 = 0x25; // $D025: sprite multicolour 0, the colour of a sprite's bits "01"
export const REG_SPRITE_MC1 = 0x26; // $D026: sprite multicolour 1, the colour of a sprite's bits "11"
export const REG_SPRITE_COLOR = 0x27; // $D027: sprite 0's colour, of its bits "10"; sprite n's is n registers further
export const REG_UNUSED_FIRST = 0x2f; // $D02F: the first unused register

// The bits of $D011, $D018, $D019 and $D01A the core reads.
export const CTRL1_YSCROLL = 0x07;
export const CTRL1_RSEL = 0x08;
export const CTRL1_DEN = 0x10;
export const CTRL1_BMM = 0x20;
export const CTRL1_ECM = 0x40;
export const CTRL1_RST8 = 0x80;
export const CTRL2_XSCROLL = 0x07;
export const CTRL2_MCM = 0x10;
export const CTRL2_CSEL = 0x08;
export const MEMPTR_VM = 0xf0; // the video matrix base, whose sprite pointers the p-access reads
export const MEMPTR_CB = 0x0e; // the character base CB13 to CB11
export const MEMPTR_CB13 = 0x08; // the bitmap base CB13
export const IRQ_SOURCES = 0x0f; // the four interrupt bits of $D019 and $D01A
export const IRR_RASTER = 0x01; // the raster interrupt's bit
export const IRR_DATA_COLLISION = 0x02; // IMBC, the bit of a sprite-data collision (Bauer 3.12)
export const IRR_SPRITE_COLLISION = 0x04; // IMMC, the bit of a sprite-sprite collision
export const IRR_LIGHT_PEN = 0x08; // ILP, the light pen interrupt's bit (Bauer 3.12)

// The light pen's input LP (Bauer 3.11): the sources that pull it low, as the bits of `lpLines`. LP is low while any of
// them pulls it low, and a trigger is its falling edge.
export const LP_CIA1 = 0x01; // PB4 of CIA 1's port B, the keyboard matrix's and control port 1's line
export const LP_PEN = 0x02; // a light pen on control port 1
const LP_SOURCES = LP_CIA1 | LP_PEN;
// LPX and LPY of the trigger at the start of a frame while LP is low, on the 6569 (checkForLightpenIrqAtStartOfFrame of
// VICII.cpp).
export const LPX_FRAME_START = 209;
export const LPY_FRAME_START = 0;

// The bad line condition's range of raster lines; DEN is sampled in its first line (Bauer 3.5).
export const BAD_LINE_FIRST = 0x30;
export const BAD_LINE_LAST = 0xf7;

// The display unit's counters (Bauer 3.7): VC and VCBASE are 10 bits, VMLI 6 bits, and RC 3 bits, whose last value 7
// ends a character row.
export const VC_MASK = 0x3ff;
export const VMLI_MASK = 0x3f;
export const RC_LAST = 7;
export const DISPLAY_STATE_MASK = 0x01; // the display state is one bit

// The sprites (Bauer 3.8): MC and MCBASE are 6 bits, and a sprite's DMA ends where MCBASE is 63. A sprite's data is
// three bytes a line, which `spriteData` holds at three times its number.
export const MC_MASK = 0x3f;
export const MC_LAST = 63;
export const SPRITE_BYTES = 3;
export const SPRITE_SR_BYTES = 4; // the bytes of a sprite's shift register in the block, the lowest first
// The crunch of Bauer 3.8 rule 7a: MCBASE's bits 5, 3 and 1 are those MCBASE and MC both have, and its bits 4, 2 and
// 0 those either has.
export const CRUNCH_BOTH = 0x2a;
export const CRUNCH_EITHER = 0x15;
// The marks of the cycles in which the sprites' logic runs.
const SPRITE_MARKS = VT_MARK_SPR_CRUNCH | VT_MARK_MCBASE | VT_MARK_SPR_DMA | VT_MARK_SPR_EXP | VT_MARK_SPR_DISP;
// The bit both of a sprite's second-phase accesses have in a lookup entry: VT_PHI2_SPRITE0 and VT_PHI2_SPRITE2.
const PHI2_SPRITE = VT_PHI2_SPRITE0 << VT_PHI2_SHIFT;
// The bits of `collisionClear`: the collision register a read clears at the end of the next step, and $D01E's hold,
// which the step after that clear drops with the meetings of its first COLLISION_HOLD_PIXELS pixels.
export const COLLISION_CLEAR_SPRITE = 0x01; // $D01E
export const COLLISION_CLEAR_DATA = 0x02; // $D01F
export const COLLISION_HOLD_SPRITE = 0x04; // $D01E, in the step after its clear
const COLLISION_STATE_MASK = COLLISION_CLEAR_SPRITE | COLLISION_CLEAR_DATA | COLLISION_HOLD_SPRITE;
// The pixels of the step after a clear of $D01E in which two sprites that meet set no bit of it.
export const COLLISION_HOLD_PIXELS = 4;
// A sprite's shift register (spriteSr of VICII.h): 24 bits of data in a 32-bit word, whose bits 23 and 22 a pixel takes,
// bit 23 alone as the bits "10" without multicolour. It runs until the word and the colour bits are empty.
export const SPRITE_SR_TOP = 22;
const SPRITE_PAIR_MC0 = 0x01; // a sprite pixel's bits "01", which take the colour of $D025
const SPRITE_X_MSB_SHIFT = 8; // a sprite's MxX8 is bit 8 of its X coordinate
// A step's eight pixels as a mask, the leftmost in the highest bit, as a byte of graphics data has them.
export const PIXELS_ALL = 0xff;
export const PIXEL_FIRST = 0x80;
export const PIXEL_LAST = 0x01;
export const PAIR_HIGH = 0x02; // the high bit of a pixel's two colour bits: the foreground's, and a sprite's own colour
export const PAIR_HIGH_BITS = 0xaa; // the high bit of each of a byte's four pairs
export const PIXELS_OPEN_SHIFT = 8; // `draw()` returns the pixels the border leaves open above those of the foreground
// The pixels a step draws lie this far behind the X coordinate its cycle starts at (Bauer 3.6.3).
export const DRAW_DELAY = 12;
/** The data bus's byte in a second phase in which nothing drives it (END_CYCLE of VICII.h). */
export const BUS_IDLE = 0xff;

// The g-access's addresses (Bauer 3.7): the idle address, and ECM's mask, which holds address lines 9 and 10 low.
export const ADDRESS_IDLE = 0x3fff;
export const ADDRESS_ECM_MASK = 0x39ff;
// The idle g-access's address in the step that finds a bad line condition in idle state, the cycle that triggers a DMA
// delay, on the 6569 (docs/references/vice-testprogs.md, "VICII/vsp-tester"; docs/designs/vic-ii.md, section 14).
export const ADDRESS_DMA_DELAY = 0x38ff;
// The g-access's address in the step after a write that changes BMM, where the written mode's address is in the
// character ROM and the other mode's is not: bits 8 to 13 of the first and the low eight bits of the second
// (gAccessAddr65x of VICIICycles.cpp; docs/designs/vic-ii.md, section 14).
export const ADDRESS_MIX_HIGH = 0x3f00;
export const ADDRESS_MIX_LOW = 0x00ff;
/** What a c-access reads as the character pointer before the VIC-II holds the bus (Q7). */
export const MATRIX_OPEN_BYTE = 0xff;
const COLOR_BITS = 0x0f;

// The graphics mode (Bauer 3.7.3): ECM and BMM of $D011 and MCM of $D016, at their own bits, and a character's MC flag,
// bit 3 of its colour nibble (Bauer 3.7.3.2). The drawing's colour index is ECM, BMM, MCM and the MC flag shifted right
// by one, then a pixel's two colour bits, as drawCanvasPixel of VICIIDraw.cpp has it.
export const MODE_BITS = CTRL1_ECM | CTRL1_BMM;
export const MC_FLAG = 0x08;
const MC_TEXT = CTRL2_MCM; // the mode of multicolour text, whose characters with the MC flag take two bits a pixel
const MC_BITMAP = CTRL1_BMM | CTRL2_MCM; // the mode of multicolour bitmap
const ECM_TEXT = CTRL1_ECM; // the mode of ECM text, the last of the valid modes
const PAIR_BITS = 0x03; // the two colour bits of a multicolour pixel
const ECM_BACKGROUND_SHIFT = 6; // a character's bits 6 and 7 pick ECM text's background colour (Bauer 3.7.3.5)

/** The graphics mode of `ctrl1`, a value of $D011, and `ctrl2`, one of $D016: ECM, BMM and MCM at their own bits. */
function graphicsMode(ctrl1: number, ctrl2: number): number {
  return (ctrl1 & MODE_BITS) | (ctrl2 & CTRL2_MCM);
}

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
// The lines whose cycles all compare the vertical flip-flop, by the raster counter, which reaches 312 at power-on.
const BORDER_COMPARE_LINES = new Uint8Array(313);
for (const line of [BORDER_UPPER_RSEL1, BORDER_UPPER_RSEL0, BORDER_LOWER_RSEL1, BORDER_LOWER_RSEL0]) {
  BORDER_COMPARE_LINES[line] = 1;
}
// The cycles whose border is cut within the cycle: the left edge with 38 columns, whose first seven pixels are border,
// and the right edge with 38 columns, whose last pixel is (oracle's drawBorder17 and drawBorder55).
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
  /**
   * True where the byte at a 14-bit VIC-II address is the character ROM's in the implementer's bank, as the oracle's
   * `isCharRomAddr` says: the g-access in the step after a write that changes BMM asks it of both modes' addresses.
   */
  isCharRom(address: number): boolean;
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
  spriteDma = 0; // one bit per sprite whose DMA is on
  spriteDisplay = 0; // one bit per sprite whose display is on (Bauer 3.8 rule 4)
  spriteDisplayDelayed = 0; // spriteDisplay one step behind in the step after SprDisp, whose first four pixels it enables
  spriteSrActive = 0; // one bit per sprite whose shift register runs
  spriteMcFlop = 0; // one bit per sprite, its multicolour flip-flop: set where the next pixel takes two new bits
  spriteXFlop = 0; // one bit per sprite, its X expansion flip-flop: set where the next pixel shifts
  spriteExp = 0xff; // the Y expansion flip-flops, one bit per sprite
  spriteCrunch = 0; // the bits of $D017 a write cleared whose flip-flops were clear, until the step of SprCrunch
  spriteCollision = 0; // $D01E
  dataCollision = 0; // $D01F
  // COLLISION_CLEAR_SPRITE and COLLISION_CLEAR_DATA, from a read to the end of the next step, and
  // COLLISION_HOLD_SPRITE, through the step after $D01E's clear.
  collisionClear = 0;
  busPhi2 = 0; // the data bus's byte in the second phase, which a sprite's first and third byte take when not read
  vc = 0; // the video counter VC, 10 bits
  vcBase = 0; // VCBASE, 10 bits
  rc = 0; // the row counter RC, 3 bits
  vmli = 0; // the video matrix line index VMLI, 0 to 40
  displayState = 0; // 1 in display state, 0 in idle state
  regsPending = 0; // 1 from a register write to the end of the next step
  srData = 0; // the graphics sequencer's shift register
  srChar = 0; // the video matrix byte of the character being shifted out
  srColor = 0; // its colour nibble
  srMcFlop = 0; // the multicolour flip-flop: 1 where the next pixel takes two new bits from the shift register
  srColorBits = 0; // the colour bits of the pixel drawn last
  g1 = 0; // the newest g-access's result
  g2 = 0; // the result one cycle older, which the sequencer loads
  lpX = 0; // LPX, $D013: the light pen's latched X coordinate divided by 2
  lpY = 0; // LPY, $D014: the low 8 bits of its latched raster line
  lpLines = 0; // the sources that pull LP low, LP_CIA1 and LP_PEN
  lpEdge = 0; // 1 from a falling edge of LP to the end of the next step, which latches it
  lpTriggered = 0; // 1 from the frame's trigger to the end of the frame: one trigger a frame (Bauer 3.11)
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
  /** Each sprite's MC, 6 bits, a view on the block. */
  readonly spriteMc: Uint8Array;
  /** Each sprite's MCBASE, 6 bits, a view on the block. */
  readonly spriteMcBase: Uint8Array;
  /** The byte each sprite's p-access read, a view on the block. */
  readonly spritePointer: Uint8Array;
  /** The three bytes each sprite's s-accesses read, sprite 0's first, a view on the block. */
  readonly spriteData: Uint8Array;
  /** Each sprite's shift register: 24 bits of data, shifted left in a 32-bit word. `flush()` writes it into the block. */
  readonly spriteSr = new Uint32Array(VIC_SPRITE_COUNT);
  /** The colour bits of the pixel each sprite drew last, 0 to 3. `flush()` writes them into the block. */
  readonly spriteColorBits = new Uint8Array(VIC_SPRITE_COUNT);

  private readonly lines: LineState;
  private readonly memory: VicMemory;
  private readonly table: Uint32Array;
  private readonly cyclesPerLine: number;
  private readonly linesPerFrame: number;
  private readonly regs: Uint8Array;
  /** LPX of a trigger in each cycle, indexed by the cycle: its X coordinate divided by 2 (Bauer 3.11). */
  private readonly lpxOfCycle: Uint8Array;
  /** The X coordinate of the first pixel each cycle's step draws, indexed by the cycle (section 15 of the design). */
  private readonly drawX: Uint16Array;
  // The lines of the vertical blanking, which show no sprite: from the first to the frame's end, and up to the last.
  private readonly firstVblankLine: number;
  private readonly lastVblankLine: number;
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
    this.lpxOfCycle = new Uint8Array(geometry.cyclesPerLine + 1);
    for (const row of geometry.cycles) this.lpxOfCycle[row.cycle] = row.x >> 1;
    const width = geometry.cyclesPerLine * PIXELS_PER_CYCLE;
    this.drawX = new Uint16Array(geometry.cyclesPerLine + 1);
    for (const row of geometry.cycles) this.drawX[row.cycle] = (row.x + width - DRAW_DELAY) % width;
    this.firstVblankLine = geometry.firstVblankLine;
    this.lastVblankLine = geometry.lastVblankLine;
    this.regs = new Uint8Array(block, VIC_REGS, 64);
    this.regsDelayed = new Uint8Array(block, VIC_REGS_DELAYED, 64);
    this.frameWidth = geometry.cyclesPerLine * PIXELS_PER_CYCLE;
    this.frameHeight = geometry.lines;
    this.frame = new Uint8Array(this.frameWidth * this.frameHeight);
    this.frame32 = new Uint32Array(this.frame.buffer);
    this.videoMatrix = new Uint8Array(block, VIC_MATRIX, VIC_MATRIX_SIZE);
    this.colorLine = new Uint8Array(block, VIC_COLOR_LINE, VIC_MATRIX_SIZE);
    this.spriteMc = new Uint8Array(block, VIC_SPRITE_MC, VIC_SPRITE_COUNT);
    this.spriteMcBase = new Uint8Array(block, VIC_SPRITE_MC_BASE, VIC_SPRITE_COUNT);
    this.spritePointer = new Uint8Array(block, VIC_SPRITE_POINTER, VIC_SPRITE_COUNT);
    this.spriteData = new Uint8Array(block, VIC_SPRITE_DATA, VIC_SPRITE_DATA_SIZE);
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
    // The sprites as the oracle's _didReset leaves them: MCBASE 63 and the expansion flip-flops set.
    this.spriteExp = 0xff;
    this.spriteDisplay = 0;
    this.spriteDisplayDelayed = 0;
    this.spriteSrActive = 0;
    this.spriteMcFlop = 0;
    this.spriteXFlop = 0;
    this.spriteSr.fill(0);
    this.spriteColorBits.fill(0);
    this.spriteCrunch = 0;
    this.spriteCollision = 0;
    this.dataCollision = 0;
    this.collisionClear = 0;
    this.busPhi2 = 0;
    this.spriteMcBase.fill(MC_LAST);
    this.spriteMc.fill(0);
    this.spritePointer.fill(0);
    this.spriteData.fill(0);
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
    this.srMcFlop = 0;
    this.srColorBits = 0;
    this.g1 = 0;
    this.g2 = 0;
    this.lpX = 0;
    this.lpY = 0;
    this.lpLines = 0;
    this.lpEdge = 0;
    this.lpTriggered = 0;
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

  /**
   * The cycles from the step about to run to the step of `lineCycle` in `line`, 0 when that step is the next and at
   * most a frame's cycles less 1. Read before `cycle()`, as a scheduler event does.
   */
  cyclesUntil(line: number, lineCycle: number): number {
    const frameCycles = this.linesPerFrame * this.cyclesPerLine;
    const next = (this.line * this.cyclesPerLine + this.lineCycle) % frameCycles;
    const target = line * this.cyclesPerLine + lineCycle - 1;
    return (target - next + frameCycles) % frameCycles;
  }

  /**
   * Pulls LP low for `source`, one of LP_CIA1 and LP_PEN, or releases it. A falling edge of LP is latched at the end
   * of the next step (setLP of VICII.cpp).
   */
  setLp(source: number, low: boolean): void {
    const lines = low ? this.lpLines | source : this.lpLines & ~source;
    if (this.lpLines === 0 && lines !== 0) this.lpEdge = 1;
    this.lpLines = lines;
  }

  /** One cycle of the 6569: the counters, the accesses of both phases, the display unit and the IRQ line. */
  cycle(): void {
    // The second phase of the cycle before, after the CPU's access of that cycle: a sprite's first or third byte.
    if (this.spriteDma !== 0 && (this.table[this.lineCycle]! & PHI2_SPRITE) !== 0) this.spritePhi2();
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
        this.lpTriggered = 0; // the light pen triggers again (Bauer 3.11; beginFrame() of VICII.cpp)
      } else this.raster = this.raster + 1;
      if (this.line === BAD_LINE_FIRST) this.denSeen = (regs[REG_CTRL1]! & CTRL1_DEN) !== 0 ? 1 : 0;
      this.borderSetCond = 0; // beginScanline() of VICII.cpp
      this.checkRaster(this.raster);
    } else if (k === 2 && this.line === 0) {
      // Line 0 resets the counter one cycle late: Bauer 3.4, and cycle2 of VICIICycles.cpp.
      this.raster = 0;
      this.checkRaster(0);
      // LP held low into a new frame triggers in its second cycle: cycle2 of VICIICycles.cpp.
      if (this.lpLines !== 0) this.triggerLightPen(LPX_FRAME_START, LPY_FRAME_START);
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
    if ((e & BORDER_MARKS) !== 0 || k === 1 || BORDER_COMPARE_LINES[raster] !== 0) {
      this.checkBorder(k, e, mainBefore, verticalBefore);
    }
    let masks = 0; // the pixels the border leaves open and the foreground's among them: none where the border fills
    if (k < DRAW_FIRST_CYCLE || k > DRAW_LAST_CYCLE) {
      // The blanking shows the border colour, which the presenter crops.
      this.fillBorder(k);
    } else if (
      mainBefore !== 0 &&
      this.borderMain !== 0 &&
      (verticalBefore !== 0 || (this.g2 & G_FRESH) === 0) &&
      this.srData === 0
    ) {
      // Nothing of the canvas shows or changes under a closed border: the shift register stays empty.
      this.srColorBits = 0;
      this.fillBorder(k);
    } else masks = this.draw(k, mainBefore, verticalBefore);
    // The sprites, over the canvas and under the border, while one has its DMA on, is displayed or still shifts.
    if ((this.spriteDma | this.spriteDisplay | this.spriteDisplayDelayed | this.spriteSrActive) !== 0) {
      this.drawSprites(k, masks);
    }
    // The g-access results grow one cycle older: gAccessResult of VICII.h, a TimeDelayed of two cycles.
    this.g2 = this.g1;
    this.g1 &= ~G_FRESH;
    let address = ADDRESS_IDLE; // the idle access, and a sprite's data while its DMA is off
    let latch = 0; // a g-access's fresh bit, video matrix byte and colour nibble
    const phi1 = (e >> VT_PHI1_SHIFT) & 7;
    switch (phi1) {
      case VT_PHI1_REFRESH:
        address = 0x3f00 | this.refresh;
        this.refresh = (this.refresh - 1) & 0xff;
        break;
      case VT_PHI1_G: {
        // gAccess and gAccessAddr65x of VICIICycles.cpp: BMM is set when the register has it or had it a step ago,
        // and the address is mixed in the step after a write that changes BMM. In display state ECM is set the same
        // way, as VICE's reference screenshot of VICII/split-tests/modesplit shows; the idle access reads the
        // register's (docs/designs/vic-ii.md, section 14; Q11 and Q13).
        const ctrl1 = regs[REG_CTRL1]!;
        let ecm = ctrl1;
        latch = G_FRESH;
        if (this.displayState !== 0) {
          const delayed = this.regsDelayed[REG_CTRL1]!;
          ecm |= delayed;
          address =
            ((ctrl1 | delayed) & CTRL1_BMM) !== 0
              ? ((regs[REG_MEMPTR]! & MEMPTR_CB13) << 10) | (this.vc << 3) | this.rc
              : this.textAddress();
          if (((ctrl1 ^ delayed) & CTRL1_BMM) !== 0) address = this.changedBmmAddress(ctrl1, address);
          latch |= (this.videoMatrix[this.vmli]! << G_CHAR_SHIFT) | (this.colorLine[this.vmli]! << G_COLOR_SHIFT);
          this.vc = (this.vc + 1) & VC_MASK;
          this.vmli = (this.vmli + 1) & VMLI_MASK;
        } else if (this.badLine !== 0) address = ADDRESS_DMA_DELAY;
        if ((ecm & CTRL1_ECM) !== 0) address &= ADDRESS_ECM_MASK;
        break;
      }
      case VT_PHI1_POINTER:
        address = ((regs[REG_MEMPTR]! & MEMPTR_VM) << 6) | 0x3f8 | ((e >> VT_SPRITE_SHIFT) & 7);
        break;
      case VT_PHI1_SPRITE:
        if (this.spriteDma !== 0) address = this.spriteAddress((e >> VT_SPRITE_SHIFT) & 7);
        break;
      default:
        break;
    }
    this.lastPhi1 = this.memory.vicRead(address) & 0xff;
    if (latch !== 0) this.g1 = latch | this.lastPhi1;
    else if (phi1 >= VT_PHI1_POINTER) {
      // pAccess and sAccess2 of VICIICycles.cpp keep the pointer and the second byte. The byte of this cycle's second
      // phase is the idle data bus's until an access of the CPU or of the sprite's DMA drives it.
      const n = (e >> VT_SPRITE_SHIFT) & 7;
      if (phi1 === VT_PHI1_POINTER) {
        this.spritePointer[n] = this.lastPhi1;
        this.spriteData[n * SPRITE_BYTES] = BUS_IDLE;
      } else {
        this.spriteData[n * SPRITE_BYTES + 1] = this.lastPhi1;
        this.spriteData[n * SPRITE_BYTES + 2] = BUS_IDLE;
      }
    }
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
    if ((e & SPRITE_MARKS) !== 0) this.spriteMarks(e);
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
    if (this.lpEdge !== 0) {
      // checkForLightpenIrq of VICII.cpp: an edge is latched once a frame, and not in the last line after its first
      // cycle, where the frame's start latches it.
      this.lpEdge = 0;
      if (this.lpTriggered === 0 && (this.raster !== this.linesPerFrame - 1 || k === 1)) {
        this.triggerLightPen(this.lpxOfCycle[k]!, this.raster & 0xff);
      }
    }
    if ((this.irr & this.imr) !== 0) lines.irqLine |= IRQ_VIC;
    else lines.irqLine &= ~IRQ_VIC;
    if (this.regsPending !== 0) {
      // processDelayedActions of VICII.cpp: reg.delayed = reg.current, at the end of the step after a write.
      this.regsDelayed.set(regs);
      this.regsPending = 0;
    }
    if (this.collisionClear !== 0) {
      // processDelayedActions of VICII.cpp: a collision register is cleared at the end of the step after its read.
      const clear = this.collisionClear;
      this.collisionClear = 0;
      if ((clear & COLLISION_CLEAR_SPRITE) !== 0) {
        // $D01E stays clear through the first pixels of the next step (docs/designs/vic-ii.md, section 18).
        this.spriteCollision = 0;
        this.collisionClear = COLLISION_HOLD_SPRITE;
      }
      if ((clear & COLLISION_CLEAR_DATA) !== 0) this.dataCollision = 0;
    }
    this.busPhi2 = BUS_IDLE; // END_CYCLE of VICII.h: the CPU's access to a register of this cycle drives it again
  }

  /**
   * The address of the data byte of sprite `n` that MC points at, and MC counts on: its pointer times 64 plus MC
   * with its DMA on, and the idle address without (sAccess1, sAccess2 and sAccess3 of VICIICycles.cpp).
   */
  private spriteAddress(n: number): number {
    if ((this.spriteDma & (1 << n)) === 0) return ADDRESS_IDLE;
    const address = (this.spritePointer[n]! << 6) | this.spriteMc[n]!;
    this.spriteMc[n] = (this.spriteMc[n]! + 1) & MC_MASK;
    return address;
  }

  /**
   * A sprite's first or third byte, a second-phase access of the cycle before (docs/designs/vic-ii.md, section 17).
   * A sprite whose DMA is on reads the third always and the first where the VIC-II holds the bus (Q15), and counts
   * MC for both; a byte that is not read is the data bus's. Ported from sAccess1 and sAccess3 of VICIICycles.cpp.
   */
  private spritePhi2(): void {
    const e = this.table[this.lineCycle]!;
    const n = (e >> VT_SPRITE_SHIFT) & 7;
    const first = ((e >> VT_PHI2_SHIFT) & 3) === VT_PHI2_SPRITE0;
    if ((this.spriteDma & (1 << n)) !== 0) {
      const address = this.spriteAddress(n);
      if (!first || this.holdsBus) this.busPhi2 = this.memory.vicRead(address) & 0xff;
    }
    this.spriteData[n * SPRITE_BYTES + (first ? 0 : 2)] = this.busPhi2;
  }

  /**
   * The sprites' logic of a step whose lookup entry `e` has one of their marks (Bauer 3.8 rules 2 to 4, 7 and 7a;
   * docs/designs/vic-ii.md, section 17), before the step's BA and before the CPU's access of the cycle. Ported from
   * turnSpriteDmaOff, turnSpriteDmaOn, compareSpriteY and turnSpritesOnOrOff of VICII.cpp, toggleExpansionFlipflop of
   * VICII.h, and cycle15, cycle16, cycle55, cycle56 and cycle58 of VICIICycles.cpp.
   */
  private spriteMarks(e: number): void {
    const regs = this.regs;
    // While no sprite is enabled, has its DMA on or is displayed, MC and MCBASE stay as they are: nothing shows them.
    if ((this.spriteDma | this.spriteDisplay | regs[REG_SPRITE_ENABLE]!) !== 0) {
      const mc = this.spriteMc;
      const mcBase = this.spriteMcBase;
      if ((e & VT_MARK_MCBASE) !== 0) {
        // Rule 7: a sprite whose flip-flop is set takes MC into MCBASE, crunched where a write cleared its MxYE bit
        // since the step of SprCrunch, and its DMA ends where MCBASE is 63.
        for (let n = 0; n < VIC_SPRITE_COUNT; n++) {
          const bit = 1 << n;
          if ((this.spriteExp & bit) === 0) continue;
          mcBase[n] =
            (this.spriteCrunch & bit) !== 0
              ? (CRUNCH_BOTH & mcBase[n]! & mc[n]!) | (CRUNCH_EITHER & (mcBase[n]! | mc[n]!))
              : mc[n]!;
          if (mcBase[n] === MC_LAST) this.spriteDma &= ~bit;
        }
      } else if ((e & (VT_MARK_SPR_DMA | VT_MARK_SPR_DISP)) !== 0) {
        // The enabled sprites whose Y is the low eight bits of the raster counter.
        const y = this.raster & 0xff;
        let match = 0;
        for (let n = 0; n < VIC_SPRITE_COUNT; n++) if (regs[REG_SPRITE_Y + 2 * n] === y) match |= 1 << n;
        match &= regs[REG_SPRITE_ENABLE]!;
        if ((e & VT_MARK_SPR_DMA) !== 0) {
          // Rule 2: the DMA of such a sprite turns on, with MCBASE 0 and its flip-flop set.
          const rising = match & ~this.spriteDma;
          if (rising !== 0 && (this.spriteDma | this.spriteDisplay | this.spriteSrActive) === 0) {
            // No step drew sprites while none had its DMA on, was displayed or shifted: each register takes the bytes
            // its sprite's cycles left, as the step after them would have loaded them.
            for (let n = 0; n < VIC_SPRITE_COUNT; n++) this.loadSpriteSr(n);
          }
          for (let n = 0; n < VIC_SPRITE_COUNT; n++) if ((rising & (1 << n)) !== 0) mcBase[n] = 0;
          this.spriteDma |= rising;
          this.spriteExp |= rising;
        } else {
          // Rule 4: MC takes MCBASE, and the display turns on for such a sprite and off with the DMA.
          mc.set(mcBase);
          this.spriteDisplay = (this.spriteDisplay | match) & this.spriteDma;
        }
      }
    }
    // Rule 3: a set MxYE bit inverts its flip-flop, from the register as the step finds it (Q6).
    if ((e & VT_MARK_SPR_EXP) !== 0) this.spriteExp ^= regs[REG_SPRITE_EXPAND_Y]!;
    if ((e & VT_MARK_SPR_CRUNCH) !== 0) this.spriteCrunch = 0;
  }

  /**
   * The g-access's address in display state with BMM clear, before ECM's mask: the character base of `$D018`, the
   * video matrix byte of the cell VMLI points at, and RC, as gAccessAddr of VICIICycles.cpp builds it
   * (docs/designs/vic-ii.md, section 14). The g-access and `changedBmmAddress` both read it here.
   */
  private textAddress(): number {
    return ((this.regs[REG_MEMPTR]! & MEMPTR_CB) << 10) | (this.videoMatrix[this.vmli]! << 3) | this.rc;
  }

  /**
   * The g-access's address in display state in the step after a write that changed BMM, the written `$D011` being
   * `ctrl1`, where `bitmap` is the address with BMM set, as gAccessAddr65x of VICIICycles.cpp builds it on the 6569
   * (docs/designs/vic-ii.md, section 14): where the written mode's address is in the character ROM and the other
   * mode's is not, ADDRESS_MIX_HIGH of the first and ADDRESS_MIX_LOW of the second; otherwise `bitmap`. ECM's mask is
   * the caller's: it holds address lines 9 and 10 low, which neither the test of the character ROM nor the low eight
   * bits read.
   */
  private changedBmmAddress(ctrl1: number, bitmap: number): number {
    const text = this.textAddress();
    const set = (ctrl1 & CTRL1_BMM) !== 0;
    const written = set ? bitmap : text;
    const before = set ? text : bitmap;
    return this.memory.isCharRom(written) && !this.memory.isCharRom(before)
      ? (written & ADDRESS_MIX_HIGH) | (before & ADDRESS_MIX_LOW)
      : bitmap;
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
   * graphics sequencer's output in the five valid modes and black in the three invalid ones, under the border, which
   * the main flip-flop shows. `cycle()` calls it for every step of the cycles 14 to 61 but one of a closed border with
   * an empty shift register and nothing to load, which `fillBorder()` writes. Ported from drawBorder, drawBorder17,
   * drawBorder55, drawCanvasFastPath, drawCanvasSlowPath, drawCanvasPixel and loadShiftRegister of VICIIDraw.cpp.
   * `mainBefore` and `verticalBefore` are the flip-flops as the cycle began.
   */
  private draw(k: number, mainBefore: number, verticalBefore: number): number {
    const regs = this.regs;
    const delayed = this.regsDelayed;
    const p = this.line * this.frameWidth + (k - 1) * PIXELS_PER_CYCLE;
    const q = p >> 2;
    const frame = this.frame;
    const g = this.g2;
    const mainNow = this.borderMain;
    // The sequencer loads in the cycles 18 to 57, and not while the vertical flip-flop is set.
    const loads = (g & G_FRESH) !== 0 && verticalBefore === 0;
    const cutLeft = k === BORDER_CUT_LEFT_CYCLE && mainBefore !== 0 && mainNow === 0;
    const xscroll = delayed[REG_CTRL2]! & CTRL2_XSCROLL;
    const mode = graphicsMode(regs[REG_CTRL1]!, regs[REG_CTRL2]!);
    let foreground = 0; // the pixels of the foreground: a set bit, or a pair whose high bit is set (Bauer 3.8.2)
    if (
      xscroll === 0 &&
      this.regsPending === 0 &&
      (loads || this.srData === 0) &&
      (mode === ECM_TEXT || (mode & CTRL1_ECM) === 0)
    ) {
      foreground = this.drawFast(p, q, g, mode, loads);
    } else {
      let ctrl1 = delayed[REG_CTRL1]!;
      let ctrl2 = delayed[REG_CTRL2]!;
      let pixelMode = graphicsMode(ctrl1, ctrl2);
      let colors = delayed;
      let data = this.srData;
      let flop = this.srMcFlop;
      let bits = this.srColorBits;
      // The pixel before's display: 1 where its bits were a pair of a mode of two bits a pixel. It starts at 0 in each
      // step and needs no field in the state block, since the first pixel's colour mode is the one the step before
      // ended with: the delayed registers hold what the last pixel read, so the rule it carries never acts there.
      let held = 0;
      // True in the step after a write that clears MCM while ECM is set: the pixels keep MCM's mode through the fifth
      // and its shifting through the eighth (Q19).
      let mcmLate = false;
      for (let i = 0; i < PIXELS_PER_CYCLE; i++) {
        // A write of the cycle before: a colour shows from the second pixel, the bits it set in $D011 and MCM's mode
        // from the fifth, BMM it cleared from the sixth (Q14), the other bits it cleared in $D011 from the seventh, and
        // MCM's shifting from the eighth, where a set MCM clears the flip-flop before the load. MCM cleared with ECM
        // set shows its mode from the sixth pixel and shifts as before to the step's end.
        if (i === 1) colors = regs;
        else if (i === 4) {
          ctrl1 |= regs[REG_CTRL1]!;
          mcmLate = (ctrl1 & CTRL1_ECM) !== 0 && (ctrl2 & CTRL2_MCM) !== 0 && (regs[REG_CTRL2]! & CTRL2_MCM) === 0;
          pixelMode = graphicsMode(ctrl1, mcmLate ? ctrl2 : regs[REG_CTRL2]!);
        } else if (i === 5) {
          ctrl1 &= regs[REG_CTRL1]! | ~CTRL1_BMM;
          pixelMode = graphicsMode(ctrl1, regs[REG_CTRL2]!);
        } else if (i === 6) {
          ctrl1 = regs[REG_CTRL1]!;
          pixelMode = graphicsMode(ctrl1, regs[REG_CTRL2]!);
        } else if (i === 7 && !mcmLate) {
          if ((ctrl2 & CTRL2_MCM) === 0 && (regs[REG_CTRL2]! & CTRL2_MCM) !== 0) flop = 0;
          ctrl2 = regs[REG_CTRL2]!;
        }
        if (loads && i === xscroll) {
          data = g & G_DATA;
          this.srChar = (g >> G_CHAR_SHIFT) & 0xff;
          this.srColor = (g >> G_COLOR_SHIFT) & COLOR_BITS;
          flop = 1;
        }
        const mc = this.srColor & MC_FLAG;
        const twoBits = (pixelMode & CTRL1_BMM) !== 0 || mc !== 0;
        const display = (pixelMode & CTRL2_MCM) !== 0 && twoBits ? 1 : 0;
        if ((ctrl2 & CTRL2_MCM) !== 0 && twoBits) {
          if (flop !== 0) bits = (data >> 6) >> (1 - display);
          else if (display < held) bits >>= 1; // a pair held into a mode of one bit a pixel shows its high bit
        } else bits = (data >> 7) << display;
        held = display;
        data = (data << 1) & 0xff;
        flop ^= 1;
        frame[p + i] = this.pixelColor(((pixelMode | mc) >> 1) | bits, colors);
        if ((display !== 0 ? bits & PAIR_HIGH : bits) !== 0) foreground |= PIXEL_FIRST >> i;
      }
      this.srData = data;
      this.srMcFlop = flop;
      this.srColorBits = bits;
    }
    // The border overlays the canvas: the whole cycle, or the cut part of the cycle that has an edge of 38 columns.
    let open = PIXELS_ALL;
    if (mainBefore !== 0) {
      frame[p] = delayed[REG_BORDER]! & COLOR_BITS;
      const count = cutLeft ? BORDER_CUT_LEFT_PIXELS : PIXELS_PER_CYCLE;
      for (let i = 1; i < count; i++) frame[p + i] = regs[REG_BORDER]! & COLOR_BITS;
      open = cutLeft ? PIXEL_LAST : 0;
    } else if (k === BORDER_CUT_RIGHT_CYCLE && mainNow !== 0) {
      frame[p + PIXELS_PER_CYCLE - 1] = delayed[REG_BORDER]! & COLOR_BITS;
      open = PIXELS_ALL & ~PIXEL_LAST;
    }
    return (open << PIXELS_OPEN_SHIFT) | (foreground & open);
  }

  /** Loads sprite `n`'s shift register with its three data bytes, the first in the high bits (loadSpriteShiftRegister). */
  private loadSpriteSr(n: number): void {
    const data = this.spriteData;
    const at = n * SPRITE_BYTES;
    this.spriteSr[n] = (data[at]! << 16) | (data[at + 1]! << 8) | data[at + 2]!;
  }

  /**
   * The sprites' eight pixels of cycle `k` and their collisions (docs/designs/vic-ii.md, section 18), after the step's
   * canvas and border. `masks` is what `draw()` returned, or 0 where it did not run. Ported from drawSpritesSlowPath,
   * drawSpritePixel and checkCollisions of VICIISprites.cpp, and SET_SPRITE_PIXEL of VICII.h.
   */
  private drawSprites(k: number, masks: number): void {
    const before = this.table[k === 1 ? this.cyclesPerLine : k - 1]!;
    const n2 = (before >> VT_SPRITE_SHIFT) & 7;
    const kind = (before >> VT_PHI2_SHIFT) & 3;
    // Where the step is in a sprite's DMA: the sprite whose first byte the cycle before read, and the one whose third.
    const first = kind === VT_PHI2_SPRITE0 ? 1 << n2 : 0;
    const second = kind === VT_PHI2_SPRITE2 ? 1 << n2 : 0;
    let active = this.spriteSrActive;
    let enable = this.spriteDisplayDelayed;
    if ((active | enable | this.spriteDisplay) === 0) {
      // No sprite shows or starts: the one whose bytes are complete still takes them.
      if (second !== 0) this.loadSpriteSr(n2);
      return;
    }
    const regs = this.regs;
    const delayed = this.regsDelayed;
    const sr = this.spriteSr;
    const colorBits = this.spriteColorBits;
    const frame = this.frame;
    const p = this.line * this.frameWidth + (k - 1) * PIXELS_PER_CYCLE;
    const x = this.drawX[k]!;
    // The vertical blanking shows nothing: no sprite pixel reaches the frame there, and none meets the foreground.
    const shown = this.line > this.lastVblankLine && this.line < this.firstVblankLine ? masks : 0;
    const open = shown >> PIXELS_OPEN_SHIFT;
    const foreground = shown & PIXELS_ALL;
    // A write of the cycle before: a colour shows from the second pixel, X expansion and the priority from the seventh,
    // and the multicolour bit at the eighth, where a changed bit clears the sprite's flip-flop.
    let colors = delayed;
    let expand = delayed[REG_SPRITE_EXPAND_X]!;
    let priority = delayed[REG_SPRITE_PRIORITY]!;
    let multicolor = delayed[REG_SPRITE_MC]!;
    let freeze = second;
    let mcFlop = this.spriteMcFlop;
    let xFlop = this.spriteXFlop;
    // The step after a clear of $D01E: the sprites that meet in its first pixels set no bit of it and no IMMC.
    const held = (this.collisionClear & COLLISION_HOLD_SPRITE) !== 0 ? COLLISION_HOLD_PIXELS : 0;
    let spriteHits = 0;
    let dataHits = 0;
    for (let i = 0; i < PIXELS_PER_CYCLE; i++) {
      if (i === 1) colors = regs;
      else if (i === 2) active &= ~second;
      else if (i === 3) freeze = first | second;
      else if (i === 4) {
        if (second !== 0) this.loadSpriteSr(n2);
        enable = this.spriteDisplay;
      } else if (i === 6) {
        expand = regs[REG_SPRITE_EXPAND_X]!;
        priority = regs[REG_SPRITE_PRIORITY]!;
      } else if (i === 7) {
        mcFlop &= ~(multicolor ^ regs[REG_SPRITE_MC]!);
        multicolor = regs[REG_SPRITE_MC]!;
        freeze = first;
      }
      const todo = enable | active;
      if (todo === 0) continue;
      const pixel = PIXEL_FIRST >> i;
      let drawn = 0; // the sprites that have a pixel here
      for (let n = 0; n < VIC_SPRITE_COUNT; n++) {
        const bit = 1 << n;
        if ((todo & bit) === 0) continue;
        const frozen = (freeze & bit) !== 0;
        if ((active & bit) === 0) {
          // A displayed sprite's register starts where its X is the pixel's, with both flip-flops set.
          const spriteX =
            delayed[REG_SPRITE_X + 2 * n]! | (((delayed[REG_SPRITE_X_MSB]! >> n) & 1) << SPRITE_X_MSB_SHIFT);
          if (frozen || x + i !== spriteX) continue;
          active |= bit;
          xFlop |= bit;
          mcFlop |= bit;
        }
        if (!frozen) {
          if ((xFlop & bit) !== 0) {
            if ((multicolor & bit) !== 0) {
              if ((mcFlop & bit) !== 0) colorBits[n] = (sr[n]! >>> SPRITE_SR_TOP) & PAIR_BITS;
              mcFlop ^= bit;
            } else colorBits[n] = (sr[n]! >>> SPRITE_SR_TOP) & PAIR_HIGH;
            sr[n] = sr[n]! << 1;
            if (sr[n] === 0 && colorBits[n] === 0) active &= ~bit;
          }
          // An expanded sprite shifts at every second pixel.
          xFlop = (xFlop & bit) === 0 || (expand & bit) === 0 ? xFlop | bit : xFlop & ~bit;
        }
        const bits = colorBits[n]!;
        if (bits === 0) continue;
        // The lowest sprite owns the pixel, and shows where the border is open and the foreground is not in front.
        if (drawn === 0 && (open & pixel) !== 0 && ((foreground & pixel) === 0 || (priority & bit) === 0)) {
          const register =
            bits === PAIR_HIGH ? REG_SPRITE_COLOR + n : bits === SPRITE_PAIR_MC0 ? REG_SPRITE_MC0 : REG_SPRITE_MC1;
          frame[p + i] = colors[register]! & COLOR_BITS;
        }
        drawn |= bit;
      }
      if (drawn === 0) continue;
      if ((drawn & (drawn - 1)) !== 0 && i >= held) spriteHits |= drawn;
      if ((foreground & pixel) !== 0) dataHits |= drawn;
    }
    this.spriteSrActive = active;
    this.spriteMcFlop = mcFlop;
    this.spriteXFlop = xFlop;
    // A collision sets its interrupt's bit only where its register was empty (Bauer 3.8.2 and 3.12).
    if (spriteHits !== 0) {
      if (this.spriteCollision === 0) this.irr |= IRR_SPRITE_COLLISION;
      this.spriteCollision |= spriteHits;
    }
    if (dataHits !== 0) {
      if (this.dataCollision === 0) this.irr |= IRR_DATA_COLLISION;
      this.dataCollision |= dataHits;
    }
    // The step after SprDisp is the one that still enables its first pixels with the display as it was before.
    if ((before & VT_MARK_SPR_DISP) !== 0) this.spriteDisplayDelayed = this.spriteDisplay;
  }

  /**
   * Fills the eight pixels of cycle `k` with the border colour: the first with the colour one step behind, so a colour
   * written in the cycle before shows from the second pixel.
   */
  private fillBorder(k: number): void {
    const q = (this.line * this.frameWidth + (k - 1) * PIXELS_PER_CYCLE) >> 2;
    const border = (this.regs[REG_BORDER]! & COLOR_BITS) * WORD_OF_COLOR;
    this.frame32[q] = (border & 0xffffff00) | (this.regsDelayed[REG_BORDER]! & COLOR_BITS);
    this.frame32[q + 1] = border;
  }

  /**
   * The eight pixels of a step that sees no write and either loads at its first pixel or shifts an empty register, in
   * a valid mode: two colours a cycle, or four colours in pairs of pixels where the mode takes two bits a pixel
   * (drawCanvasFastPath of VICIIDraw.cpp). `loads` is true when the sequencer loads in this step.
   */
  private drawFast(p: number, q: number, g: number, mode: number, loads: boolean): number {
    const regs = this.regs;
    if (loads) {
      this.srChar = (g >> G_CHAR_SHIFT) & 0xff;
      this.srColor = (g >> G_COLOR_SHIFT) & COLOR_BITS;
      this.srMcFlop = 1; // set by the load, then flipped eight times
    }
    const data = loads ? g & G_DATA : 0;
    const char = this.srChar;
    const color = this.srColor;
    this.srData = 0;
    if (mode === MC_BITMAP || (mode === MC_TEXT && (color & MC_FLAG) !== 0)) {
      const frame = this.frame;
      for (let i = 0; i < PIXELS_PER_CYCLE; i += 2) {
        const pixel = this.pixelColor(((mode | MC_FLAG) >> 1) | ((data >> (6 - i)) & PAIR_BITS), regs);
        frame[p + i] = pixel;
        frame[p + i + 1] = pixel;
      }
      this.srColorBits = data & PAIR_BITS;
      const high = data & PAIR_HIGH_BITS;
      return high | (high >> 1);
    }
    let one = color;
    let zero = regs[REG_BACKGROUND0]! & COLOR_BITS;
    if ((mode & CTRL1_BMM) !== 0) {
      one = char >> 4;
      zero = char & COLOR_BITS;
    } else if (mode === ECM_TEXT) zero = regs[REG_BACKGROUND0 + (char >> ECM_BACKGROUND_SHIFT)]! & COLOR_BITS;
    const base = zero * WORD_OF_COLOR;
    const flip = (one ^ zero) * WORD_OF_COLOR;
    this.frame32[q] = base ^ (flip & NIBBLE_MASKS[data >> 4]!);
    this.frame32[q + 1] = base ^ (flip & NIBBLE_MASKS[data & 0x0f]!);
    this.srColorBits = data & 1;
    return data;
  }

  /**
   * The colour of a pixel whose index is ECM, BMM, MCM and the MC flag shifted right by one, then its two colour bits:
   * the switch of drawCanvasPixel of VICIIDraw.cpp, with `colors` the registers its background colours are read from.
   * An invalid mode's pixels are black (Bauer 3.7.3).
   */
  private pixelColor(index: number, colors: Uint8Array): number {
    const bits = index & PAIR_BITS;
    switch (index >> 2) {
      case 0: // standard text, without and with the MC flag
      case 1:
      case 2: // multicolour text without the MC flag
        return (bits & 1) !== 0 ? this.srColor : colors[REG_BACKGROUND0]! & COLOR_BITS;
      case 3: // multicolour text with the MC flag: background colours 0 to 2, or the colour nibble's bits 0 to 2
        return bits === PAIR_BITS ? this.srColor & 7 : colors[REG_BACKGROUND0 + bits]! & COLOR_BITS;
      case 4: // standard bitmap
      case 5:
        return (bits & 1) !== 0 ? this.srChar >> 4 : this.srChar & COLOR_BITS;
      case 6: // multicolour bitmap
      case 7:
        if (bits === 0) return colors[REG_BACKGROUND0]! & COLOR_BITS;
        if (bits === 1) return this.srChar >> 4;
        return bits === 2 ? this.srChar & COLOR_BITS : this.srColor;
      case 8: // ECM text
      case 9:
        if ((bits & 1) !== 0) return this.srColor;
        return colors[REG_BACKGROUND0 + (this.srChar >> ECM_BACKGROUND_SHIFT)]! & COLOR_BITS;
      default:
        return 0;
    }
  }

  /** Latches LPX and LPY, sets ILP and ends the frame's triggers (Bauer 3.11 and 3.12). */
  private triggerLightPen(x: number, y: number): void {
    this.lpX = x;
    this.lpY = y;
    this.irr |= IRR_LIGHT_PEN;
    this.lpTriggered = 1;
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

  /**
   * A read by the CPU (peek of VICIIMemory.cpp): the byte `peek()` returns, which the read leaves on the data bus,
   * and a read of `$D01E` or `$D01F` clears that register at the end of the next step.
   */
  read(register: number): number {
    const r = register & 0x3f;
    const value = this.peek(r);
    if (r === REG_SPRITE_COLLISION) this.collisionClear |= COLLISION_CLEAR_SPRITE;
    else if (r === REG_DATA_COLLISION) this.collisionClear |= COLLISION_CLEAR_DATA;
    this.driveBus(value);
    return value;
  }

  /**
   * The CPU's access to a register leaves `value` on the data bus of the cycle's second phase, which is also the
   * first or third byte of a sprite whose cycle this is until the sprite's DMA reads the byte itself.
   */
  private driveBus(value: number): void {
    this.busPhi2 = value;
    const e = this.table[this.lineCycle]!;
    if ((e & PHI2_SPRITE) !== 0) {
      const third = ((e >> VT_PHI2_SHIFT) & 3) === VT_PHI2_SPRITE0 ? 0 : 2;
      this.spriteData[((e >> VT_SPRITE_SHIFT) & 7) * SPRITE_BYTES + third] = value;
    }
  }

  /** What a read of `register` returns, without a read's side effects (spypeek of VICIIMemory.cpp). */
  peek(register: number): number {
    const r = register & 0x3f;
    const regs = this.regs;
    switch (r) {
      case REG_CTRL1:
        return (regs[REG_CTRL1]! & ~CTRL1_RST8) | ((this.raster & 0x100) >> 1);
      case REG_RASTER:
        return this.raster & 0xff;
      case REG_LPX:
        return this.lpX;
      case REG_LPY:
        return this.lpY;
      case REG_SPRITE_COLLISION:
        return this.spriteCollision;
      case REG_DATA_COLLISION:
        return this.dataCollision;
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
    this.driveBus(v); // poke of VICIIMemory.cpp: a write to any register leaves its byte on the data bus
    switch (r) {
      case REG_SPRITE_EXPAND_Y:
        // poke of VICIIMemory.cpp: a cleared MxYE bit sets its flip-flop, and is remembered for the crunch of Bauer
        // 3.8 rule 7a where the flip-flop was clear.
        this.regs[REG_SPRITE_EXPAND_Y] = v;
        this.regsPending = 1;
        this.spriteCrunch = ~v & ~this.spriteExp & 0xff;
        this.spriteExp |= ~v & 0xff;
        break;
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
    this.u8[VIC_SPRITE_DISPLAY] = this.spriteDisplay;
    this.u8[VIC_SPRITE_DISPLAY_DELAYED] = this.spriteDisplayDelayed;
    this.u8[VIC_SPRITE_SR_ACTIVE] = this.spriteSrActive;
    this.u8[VIC_SPRITE_MC_FLOP] = this.spriteMcFlop;
    this.u8[VIC_SPRITE_X_FLOP] = this.spriteXFlop;
    for (let n = 0; n < VIC_SPRITE_COUNT; n++) {
      const sr = this.spriteSr[n]!;
      const at = VIC_SPRITE_SR + n * SPRITE_SR_BYTES;
      this.u8[at] = sr & 0xff;
      this.u8[at + 1] = (sr >>> 8) & 0xff;
      this.u8[at + 2] = (sr >>> 16) & 0xff;
      this.u8[at + 3] = sr >>> 24;
      this.u8[VIC_SPRITE_COLOR_BITS + n] = this.spriteColorBits[n]!;
    }
    this.u8[VIC_SPRITE_EXP] = this.spriteExp;
    this.u8[VIC_SPRITE_CRUNCH] = this.spriteCrunch;
    this.u8[VIC_SPRITE_COLLISION] = this.spriteCollision;
    this.u8[VIC_DATA_COLLISION] = this.dataCollision;
    this.u8[VIC_COLLISION_CLEAR] = this.collisionClear;
    this.u8[VIC_BUS_PHI2] = this.busPhi2;
    this.u16[VIC_VC / 2] = this.vc;
    this.u16[VIC_VC_BASE / 2] = this.vcBase;
    this.u8[VIC_RC] = this.rc;
    this.u8[VIC_VMLI] = this.vmli;
    this.u8[VIC_DISPLAY_STATE] = this.displayState;
    this.u8[VIC_REGS_PENDING] = this.regsPending;
    this.u8[VIC_SR_DATA] = this.srData;
    this.u8[VIC_SR_CHAR] = this.srChar;
    this.u8[VIC_SR_COLOR] = this.srColor;
    this.u8[VIC_SR_MC_FLOP] = this.srMcFlop;
    this.u8[VIC_SR_COLOR_BITS] = this.srColorBits;
    this.u8[VIC_LP_X] = this.lpX;
    this.u8[VIC_LP_Y] = this.lpY;
    this.u8[VIC_LP_LINES] = this.lpLines;
    this.u8[VIC_LP_EDGE] = this.lpEdge;
    this.u8[VIC_LP_TRIGGERED] = this.lpTriggered;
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
    for (let n = 0; n < VIC_SPRITE_COUNT; n++) {
      if (this.spriteMc[n]! > MC_MASK) throw new Error(`'VIC ' block holds MC ${this.spriteMc[n]} of sprite ${n}`);
      if (this.spriteMcBase[n]! > MC_MASK) {
        throw new Error(`'VIC ' block holds MCBASE ${this.spriteMcBase[n]} of sprite ${n}`);
      }
    }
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
    this.spriteDisplay = this.u8[VIC_SPRITE_DISPLAY]!;
    this.spriteDisplayDelayed = this.u8[VIC_SPRITE_DISPLAY_DELAYED]!;
    this.spriteSrActive = this.u8[VIC_SPRITE_SR_ACTIVE]!;
    this.spriteMcFlop = this.u8[VIC_SPRITE_MC_FLOP]!;
    this.spriteXFlop = this.u8[VIC_SPRITE_X_FLOP]!;
    for (let n = 0; n < VIC_SPRITE_COUNT; n++) {
      const at = VIC_SPRITE_SR + n * SPRITE_SR_BYTES;
      this.spriteSr[n] = this.u8[at]! | (this.u8[at + 1]! << 8) | (this.u8[at + 2]! << 16) | (this.u8[at + 3]! << 24);
      this.spriteColorBits[n] = this.u8[VIC_SPRITE_COLOR_BITS + n]! & PAIR_BITS;
    }
    this.spriteExp = this.u8[VIC_SPRITE_EXP]!;
    this.spriteCrunch = this.u8[VIC_SPRITE_CRUNCH]!;
    this.spriteCollision = this.u8[VIC_SPRITE_COLLISION]!;
    this.dataCollision = this.u8[VIC_DATA_COLLISION]!;
    this.collisionClear = this.u8[VIC_COLLISION_CLEAR]! & COLLISION_STATE_MASK;
    this.busPhi2 = this.u8[VIC_BUS_PHI2]!;
    this.vc = this.u16[VIC_VC / 2]! & VC_MASK;
    this.vcBase = this.u16[VIC_VC_BASE / 2]! & VC_MASK;
    this.rc = this.u8[VIC_RC]! & RC_LAST;
    this.vmli = vmli;
    this.displayState = this.u8[VIC_DISPLAY_STATE]! & DISPLAY_STATE_MASK;
    this.regsPending = this.u8[VIC_REGS_PENDING]! & 1;
    this.srData = this.u8[VIC_SR_DATA]!;
    this.srChar = this.u8[VIC_SR_CHAR]!;
    this.srColor = this.u8[VIC_SR_COLOR]! & COLOR_BITS;
    this.srMcFlop = this.u8[VIC_SR_MC_FLOP]! & 1;
    this.srColorBits = this.u8[VIC_SR_COLOR_BITS]! & PAIR_BITS;
    this.lpX = this.u8[VIC_LP_X]!;
    this.lpY = this.u8[VIC_LP_Y]!;
    this.lpLines = this.u8[VIC_LP_LINES]! & LP_SOURCES;
    this.lpEdge = this.u8[VIC_LP_EDGE]! & 1;
    this.lpTriggered = this.u8[VIC_LP_TRIGGERED]! & 1;
    this.g1 = (this.u8[VIC_G1]! | (this.u8[VIC_G1 + 1]! << 8) | (this.u8[VIC_G1 + 2]! << 16)) & G_MASK;
    this.g2 = (this.u8[VIC_G2]! | (this.u8[VIC_G2 + 1]! << 8) | (this.u8[VIC_G2 + 2]! << 16)) & G_MASK;
    const border = this.u8[VIC_BORDER]!;
    this.borderMain = (border & BORDER_MAIN) !== 0 ? 1 : 0;
    this.borderVertical = (border & BORDER_VERTICAL) !== 0 ? 1 : 0;
    this.borderSetCond = (border & BORDER_SET_COND) !== 0 ? 1 : 0;
  }
}
