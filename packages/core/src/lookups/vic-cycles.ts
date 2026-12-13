// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// What the VIC-II does on the bus in each cycle of a raster line, for the 6569, the 6567R8 and the 6567R56A.
//
// Source: docs/references/vic-ii-models.md, section "VICE per-half-cycle tables", condensed from VICE's
// vice/src/viciisc/vicii-chip-model.c (GPL-2.0-or-later by its own header); all three tables equal that file at
// VICE's tag 3.10.0, commit 4d283a2e7dd59b7e378524878e81ecc7826b700c, row for row. It is an emulator's model built on
// hardware tests, not Commodore's documentation. docs/references/vic-ii-bauer.md, section 3.6.3, has Christian
// Bauer's timing diagrams, which agree on the 6569's accesses.
//
// Each row is one cycle, numbered from 1 as Bauer numbers them:
// - `x`: the X coordinate at the start of the cycle's first phase.
// - `phi1`: the access in the first phase: 'p<n>' a sprite pointer, 's<n>.<b>' byte b of sprite n's data, 'r' a
//   refresh, 'g' a graphics access, 'i' an idle access.
// - `phi2`: the access in the second phase, which the VIC-II makes only while it holds the bus: 'c' a video matrix
//   and colour access on a bad line, 's<n>.<b>' sprite data while that sprite's DMA is on, '-' none.
// - `baBadLine`: BA is low in this cycle when the line is a bad line.
// - `baSprites`: BA is low in this cycle when DMA is on for any of these sprites.
// - `marks`: the housekeeping of the cycle, named as VICE's table names it. A mark has no phase: the VIC-II's step
//   applies it in its cycle, or a register write that lands in the cycle does (docs/designs/vic-ii.md, section 5).
// BA goes low three cycles before the first access it is for, so the three-cycle warning is already in the rows.

export type VicPhi1 = 'r' | 'g' | 'i' | `p${number}` | `s${number}.${number}`;
export type VicPhi2 = '-' | 'c' | `s${number}.${number}`;

export interface VicCycle {
  readonly cycle: number;
  readonly x: number;
  readonly phi1: VicPhi1;
  readonly phi2: VicPhi2;
  readonly baBadLine: boolean;
  readonly baSprites: readonly number[];
  readonly marks: readonly string[];
}

const NONE: readonly number[] = [];
const NO_MARKS: readonly string[] = [];

function vc(
  cycle: number,
  x: number,
  phi1: VicPhi1,
  phi2: VicPhi2,
  baBadLine: boolean,
  baSprites: readonly number[],
  marks: readonly string[] = NO_MARKS,
): VicCycle {
  return { cycle, x, phi1, phi2, baBadLine, baSprites, marks };
}

