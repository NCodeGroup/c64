// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { VIC_CYCLES_6567R56A, VIC_CYCLES_6567R8, VIC_CYCLES_6569 } from '../../packages/core/src/lookups/vic-cycles.ts';
import type { VicCycle } from '../../packages/core/src/lookups/vic-cycles.ts';
import * as T from '../../packages/core/src/vic/vic-table.ts';

const MARKS: readonly (readonly [string, number])[] = [
  ['VC', T.VT_MARK_VC],
  ['SprCrunch', T.VT_MARK_SPR_CRUNCH],
  ['MCBASE<-MC', T.VT_MARK_MCBASE],
  ['BrdL1', T.VT_MARK_BRD_L1],
  ['BrdL0', T.VT_MARK_BRD_L0],
  ['SprDma', T.VT_MARK_SPR_DMA],
  ['BrdR0', T.VT_MARK_BRD_R0],
  ['SprExp', T.VT_MARK_SPR_EXP],
  ['BrdR1', T.VT_MARK_BRD_R1],
  ['SprDisp', T.VT_MARK_SPR_DISP],
  ['RC', T.VT_MARK_RC],
];

interface Decoded {
  readonly baBadLine: boolean;
  readonly baSprites: number[];
  readonly phi1Kind: number;
  readonly phi1Sprite: number | null;
  readonly phi2Kind: number;
  readonly marks: string[];
}

function decode(entry: number): Decoded {
  const phi1Kind = (entry >>> T.VT_PHI1_SHIFT) & 7;
  const baSprites: number[] = [];
  for (let s = 0; s < 8; s++) if (entry & (1 << s)) baSprites.push(s);
  return {
    baBadLine: (entry & T.VT_BA_BAD_LINE) !== 0,
    baSprites,
    phi1Kind,
    phi1Sprite:
      phi1Kind === T.VT_PHI1_POINTER || phi1Kind === T.VT_PHI1_SPRITE ? (entry >>> T.VT_SPRITE_SHIFT) & 7 : null,
    phi2Kind: (entry >>> T.VT_PHI2_SHIFT) & 3,
    marks: MARKS.filter(([, bit]) => (entry & bit) !== 0).map(([name]) => name),
  };
}

function phi1KindOf(phi1: string): [number, number | null] {
  if (phi1 === 'i') return [T.VT_PHI1_IDLE, null];
  if (phi1 === 'r') return [T.VT_PHI1_REFRESH, null];
  if (phi1 === 'g') return [T.VT_PHI1_G, null];
  if (phi1.startsWith('p')) return [T.VT_PHI1_POINTER, Number(phi1[1])];
  return [T.VT_PHI1_SPRITE, Number(phi1[1])];
}

function phi2KindOf(phi2: string): number {
  if (phi2 === '-') return T.VT_PHI2_NONE;
  if (phi2 === 'c') return T.VT_PHI2_C;
  return phi2.endsWith('.0') ? T.VT_PHI2_SPRITE0 : T.VT_PHI2_SPRITE2;
}

describe('compileVicTable', () => {
  it('compiles all three tables, entry 0 is 0', () => {
    for (const rows of [VIC_CYCLES_6569, VIC_CYCLES_6567R8, VIC_CYCLES_6567R56A]) {
      const table = T.compileVicTable(rows);
      expect(table.length).toBe(rows.length + 1);
      expect(table[0]).toBe(0);
    }
  });

  it('decodes every 6569 entry back to its row', () => {
    const table = T.compileVicTable(VIC_CYCLES_6569);
    for (const row of VIC_CYCLES_6569) {
      const [kind, sprite] = phi1KindOf(row.phi1);
      expect(decode(table[row.cycle]!), `cycle ${row.cycle}`).toEqual({
        baBadLine: row.baBadLine,
        baSprites: [...row.baSprites].sort((a, b) => a - b),
        phi1Kind: kind,
        phi1Sprite: sprite,
        phi2Kind: phi2KindOf(row.phi2),
        marks: MARKS.map(([name]) => name).filter((name) => row.marks.includes(name)),
      });
    }
  });

  it('sets the bad line BA bit in cycles 12 to 54 and the c access in 15 to 54', () => {
    const table = T.compileVicTable(VIC_CYCLES_6569);
    for (let c = 1; c < table.length; c++) {
      const entry = table[c]!;
      expect((entry & T.VT_BA_BAD_LINE) !== 0, `BA ${c}`).toBe(c >= 12 && c <= 54);
      expect(((entry >>> T.VT_PHI2_SHIFT) & 3) === T.VT_PHI2_C, `c ${c}`).toBe(c >= 15 && c <= 54);
    }
  });

  it('puts the 6569 marks in their cycles', () => {
    const table = T.compileVicTable(VIC_CYCLES_6569);
    const expected: Readonly<Record<number, readonly string[]>> = {
      14: ['VC'],
      15: ['SprCrunch'],
      16: ['MCBASE<-MC'],
      17: ['BrdL1'],
      18: ['BrdL0'],
      55: ['SprDma'],
      56: ['SprDma', 'BrdR0', 'SprExp'],
      57: ['BrdR1'],
      58: ['SprDisp', 'RC'],
    };
    for (let c = 1; c < table.length; c++) {
      const want = MARKS.map(([name]) => name).filter((name) => (expected[c] ?? []).includes(name));
      expect(decode(table[c]!).marks, `cycle ${c}`).toEqual(want);
    }
  });

  describe('throws on a row it cannot encode', () => {
    const good = VIC_CYCLES_6569[0]!; // cycle 1: p3, s3.0
    const bad = (patch: Record<string, unknown>): VicCycle[] => [{ ...good, ...patch } as VicCycle];

    it('a wrong cycle number', () => {
      expect(() => T.compileVicTable(bad({ cycle: 2 }))).toThrow(/the cycle number is not 1/);
    });
    it('an unknown first phase', () => {
      expect(() => T.compileVicTable(bad({ phi1: 'x' }))).toThrow(/phi1/);
    });
    it('a first phase of byte 0', () => {
      expect(() => T.compileVicTable(bad({ phi1: 's3.0' }))).toThrow(/phi1/);
    });
    it('a second phase s.0 of another sprite', () => {
      expect(() => T.compileVicTable(bad({ phi1: 'p3', phi2: 's4.0' }))).toThrow(/phi2/);
    });
    it('a second phase s.2 after a pointer', () => {
      expect(() => T.compileVicTable(bad({ phi1: 'p3', phi2: 's3.2' }))).toThrow(/phi2/);
    });
    it('a pointer without its pair', () => {
      expect(() => T.compileVicTable(bad({ phi1: 'p3', phi2: '-' }))).toThrow(/paired/);
    });
    it('an unknown second phase', () => {
      expect(() => T.compileVicTable(bad({ phi2: 'x' }))).toThrow(/phi2 'x' is not one the table encodes/);
    });
    it('a sprite data access without its pair', () => {
      expect(() => T.compileVicTable(bad({ phi1: 's3.1', phi2: '-' }))).toThrow(/paired/);
    });
    it('a sprite 8 in baSprites', () => {
      expect(() => T.compileVicTable(bad({ baSprites: [8] }))).toThrow(/baSprites/);
    });
    it('an unknown mark', () => {
      expect(() => T.compileVicTable(bad({ marks: ['Nope'] }))).toThrow(/Nope/);
    });
  });
});
