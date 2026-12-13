// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The palettes the presenter offers: sixteen colours each, as 0xRRGGBB, in the VIC-II's colour order.
//
// Source: docs/references/palettes.md, whose table was read from VICE's palette files in vice/data/C64 of
// https://github.com/VICE-Team/svn-mirror at head 72b2ec50a890083ab94f228015bf18904d01298d (2026-12-06):
// colodore.vpl, pepto-pal.vpl, pepto-ntsc.vpl and vice.vpl. Each file's header names what its values come from:
// - colodore.vpl: "VIC-II palette based on http://www.colodore.com/".
// - pepto-pal.vpl and pepto-ntsc.vpl: calculated "according to http://www.pepto.de/projects/colorvic/".
// - vice.vpl: "original VICE palette".
// The sixteen values of each palette are copied as facts about the chip's output, and NOTICE.md credits Colodore,
// Pepto and the VICE team for them. None of the sources states terms for the values; docs/references.md keeps that
// question open.
//
// pepto-ntsc.vpl, which writes some values unpadded, such as black as `0  0  0` and brown as `42 38 0`, was read
// again at VICE's tag 3.10.0, commit 4d283a2e7dd59b7e378524878e81ecc7826b700c, on 2026-12-13: its sixteen values
// equal peptoNtsc's below.
//
// Colour order (docs/references/vic-ii-bauer.md, section 3.3): 0 black, 1 white, 2 red, 3 cyan, 4 purple, 5 green,
// 6 blue, 7 yellow, 8 orange, 9 brown, 10 light red, 11 dark grey, 12 medium grey, 13 light green, 14 light blue,
// 15 light grey.

export const COLOUR_NAMES = [
  'black',
  'white',
  'red',
  'cyan',
  'purple',
  'green',
  'blue',
  'yellow',
  'orange',
  'brown',
  'light red',
  'dark grey',
  'medium grey',
  'light green',
  'light blue',
  'light grey',
] as const;

export interface Palette {
  readonly name: string;
  readonly source: string;
  readonly credit: string;
  readonly rgb: readonly number[];
}

export const PALETTES = {
  colodore: {
    name: 'Colodore (PAL)',
    source: 'vice/data/C64/colodore.vpl',
    credit: 'Colodore, https://www.colodore.com/, as VICE ships it',
    rgb: [
      0x000000, 0xffffff, 0x96282e, 0x5bd6ce, 0x9f2dad, 0x41b936, 0x2724c4, 0xeff347, 0x9f4815, 0x5e3500, 0xda5f66,
      0x474747, 0x787878, 0x91ff84, 0x6864ff, 0xaeaeae,
    ],
  },
  peptoPal: {
    name: 'Pepto (PAL)',
    source: 'vice/data/C64/pepto-pal.vpl',
    credit: 'Pepto, https://www.pepto.de/projects/colorvic/, as VICE ships it',
    rgb: [
      0x000000, 0xffffff, 0x68372b, 0x70a4b2, 0x6f3d86, 0x588d43, 0x352879, 0xb8c76f, 0x6f4f25, 0x433900, 0x9a6759,
      0x444444, 0x6c6c6c, 0x9ad284, 0x6c5eb5, 0x959595,
    ],
  },
  peptoNtsc: {
    name: 'Pepto (NTSC)',
    source: 'vice/data/C64/pepto-ntsc.vpl',
    credit: 'Pepto, https://www.pepto.de/projects/colorvic/, as VICE ships it',
    rgb: [
      0x000000, 0xffffff, 0x67372b, 0x70a3b1, 0x6f3d86, 0x588c42, 0x342879, 0xb7c66e, 0x6f4e25, 0x423800, 0x996659,
      0x434343, 0x6b6b6b, 0x9ad183, 0x6b5eb5, 0x959595,
    ],
  },
  vice: {
    name: 'VICE (original)',
    source: 'vice/data/C64/vice.vpl',
    credit: 'The VICE team',
    rgb: [
      0x000000, 0xfdfefc, 0xbe1a24, 0x30e6c6, 0xb41ae2, 0x1fd21e, 0x211bae, 0xdff60a, 0xb84104, 0x6a3304, 0xfe4a57,
      0x424540, 0x70746f, 0x59fe59, 0x5f53fe, 0xa4a7a2,
    ],
  },
} as const satisfies Record<string, Palette>;

export type PaletteId = keyof typeof PALETTES;

/** The palette a new visitor gets (ADR-1006). */
export const DEFAULT_PALETTE: PaletteId = 'colodore';

/** The palette VICE's reference screenshots are taken with (docs/references/vice-testprogs.md). */
export const SCREENSHOT_PALETTE: PaletteId = 'peptoPal';
