// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MATRIX_LINES, matrixRows, solveMatrix } from '../../packages/core/src/input/matrix.ts';

function rowsOf(...pairs: ReadonlyArray<readonly [pa: number, pb: number]>): Uint8Array {
  const rows = new Uint8Array(MATRIX_LINES);
  for (const [pa, pb] of pairs) rows[pa]! |= 1 << pb;
  return rows;
}

describe('matrixRows', () => {
  it('takes PA0 to PA3 from the low word and PA4 to PA7 from the high word, a byte each', () => {
    const rows = new Uint8Array(MATRIX_LINES);
    matrixRows(0x04030201, 0x80402010, rows);
    expect([...rows]).toEqual([0x01, 0x02, 0x03, 0x04, 0x10, 0x20, 0x40, 0x80]);
  });

  it('reads bit 31 of a word as PB7 of its last line', () => {
    const rows = new Uint8Array(MATRIX_LINES);
    matrixRows(1 << 31, 1 << 31, rows);
    expect([...rows]).toEqual([0, 0, 0, 0x80, 0, 0, 0, 0x80]);
  });
});

describe('solveMatrix', () => {
  it('returns the driven lines alone with no key down, each port cut to eight lines', () => {
    expect(solveMatrix(rowsOf(), 0x101, 0x1ff)).toBe(0xff01);
  });

  it('joins a low port A line to the port B line of its key, and the reverse', () => {
    const rows = rowsOf([2, 5]);
    expect(solveMatrix(rows, 0x04, 0)).toBe(0x2004);
    expect(solveMatrix(rows, 0, 0x20)).toBe(0x2004);
    expect(solveMatrix(rows, 0x08, 0)).toBe(0x0008);
  });

  it('reads the fourth corner of a rectangle of three keys as down', () => {
    const rows = rowsOf([1, 2], [1, 5], [2, 2]);
    expect(solveMatrix(rows, 0x04, 0)).toBe(0x2406);
  });

  it('follows a chain of keys to its end', () => {
    const rows = rowsOf([0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2], [3, 3]);
    expect(solveMatrix(rows, 0x01, 0)).toBe(0x0f0f);
  });
});
