// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { VIC_GEOMETRY } from '../../packages/core/src/lookups/vic-cycles.ts';
import { PIXEL_ASPECT, SYNC_OF_CHIP } from '../../packages/web/src/lookups/pixel-aspect.ts';

// The data rows of the table in docs/references/pixel-aspect-ratio.md, section "Facts".
const TABLE = `| \`MACHINE_SYNC_PAL\` | \`0.93650794f\` |
| \`MACHINE_SYNC_PALN\` | \`0.90769231f\` |
| \`MACHINE_SYNC_NTSC\` | \`0.75000000f\` |
| \`MACHINE_SYNC_NTSCOLD\` | \`0.76171875f\` |`;

const rows = TABLE.split('\n').map((line) =>
  line
    .split('|')
    .map((cell) => cell.replaceAll('`', '').trim())
    .filter((cell) => cell !== ''),
);

describe('PIXEL_ASPECT', () => {
  it('holds the values of docs/references/pixel-aspect-ratio.md', () => {
    const expected = Object.fromEntries(
      rows.map(([name, value]) => [(name ?? '').replace('MACHINE_SYNC_', ''), Number.parseFloat(value ?? '')]),
    );
    expect(PIXEL_ASPECT).toEqual(expected);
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
});
