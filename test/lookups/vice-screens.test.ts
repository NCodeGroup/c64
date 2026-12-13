// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { VICE_SCREENS, VICE_WINDOW_FIRST_LINE, VICE_WINDOW_WIDTH } from '../../docs/lookups/vice-screens.ts';
import { VIC_GEOMETRY } from '../../packages/core/src/lookups/vic-cycles.ts';

// The rows of the table in docs/references/vice-testprogs.md, section "Reference screenshots": the model, then the left
// and right border, the first and the last line, in hexadecimal.
const TABLE = `| 6569 | 20 | 20 | 10 | 11f |
| 6567R8 | 20 | 20 | 1c | 112 |
| 6567R56A | 20 | 20 | 1c | 112 |`;

const rows = TABLE.split('\n').map((line) => line.split('|').map((cell) => cell.trim()));

describe('VICE_SCREENS', () => {
  it('has a row for each model of VIC_GEOMETRY', () => {
    expect(Object.keys(VICE_SCREENS)).toEqual(Object.keys(VIC_GEOMETRY));
  });

  it('holds the values of docs/references/vice-testprogs.md', () => {
    for (const row of rows) {
      const screen = VICE_SCREENS[row[1] as keyof typeof VICE_SCREENS];
      const values = row.slice(2, 6).map((cell) => Number.parseInt(cell, 16));
      expect([screen.leftBorder, screen.rightBorder, screen.firstLine, screen.lastLine], row[1]).toEqual(values);
    }
  });

  it("makes the 6569's screen 384 by 272 pixels, the size of VICE's PAL reference screenshots", () => {
    const screen = VICE_SCREENS['6569'];
    const width = screen.leftBorder + VICE_WINDOW_WIDTH + screen.rightBorder;
    expect([width, screen.lastLine - screen.firstLine + 1]).toEqual([384, 272]);
  });

  it("puts the 6569's display window at row 35 of the screenshot, where the dentest reference shows it", () => {
    expect(VICE_WINDOW_FIRST_LINE - VICE_SCREENS['6569'].firstLine).toBe(35);
  });

  it("keeps the 6569's lines within its frame", () => {
    expect(VICE_SCREENS['6569'].lastLine).toBeLessThan(VIC_GEOMETRY['6569'].lines);
  });

  it('has borders of whole cycles, eight pixels each', () => {
    for (const [model, screen] of Object.entries(VICE_SCREENS)) {
      expect([screen.leftBorder % 8, screen.rightBorder % 8], model).toEqual([0, 0]);
    }
  });
});
