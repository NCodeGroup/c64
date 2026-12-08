// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The VIC-II's cycle lookup compiled into one number per cycle, which the VIC-II's step reads with one index
// (docs/designs/vic-ii.md, section 4).

import type { VicCycle } from '../lookups/vic-cycles.ts';

export const VT_BA_SPRITES = 0xff; // bits 0-7: the sprites whose DMA pulls BA low in this cycle
export const VT_BA_BAD_LINE = 0x100; // bit 8
export const VT_PHI1_SHIFT = 9; // 3 bits
export const VT_PHI1_IDLE = 0;
export const VT_PHI1_REFRESH = 1;
export const VT_PHI1_G = 2;
export const VT_PHI1_POINTER = 3;
export const VT_PHI1_SPRITE = 4;
export const VT_SPRITE_SHIFT = 12; // 3 bits: the sprite of a p or s access
export const VT_PHI2_SHIFT = 15; // 2 bits
export const VT_PHI2_NONE = 0;
export const VT_PHI2_C = 1;
export const VT_PHI2_SPRITE0 = 2;
export const VT_PHI2_SPRITE2 = 3;
export const VT_MARK_VC = 1 << 17;
export const VT_MARK_SPR_CRUNCH = 1 << 18;
export const VT_MARK_MCBASE = 1 << 19;
export const VT_MARK_BRD_L1 = 1 << 20;
export const VT_MARK_BRD_L0 = 1 << 21;
export const VT_MARK_SPR_DMA = 1 << 22;
export const VT_MARK_BRD_R0 = 1 << 23;
export const VT_MARK_SPR_EXP = 1 << 24;
export const VT_MARK_BRD_R1 = 1 << 25;
export const VT_MARK_SPR_DISP = 1 << 26;
export const VT_MARK_RC = 1 << 27;

const MARK_BITS: Readonly<Record<string, number>> = {
  VC: VT_MARK_VC,
  SprCrunch: VT_MARK_SPR_CRUNCH,
  'MCBASE<-MC': VT_MARK_MCBASE,
  BrdL1: VT_MARK_BRD_L1,
  BrdL0: VT_MARK_BRD_L0,
  SprDma: VT_MARK_SPR_DMA,
  BrdR0: VT_MARK_BRD_R0,
  SprExp: VT_MARK_SPR_EXP,
  BrdR1: VT_MARK_BRD_R1,
  SprDisp: VT_MARK_SPR_DISP,
  RC: VT_MARK_RC,
};

/** One entry per cycle at the index of the cycle's number; entry 0 is 0. Throws on a row it cannot encode. */
export function compileVicTable(cycles: readonly VicCycle[]): Uint32Array {
  const table = new Uint32Array(cycles.length + 1);
  for (let i = 0; i < cycles.length; i++) {
    const row = cycles[i]!;
    const where = `VIC cycle row ${i} (cycle ${row.cycle})`;
    if (row.cycle !== i + 1) throw new Error(`${where}: the cycle number is not ${i + 1}`);
    let entry = 0;

    // The first phase.
    let phi1Kind: number;
    let phi1Sprite = -1;
    let phi1Half = -1;
    const pointer = /^p([0-7])$/.exec(row.phi1);
    const data = /^s([0-7])\.1$/.exec(row.phi1);
    if (row.phi1 === 'i') phi1Kind = VT_PHI1_IDLE;
    else if (row.phi1 === 'r') phi1Kind = VT_PHI1_REFRESH;
    else if (row.phi1 === 'g') phi1Kind = VT_PHI1_G;
    else if (pointer) {
      phi1Kind = VT_PHI1_POINTER;
      phi1Sprite = Number(pointer[1]);
      phi1Half = 0;
    } else if (data) {
      phi1Kind = VT_PHI1_SPRITE;
      phi1Sprite = Number(data[1]);
      phi1Half = 2;
    } else throw new Error(`${where}: phi1 '${row.phi1}' is not one the table encodes`);
    entry |= phi1Kind << VT_PHI1_SHIFT;
    if (phi1Sprite >= 0) entry |= phi1Sprite << VT_SPRITE_SHIFT;

    // The second phase.
    let phi2Kind: number;
    const sprite0 = /^s([0-7])\.0$/.exec(row.phi2);
    const sprite2 = /^s([0-7])\.2$/.exec(row.phi2);
    if (row.phi2 === '-') phi2Kind = VT_PHI2_NONE;
    else if (row.phi2 === 'c') phi2Kind = VT_PHI2_C;
    else if (sprite0) {
      phi2Kind = VT_PHI2_SPRITE0;
      const sprite = Number(sprite0[1]);
      if (phi1Kind !== VT_PHI1_POINTER || phi1Sprite !== sprite) {
        throw new Error(`${where}: phi2 '${row.phi2}' needs phi1 'p${sprite}', not '${row.phi1}'`);
      }
    } else if (sprite2) {
      phi2Kind = VT_PHI2_SPRITE2;
      const sprite = Number(sprite2[1]);
      if (phi1Kind !== VT_PHI1_SPRITE || phi1Sprite !== sprite) {
        throw new Error(`${where}: phi2 '${row.phi2}' needs phi1 's${sprite}.1', not '${row.phi1}'`);
      }
    } else throw new Error(`${where}: phi2 '${row.phi2}' is not one the table encodes`);
    if (phi1Half >= 0 && phi2Kind !== (phi1Half === 0 ? VT_PHI2_SPRITE0 : VT_PHI2_SPRITE2)) {
      throw new Error(`${where}: phi1 '${row.phi1}' is not paired with its second phase, phi2 '${row.phi2}'`);
    }
    entry |= phi2Kind << VT_PHI2_SHIFT;

    // BA.
    if (row.baBadLine) entry |= VT_BA_BAD_LINE;
    for (const sprite of row.baSprites) {
      if (!Number.isInteger(sprite) || sprite < 0 || sprite > 7) {
        throw new Error(`${where}: baSprites has sprite ${sprite}, which is not 0 to 7`);
      }
      entry |= 1 << sprite;
    }

    // The marks.
    for (const mark of row.marks) {
      const bit = Object.hasOwn(MARK_BITS, mark) ? MARK_BITS[mark] : undefined;
      if (bit === undefined) throw new Error(`${where}: the mark '${mark}' is not one the table encodes`);
      entry |= bit;
    }

    table[i + 1] = entry;
  }
  return table;
}