export const VIC_CYCLES_6569: readonly VicCycle[] = [
  vc(1, 0x194, 'p3', 's3.0', false, [3, 4]),
  vc(2, 0x19c, 's3.1', 's3.2', false, [3, 4, 5]),
  vc(3, 0x1a4, 'p4', 's4.0', false, [4, 5]),
  vc(4, 0x1ac, 's4.1', 's4.2', false, [4, 5, 6]),
  vc(5, 0x1b4, 'p5', 's5.0', false, [5, 6]),
  vc(6, 0x1bc, 's5.1', 's5.2', false, [5, 6, 7]),
  vc(7, 0x1c4, 'p6', 's6.0', false, [6, 7]),
  vc(8, 0x1cc, 's6.1', 's6.2', false, [6, 7]),
  vc(9, 0x1d4, 'p7', 's7.0', false, [7]),
  vc(10, 0x1dc, 's7.1', 's7.2', false, [7]),
  vc(11, 0x1e4, 'r', '-', false, NONE),
  vc(12, 0x1ec, 'r', '-', true, NONE),
  vc(13, 0x1f4, 'r', '-', true, NONE),
  vc(14, 0x004, 'r', '-', true, NONE, ['VC']),
  vc(15, 0x00c, 'r', 'c', true, NONE, ['SprCrunch']),
  vc(16, 0x014, 'g', 'c', true, NONE, ['MCBASE<-MC']),
  vc(17, 0x01c, 'g', 'c', true, NONE, ['BrdL1']),
  vc(18, 0x024, 'g', 'c', true, NONE, ['BrdL0']),
  vc(19, 0x02c, 'g', 'c', true, NONE),
  vc(20, 0x034, 'g', 'c', true, NONE),
  vc(21, 0x03c, 'g', 'c', true, NONE),
  vc(22, 0x044, 'g', 'c', true, NONE),
  vc(23, 0x04c, 'g', 'c', true, NONE),
  vc(24, 0x054, 'g', 'c', true, NONE),
  vc(25, 0x05c, 'g', 'c', true, NONE),
  vc(26, 0x064, 'g', 'c', true, NONE),
  vc(27, 0x06c, 'g', 'c', true, NONE),
  vc(28, 0x074, 'g', 'c', true, NONE),
  vc(29, 0x07c, 'g', 'c', true, NONE),
  vc(30, 0x084, 'g', 'c', true, NONE),
  vc(31, 0x08c, 'g', 'c', true, NONE),
  vc(32, 0x094, 'g', 'c', true, NONE),
  vc(33, 0x09c, 'g', 'c', true, NONE),
  vc(34, 0x0a4, 'g', 'c', true, NONE),
  vc(35, 0x0ac, 'g', 'c', true, NONE),
  vc(36, 0x0b4, 'g', 'c', true, NONE),
  vc(37, 0x0bc, 'g', 'c', true, NONE),
  vc(38, 0x0c4, 'g', 'c', true, NONE),
  vc(39, 0x0cc, 'g', 'c', true, NONE),
  vc(40, 0x0d4, 'g', 'c', true, NONE),
  vc(41, 0x0dc, 'g', 'c', true, NONE),
  vc(42, 0x0e4, 'g', 'c', true, NONE),
  vc(43, 0x0ec, 'g', 'c', true, NONE),
  vc(44, 0x0f4, 'g', 'c', true, NONE),
  vc(45, 0x0fc, 'g', 'c', true, NONE),
  vc(46, 0x104, 'g', 'c', true, NONE),
  vc(47, 0x10c, 'g', 'c', true, NONE),
  vc(48, 0x114, 'g', 'c', true, NONE),
  vc(49, 0x11c, 'g', 'c', true, NONE),
  vc(50, 0x124, 'g', 'c', true, NONE),
  vc(51, 0x12c, 'g', 'c', true, NONE),
  vc(52, 0x134, 'g', 'c', true, NONE),
  vc(53, 0x13c, 'g', 'c', true, NONE),
  vc(54, 0x144, 'g', 'c', true, NONE),
  vc(55, 0x14c, 'g', '-', false, [0], ['SprDma']),
  vc(56, 0x154, 'i', '-', false, [0], ['SprDma', 'BrdR0', 'SprExp']),
  vc(57, 0x15c, 'i', '-', false, [0, 1], ['BrdR1']),
  vc(58, 0x164, 'p0', 's0.0', false, [0, 1], ['SprDisp', 'RC']),
  vc(59, 0x16c, 's0.1', 's0.2', false, [0, 1, 2]),
  vc(60, 0x174, 'p1', 's1.0', false, [1, 2]),
  vc(61, 0x17c, 's1.1', 's1.2', false, [1, 2, 3]),
  vc(62, 0x184, 'p2', 's2.0', false, [2, 3]),
  vc(63, 0x18c, 's2.1', 's2.2', false, [2, 3, 4]),
];

