// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The PLA's banking as a table: what answers an access to each 4 KB page, for each of the 32 combinations of EXROM,
// GAME, CHAREN, HIRAM and LORAM. The table is ported from the constructor of Memory in
// VCCore/Components/Memory/Memory.cpp of VirtualC64 v6.2, commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a, as
// docs/references/virtualc64-memory.md quotes it; docs/references/c64-memory-map.md derives the same table from the
// PLA's product terms.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// That file is dual-licensed, GPL-3.0-or-later OR MPL-2.0, and is used under GPL-3.0-or-later (ADR-1009).

// What answers an access to a page.
export const MT_RAM = 0;
export const MT_PORT = 1; // page 0: the processor port at $00 and $01, RAM from $02
export const MT_BASIC = 2;
export const MT_CHAR = 3; // the character ROM
export const MT_KERNAL = 4;
export const MT_IO = 5;
export const MT_ROML = 6; // the cartridge's ROML
export const MT_ROMH = 7; // the cartridge's ROMH
export const MT_NONE = 8; // nothing: an open address

// The bits of a configuration's number, the oracle's index: each is 1 when its line is high.
export const CONFIG_LORAM = 0x01;
export const CONFIG_HIRAM = 0x02;
export const CONFIG_CHAREN = 0x04;
export const CONFIG_GAME = 0x08;
export const CONFIG_EXROM = 0x10;
export const CONFIG_COUNT = 32;
export const PAGE_COUNT = 16;

// The letter of each type in REGIONS, at the type's number; MT_PORT has none.
const TYPE_LETTERS = 'R.BCKILHN';

// The oracle's map, one row per configuration: what answers in $1000-$7FFF, $8000-$9FFF, $A000-$BFFF, $C000-$CFFF,
// $D000-$DFFF and $E000-$FFFF. R RAM, L ROML, H ROMH, B BASIC, C the character ROM, K KERNAL, I I/O, N nothing.
const REGIONS: readonly string[] = [
  'RRRRRR',
  'RRRRRR',
  'RRHRCK',
  'RLHRCK',
  'RRRRRR',
  'RRRRIR',
  'RRHRIK',
  'RLHRIK',
  'RRRRRR',
  'RRRRCR',
  'RRRRCK',
  'RLBRCK',
  'RRRRRR',
  'RRRRIR',
  'RRRRIK',
  'RLBRIK',
  'NLNNIH',
  'NLNNIH',
  'NLNNIH',
  'NLNNIH',
  'NLNNIH',
  'NLNNIH',
  'NLNNIH',
  'NLNNIH',
  'RRRRRR',
  'RRRRCR',
  'RRRRCK',
  'RRBRCK',
  'RRRRRR',
  'RRRRIR',
  'RRRRIK',
  'RRBRIK',
];

// The column of REGIONS that each page reads.
const PAGE_REGION = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 5];

/** What answers each page: entry `(config << 4) | page`, one of the `MT_*` numbers. */
export const BANK_MAP: Uint8Array = buildBankMap();

function buildBankMap(): Uint8Array {
  const map = new Uint8Array(CONFIG_COUNT * PAGE_COUNT);
  for (let config = 0; config < CONFIG_COUNT; config++) {
    const row = REGIONS[config]!;
    map[config << 4] = MT_PORT;
    for (let page = 1; page < PAGE_COUNT; page++) {
      map[(config << 4) | page] = TYPE_LETTERS.indexOf(row[PAGE_REGION[page]!]!);
    }
  }
  return map;
}

/**
 * The configuration's number: LORAM, HIRAM and CHAREN are `(~direction | data) & 7`, an input reading 1 through its
 * pull-up (docs/designs/cpu.md section 8), and `game` and `exrom` are each 1 when the line is high.
 */
export function bankConfig(direction: number, data: number, game: number, exrom: number): number {
  return ((~direction | data) & 7) | (game !== 0 ? CONFIG_GAME : 0) | (exrom !== 0 ? CONFIG_EXROM : 0);
}
