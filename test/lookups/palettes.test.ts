// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  COLOUR_NAMES,
  DEFAULT_PALETTE,
  PALETTES,
  SCREENSHOT_PALETTE,
} from '../../packages/web/src/lookups/palettes.ts';

// The data rows of the table in docs/references/palettes.md, section "RGB values (hex RRGGBB), from VICE `.vpl` files".
const TABLE = `| 0 black | 000000 | 000000 | 000000 | 000000 |
| 1 white | ffffff | ffffff | ffffff | fdfefc |
| 2 red | 96282e | 68372b | 67372b | be1a24 |
| 3 cyan | 5bd6ce | 70a4b2 | 70a3b1 | 30e6c6 |
| 4 purple | 9f2dad | 6f3d86 | 6f3d86 | b41ae2 |
| 5 green | 41b936 | 588d43 | 588c42 | 1fd21e |
| 6 blue | 2724c4 | 352879 | 342879 | 211bae |
| 7 yellow | eff347 | b8c76f | b7c66e | dff60a |
| 8 orange | 9f4815 | 6f4f25 | 6f4e25 | b84104 |
| 9 brown | 5e3500 | 433900 | 423800 | 6a3304 |
| A light red | da5f66 | 9a6759 | 996659 | fe4a57 |
| B dark grey | 474747 | 444444 | 434343 | 424540 |
| C medium grey | 787878 | 6c6c6c | 6b6b6b | 70746f |
| D light green | 91ff84 | 9ad284 | 9ad183 | 59fe59 |
| E light blue | 6864ff | 6c5eb5 | 6b5eb5 | 5f53fe |
| F light grey | aeaeae | 959595 | 959595 | a4a7a2 |`;

const COLUMNS = ['colodore', 'peptoPal', 'peptoNtsc', 'vice'] as const;

const rows = TABLE.split('\n').map((line) => line.split('|').map((cell) => cell.trim()));

describe('PALETTES', () => {
  it('has the four palettes of the table', () => {
    expect(Object.keys(PALETTES)).toEqual([...COLUMNS]);
  });

  it('has 16 colours from 0x000000 to 0xffffff in each, with black first', () => {
    for (const [id, palette] of Object.entries(PALETTES)) {
      expect(palette.rgb, id).toHaveLength(16);
      for (const value of palette.rgb) {
        expect(Number.isInteger(value), id).toBe(true);
        expect(value, id).toBeGreaterThanOrEqual(0x000000);
        expect(value, id).toBeLessThanOrEqual(0xffffff);
      }
      expect(palette.rgb[0], id).toBe(0);
    }
  });

  it('holds the values of docs/references/palettes.md', () => {
    expect(rows).toHaveLength(16);
    COLUMNS.forEach((id, column) => {
      const expected = rows.map((row) => Number.parseInt(row[column + 2] ?? '', 16));
      expect([...PALETTES[id].rgb], id).toEqual(expected);
    });
  });

  // Each palette's .vpl file in vice/data/C64, as docs/references/palettes.md names it, and its credit: Colodore and
  // Pepto by the addresses NOTICE.md gives them, and the VICE team for vice.vpl, the "original VICE palette".
  it('names, sources and credits each palette', () => {
    const colodore = 'Colodore, https://www.colodore.com/, as VICE ships it';
    const pepto = 'Pepto, https://www.pepto.de/projects/colorvic/, as VICE ships it';
    expect(Object.entries(PALETTES).map(([id, p]) => [id, p.name, p.source, p.credit])).toEqual([
      ['colodore', 'Colodore (PAL)', 'vice/data/C64/colodore.vpl', colodore],
      ['peptoPal', 'Pepto (PAL)', 'vice/data/C64/pepto-pal.vpl', pepto],
      ['peptoNtsc', 'Pepto (NTSC)', 'vice/data/C64/pepto-ntsc.vpl', pepto],
      ['vice', 'VICE (original)', 'vice/data/C64/vice.vpl', 'The VICE team'],
    ]);
  });
});

describe('COLOUR_NAMES', () => {
  it('has the 16 names of the table', () => {
    expect(COLOUR_NAMES).toHaveLength(16);
    rows.forEach((row, index) => {
      const cell = row[1] ?? '';
      expect(COLOUR_NAMES[index], cell).toBe(cell.slice(cell.indexOf(' ') + 1));
    });
  });
});

describe('the palette choices', () => {
  it('defaults to Colodore', () => {
    expect(DEFAULT_PALETTE).toBe('colodore');
  });

  it('compares screenshots in Pepto (PAL)', () => {
    expect(SCREENSHOT_PALETTE).toBe('peptoPal');
  });
});