export const VIC_CYCLES_6567R8: readonly VicCycle[] = [
  vc(1, 0x19c, 's3.1', 's3.2', false, [3, 4, 5]),
  vc(2, 0x1a4, 'p4', 's4.0', false, [4, 5]),
  vc(3, 0x1ac, 's4.1', 's4.2', false, [4, 5, 6]),
  vc(4, 0x1b4, 'p5', 's5.0', false, [5, 6]),
  vc(5, 0x1bc, 's5.1', 's5.2', false, [5, 6, 7]),
  vc(6, 0x1c4, 'p6', 's6.0', false, [6, 7]),
  vc(7, 0x1cc, 's6.1', 's6.2', false, [6, 7]),
  vc(8, 0x1d4, 'p7', 's7.0', false, [7]),
  vc(9, 0x1dc, 's7.1', 's7.2', false, [7]),
  vc(10, 0x1e4, 'i', '-', false, NONE),
  vc(11, 0x1ec, 'r', '-', false, NONE),
  vc(12, 0x1f4, 'r', '-', true, NONE),
  vc(13, 0x1fc, 'r', '-', true, NONE),
  vc(14, 0x004, 'r', '-', true, NONE, ['VC']),
  vc(15, 0x00c, 'r', 'c', true, NONE, ['SprCrunch']),
  vc(16, 0x014, 'g', 'c', true, NONE, ['MCBASE<-MC']),
  vc(17, 0x01c, 'g', 'c', true, NONE, ['BrdL1']),
  vc(18, 0x024, 'g', 'c', true, NONE, ['BrdL0']),
  vc(19, 0x02c, 'g', 'c', true, NONE),
  vc(20, 0x034, 'g', 'c', true, NONE),
  vc(21, 0x03c, 'g', 'c', true, NONE),
  vc(22, 0x044, 'g', 'c', true, NONE),
  vc(23, 0x04c, 'g', 'c', true, NONE),
  vc(24, 0x054, 'g', 'c', true, NONE),
  vc(25, 0x05c, 'g', 'c', true, NONE),
  vc(26, 0x064, 'g', 'c', true, NONE),
  vc(27, 0x06c, 'g', 'c', true, NONE),
  vc(28, 0x074, 'g', 'c', true, NONE),
  vc(29, 0x07c, 'g', 'c', true, NONE),
  vc(30, 0x084, 'g', 'c', true, NONE),
  vc(31, 0x08c, 'g', 'c', true, NONE),
  vc(32, 0x094, 'g', 'c', true, NONE),
  vc(33, 0x09c, 'g', 'c', true, NONE),
  vc(34, 0x0a4, 'g', 'c', true, NONE),
  vc(35, 0x0ac, 'g', 'c', true, NONE),
  vc(36, 0x0b4, 'g', 'c', true, NONE),
  vc(37, 0x0bc, 'g', 'c', true, NONE),
  vc(38, 0x0c4, 'g', 'c', true, NONE),
  vc(39, 0x0cc, 'g', 'c', true, NONE),
  vc(40, 0x0d4, 'g', 'c', true, NONE),
  vc(41, 0x0dc, 'g', 'c', true, NONE),
  vc(42, 0x0e4, 'g', 'c', true, NONE),
  vc(43, 0x0ec, 'g', 'c', true, NONE),
  vc(44, 0x0f4, 'g', 'c', true, NONE),
  vc(45, 0x0fc, 'g', 'c', true, NONE),
  vc(46, 0x104, 'g', 'c', true, NONE),
  vc(47, 0x10c, 'g', 'c', true, NONE),
  vc(48, 0x114, 'g', 'c', true, NONE),
  vc(49, 0x11c, 'g', 'c', true, NONE),
  vc(50, 0x124, 'g', 'c', true, NONE),
  vc(51, 0x12c, 'g', 'c', true, NONE),
  vc(52, 0x134, 'g', 'c', true, NONE),
  vc(53, 0x13c, 'g', 'c', true, NONE),
  vc(54, 0x144, 'g', 'c', true, NONE),
  vc(55, 0x14c, 'g', '-', false, NONE),
  vc(56, 0x154, 'i', '-', false, [0], ['SprDma', 'BrdR0', 'SprExp']),
  vc(57, 0x15c, 'i', '-', false, [0], ['SprDma', 'BrdR1']),
  vc(58, 0x164, 'i', '-', false, [0, 1], ['RC']),
  vc(59, 0x16c, 'p0', 's0.0', false, [0, 1], ['SprDisp']),
  vc(60, 0x174, 's0.1', 's0.2', false, [0, 1, 2]),
  vc(61, 0x17c, 'p1', 's1.0', false, [1, 2]),
  vc(62, 0x184, 's1.1', 's1.2', false, [1, 2, 3]),
  // docs/references/vic-ii-models.md gives cycles 62 and 63 the same x, 0x184; the summary does not say why.
  vc(63, 0x184, 'p2', 's2.0', false, [2, 3]),
  vc(64, 0x18c, 's2.1', 's2.2', false, [2, 3, 4]),
  vc(65, 0x194, 'p3', 's3.0', false, [3, 4]),
];

