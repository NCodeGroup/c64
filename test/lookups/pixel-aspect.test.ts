// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { PIXELS_PER_CYCLE, VIC_GEOMETRY } from '../../packages/core/src/lookups/vic-cycles.ts';
import { PIXEL_ASPECT, SYNC_OF_CHIP, type VideoSync } from '../../packages/web/src/lookups/pixel-aspect.ts';

// The data rows of the table in docs/references/pixel-aspect-ratio.md, section "Facts".
const TABLE = `| \`MACHINE_SYNC_PAL\` | \`0.93650794f\` |
| \`MACHINE_SYNC_PALN\` | \`0.90769231f\` |
| \`MACHINE_SYNC_NTSC\` | \`0.75000000f\` |
| \`MACHINE_SYNC_NTSCOLD\` | \`0.76171875f\` |`;

// The data rows of the table in docs/references/pixel-aspect-ratio.md, section "Derivation": the video standard, the
// chip, the scan, the square pixels a line, the chip's cycles a line, its pixels a line and the ratio.
const DERIVATION = `| \`PAL\` | 6569 | 625/50 | 472 | 63 | 504 | 59/63 = 0.936507936… |
| \`PALN\` | 6572 | 625/50 | 472 | 65 | 520 | 59/65 = 0.907692307… |
| \`NTSC\` | 6567R8 | 525/60 M | 390 | 65 | 520 | 3/4 = 0.75 |
| \`NTSCOLD\` | 6567R56A | 525/60 M | 390 | 64 | 512 | 195/256 = 0.76171875 |`;

// The decimals VICE's vicii_get_pixel_aspect() rounds each ratio to.
const VICE_DECIMALS = 8;

function cells(table: string): string[][] {
  return table.split('\n').map((line) =>
    line
      .split('|')
      .map((cell) => cell.replaceAll('`', '').trim())
      .filter((cell) => cell !== ''),
  );
}

const rows = cells(TABLE);

const derivation = cells(DERIVATION).map((row) => ({
  sync: (row[0] ?? '') as VideoSync,
  chip: row[1] ?? '',
  squarePixels: Number(row[3]),
  cyclesPerLine: Number(row[4]),
}));

describe('PIXEL_ASPECT', () => {
  it('holds the values of docs/references/pixel-aspect-ratio.md', () => {
    const expected = Object.fromEntries(
      rows.map(([name, value]) => [(name ?? '').replace('MACHINE_SYNC_', ''), Number.parseFloat(value ?? '')]),
    );
    expect(PIXEL_ASPECT).toEqual(expected);
  });

  it('has a row of the derivation for each standard', () => {
    expect(derivation.map((row) => row.sync).sort()).toEqual(Object.keys(PIXEL_ASPECT).sort());
  });

  it('equals the derivation of each standard rounded to eight decimals', () => {
    for (const row of derivation) {
      const ratio = row.squarePixels / (row.cyclesPerLine * PIXELS_PER_CYCLE);
      expect(PIXEL_ASPECT[row.sync], row.sync).toBe(Number(ratio.toFixed(VICE_DECIMALS)));
    }
  });
});

describe('SYNC_OF_CHIP', () => {
  it('has a standard for each chip of VIC_GEOMETRY', () => {
    expect(Object.keys(SYNC_OF_CHIP)).toEqual(Object.keys(VIC_GEOMETRY));
  });

  it('gives a PAL chip PAL and an NTSC chip NTSC or NTSCOLD', () => {
    for (const chip of Object.keys(VIC_GEOMETRY) as (keyof typeof VIC_GEOMETRY)[]) {
      expect(SYNC_OF_CHIP[chip].slice(0, 3), chip).toBe(VIC_GEOMETRY[chip].standard.slice(0, 3));
    }
  });

  it('gives each chip the standard of its row of the derivation', () => {
    for (const chip of Object.keys(SYNC_OF_CHIP) as (keyof typeof SYNC_OF_CHIP)[]) {
      expect(derivation.find((row) => row.chip === chip)?.sync, chip).toBe(SYNC_OF_CHIP[chip]);
    }
  });

  it('derives each chip from the cycles a line of VIC_GEOMETRY', () => {
    for (const chip of Object.keys(SYNC_OF_CHIP) as (keyof typeof SYNC_OF_CHIP)[]) {
      expect(derivation.find((row) => row.chip === chip)?.cyclesPerLine, chip).toBe(VIC_GEOMETRY[chip].cyclesPerLine);
    }
  });
});
