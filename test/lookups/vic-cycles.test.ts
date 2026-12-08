// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  VIC_CYCLES_6567R56A,
  VIC_CYCLES_6567R8,
  VIC_CYCLES_6569,
  VIC_GEOMETRY,
  VIC_TABLE_OF_MODEL,
} from '../../packages/core/src/lookups/vic-cycles.ts';
import type { VicCycle } from '../../packages/core/src/lookups/vic-cycles.ts';

interface TableCase {
  readonly name: string;
  readonly table: readonly VicCycle[];
  readonly rows: number;
  readonly frameWidth: number;
  readonly lines: number;
  readonly geometry: keyof typeof VIC_GEOMETRY;
  /** The cycles whose x the source gives as the previous cycle's. */
  readonly xRepeats: readonly number[];
}

// docs/references/vic-ii-models.md, section "VICE per-half-cycle tables": in all three tables X wraps in cycle 14,
// which "starts at x=$004", and the 6567R8 table gives cycles 62 and 63 the same x, 0x184.
const X_AT_WRAP = 0x004;

const TABLES: readonly TableCase[] = [
  {
    name: 'VIC_CYCLES_6569',
    table: VIC_CYCLES_6569,
    rows: 63,
    frameWidth: 504,
    lines: 312,
    geometry: '6569',
    xRepeats: [],
  },
  {
    name: 'VIC_CYCLES_6567R8',
    table: VIC_CYCLES_6567R8,
    rows: 65,
    frameWidth: 520,
    lines: 263,
    geometry: '6567R8',
    xRepeats: [63],
  },
  {
    name: 'VIC_CYCLES_6567R56A',
    table: VIC_CYCLES_6567R56A,
    rows: 64,
    frameWidth: 512,
    lines: 262,
    geometry: '6567R56A',
    xRepeats: [],
  },
];

describe.each(TABLES)('$name', ({ name, table, rows, frameWidth, lines, geometry, xRepeats }) => {
  it('has its rows, numbered from 1 with no gap', () => {
    expect(table.length).toBe(rows);
    table.forEach((row, i) => {
      expect(row.cycle).toBe(i + 1);
    });
  });

  it('has 5 refresh, 40 graphics and 40 character accesses and 8 sprite pointers', () => {
    expect(table.filter((row) => row.phi1 === 'r').length).toBe(5);
    expect(table.filter((row) => row.phi1 === 'g').length).toBe(40);
    expect(table.filter((row) => row.phi2 === 'c').length).toBe(40);
    expect(table.filter((row) => row.phi1.startsWith('p')).length).toBe(8);
  });

  it('has 24 sprite data accesses', () => {
    const phi1 = table.filter((row) => row.phi1.startsWith('s')).length;
    const phi2 = table.filter((row) => row.phi2.startsWith('s')).length;
    expect(phi1 + phi2).toBe(24);
  });

  it('has BA low on a bad line exactly in cycles 12 to 54', () => {
    for (const row of table) {
      expect(row.baBadLine, `${name} cycle ${row.cycle}`).toBe(row.cycle >= 12 && row.cycle <= 54);
    }
  });

  it('has BA low for each sprite in the five cycles from three before its pointer to one after', () => {
    for (let n = 0; n < 8; n++) {
      const p = table.findIndex((row) => row.phi1 === `p${n}`);
      expect(p, `sprite ${n} pointer`).toBeGreaterThanOrEqual(0);
      const expected = [-3, -2, -1, 0, 1].map((d) => (p + d + table.length) % table.length).sort((a, b) => a - b);
      const actual: number[] = [];
      table.forEach((row, i) => {
        if (row.baSprites.includes(n)) {
          actual.push(i);
        }
      });
      expect(actual, `sprite ${n}`).toEqual(expected);
    }
  });

  it('has x rise by 8 from each row to the next, except at the wrap and where the source repeats it', () => {
    for (let i = 1; i < table.length; i++) {
      const previous = table[i - 1];
      const row = table[i];
      if (previous === undefined || row === undefined) {
        throw new Error('row missing');
      }
      if (row.cycle === 14) {
        expect(row.x, `${name} cycle 14`).toBe(X_AT_WRAP);
      } else if (xRepeats.includes(row.cycle)) {
        expect(row.x, `${name} cycle ${row.cycle}`).toBe(previous.x);
      } else {
        expect(row.x - previous.x, `${name} cycle ${row.cycle}`).toBe(8);
      }
    }
  });

  it('matches its geometry: cycles, frame width and lines', () => {
    const entry = VIC_GEOMETRY[geometry];
    expect(entry.cycles.length).toBe(entry.cyclesPerLine);
    expect(entry.cyclesPerLine * 8).toBe(frameWidth);
    expect(entry.lines).toBe(lines);
  });
});

describe('VIC_TABLE_OF_MODEL', () => {
  it('names a geometry for every model', () => {
    for (const id of Object.values(VIC_TABLE_OF_MODEL)) {
      expect(Object.keys(VIC_GEOMETRY)).toContain(id);
    }
  });

  it('has the five models', () => {
    expect(Object.keys(VIC_TABLE_OF_MODEL).sort()).toEqual(['6567R56A', '6567R8', '6569', '8562', '8565']);
  });
});