export const VIC_CYCLES_6567R56A: readonly VicCycle[] = [
  vc(1, 0x19c, 'p3', 's3.0', false, [3, 4]),
  vc(2, 0x1a4, 's3.1', 's3.2', false, [3, 4, 5]),
  vc(3, 0x1ac, 'p4', 's4.0', false, [4, 5]),
  vc(4, 0x1b4, 's4.1', 's4.2', false, [4, 5, 6]),
  vc(5, 0x1bc, 'p5', 's5.0', false, [5, 6]),
  vc(6, 0x1c4, 's5.1', 's5.2', false, [5, 6, 7]),
  vc(7, 0x1cc, 'p6', 's6.0', false, [6, 7]),
  vc(8, 0x1d4, 's6.1', 's6.2', false, [6, 7]),
  vc(9, 0x1dc, 'p7', 's7.0', false, [7]),
  vc(10, 0x1e4, 's7.1', 's7.2', false, [7]),
  vc(11, 0x1ec, 'r', '-', false, NONE),
  vc(12, 0x1f4, 'r', '-', true, NONE),
  vc(13, 0x1fc, 'r', '-', true, NONE),
  vc(14, 0x004, 'r', '-', true, NONE, ['VC']),
  vc(15, 0x00c, 'r', 'c', true, NONE, ['SprCrunch']),
  vc(16, 0x014, 'g', 'c', true, NONE, ['MCBASE<-MC']),
  vc(17, 0x01c, 'g', 'c', true, NONE, ['BrdL1']),
  vc(18, 0x024, 'g', 'c', true, NONE, ['BrdL0']),
  vc(19, 0x02c, 'g', 'c', true, NONE),
  vc(20, 0x034, 'g', 'c', true, NONE),
  vc(21, 0x03c, 'g', 'c', true, NONE),
  vc(22, 0x044, 'g', 'c', true, NONE),
  vc(23, 0x04c, 'g', 'c', true, NONE),
  vc(24, 0x054, 'g', 'c', true, NONE),
  vc(25, 0x05c, 'g', 'c', true, NONE),
  vc(26, 0x064, 'g', 'c', true, NONE),
  vc(27, 0x06c, 'g', 'c', true, NONE),
  vc(28, 0x074, 'g', 'c', true, NONE),
  vc(29, 0x07c, 'g', 'c', true, NONE),
  vc(30, 0x084, 'g', 'c', true, NONE),
  vc(31, 0x08c, 'g', 'c', true, NONE),
  vc(32, 0x094, 'g', 'c', true, NONE),
  vc(33, 0x09c, 'g', 'c', true, NONE),
  vc(34, 0x0a4, 'g', 'c', true, NONE),
  vc(35, 0x0ac, 'g', 'c', true, NONE),
  vc(36, 0x0b4, 'g', 'c', true, NONE),
  vc(37, 0x0bc, 'g', 'c', true, NONE),
  vc(38, 0x0c4, 'g', 'c', true, NONE),
  vc(39, 0x0cc, 'g', 'c', true, NONE),
  vc(40, 0x0d4, 'g', 'c', true, NONE),
  vc(41, 0x0dc, 'g', 'c', true, NONE),
  vc(42, 0x0e4, 'g', 'c', true, NONE),
  vc(43, 0x0ec, 'g', 'c', true, NONE),
  vc(44, 0x0f4, 'g', 'c', true, NONE),
  vc(45, 0x0fc, 'g', 'c', true, NONE),
  vc(46, 0x104, 'g', 'c', true, NONE),
  vc(47, 0x10c, 'g', 'c', true, NONE),
  vc(48, 0x114, 'g', 'c', true, NONE),
  vc(49, 0x11c, 'g', 'c', true, NONE),
  vc(50, 0x124, 'g', 'c', true, NONE),
  vc(51, 0x12c, 'g', 'c', true, NONE),
  vc(52, 0x134, 'g', 'c', true, NONE),
  vc(53, 0x13c, 'g', 'c', true, NONE),
  vc(54, 0x144, 'g', 'c', true, NONE),
  vc(55, 0x14c, 'g', '-', false, NONE),
  vc(56, 0x154, 'i', '-', false, [0], ['SprDma', 'BrdR0', 'SprExp']),
  vc(57, 0x15c, 'i', '-', false, [0], ['SprDma', 'BrdR1']),
  vc(58, 0x164, 'i', '-', false, [0, 1], ['SprDisp', 'RC']),
  vc(59, 0x16c, 'p0', 's0.0', false, [0, 1]),
  vc(60, 0x174, 's0.1', 's0.2', false, [0, 1, 2]),
  vc(61, 0x17c, 'p1', 's1.0', false, [1, 2]),
  vc(62, 0x184, 's1.1', 's1.2', false, [1, 2, 3]),
  vc(63, 0x18c, 'p2', 's2.0', false, [2, 3]),
  vc(64, 0x194, 's2.1', 's2.2', false, [2, 3, 4]),
];

/** The pixels of one cycle: "8 pixels make one clock cycle" (docs/references/vic-ii-bauer.md, section 3.4). */
export const PIXELS_PER_CYCLE = 8;

/**
 * Lines, cycles and the visible window of each chip, from the tables of section 3.4 of Bauer's article
 * (docs/references/vic-ii-bauer.md). X coordinates are the chip's own, not columns of the core's frame.
 */
export interface VicGeometry {
  readonly standard: 'PAL-B' | 'NTSC-M';
  readonly lines: number;
  readonly cyclesPerLine: number;
  readonly visibleLines: number;
  readonly visiblePixelsPerLine: number;
  readonly firstVblankLine: number;
  readonly lastVblankLine: number;
  readonly firstX: number;
  readonly firstVisibleX: number;
  readonly lastVisibleX: number;
  readonly cycles: readonly VicCycle[];
}

export const VIC_GEOMETRY = {
  '6569': {
    standard: 'PAL-B',
    lines: 312,
    cyclesPerLine: 63,
    visibleLines: 284,
    visiblePixelsPerLine: 403,
    firstVblankLine: 300,
    lastVblankLine: 15,
    firstX: 0x194,
    firstVisibleX: 0x1e0,
    lastVisibleX: 0x17c,
    cycles: VIC_CYCLES_6569,
  },
  '6567R8': {
    standard: 'NTSC-M',
    lines: 263,
    cyclesPerLine: 65,
    visibleLines: 235,
    visiblePixelsPerLine: 418,
    firstVblankLine: 13,
    lastVblankLine: 40,
    firstX: 0x19c,
    firstVisibleX: 0x1e9,
    lastVisibleX: 0x18c,
    cycles: VIC_CYCLES_6567R8,
  },
  '6567R56A': {
    standard: 'NTSC-M',
    lines: 262,
    cyclesPerLine: 64,
    visibleLines: 234,
    visiblePixelsPerLine: 411,
    firstVblankLine: 13,
    lastVblankLine: 40,
    firstX: 0x19c,
    firstVisibleX: 0x1e8,
    lastVisibleX: 0x184,
    cycles: VIC_CYCLES_6567R56A,
  },
} as const satisfies Record<string, VicGeometry>;

/**
 * The table each model the machine offers uses. The 8562 uses the 6567R8's table by the summary's own words. That
 * the 8565 uses the 6569's is implied by its 312 lines of 63 cycles and stated nowhere: UNCONFIRMED until E5 runs
 * VICE's VIC-II test programs on it.
 */
export const VIC_TABLE_OF_MODEL = {
  '6569': '6569',
  '8565': '6569',
  '6567R8': '6567R8',
  '8562': '6567R8',
  '6567R56A': '6567R56A',
} as const satisfies Record<string, keyof typeof VIC_GEOMETRY>;
