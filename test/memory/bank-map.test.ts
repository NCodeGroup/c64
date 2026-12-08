// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BANK_MAP,
  bankConfig,
  CONFIG_CHAREN,
  CONFIG_EXROM,
  CONFIG_GAME,
  CONFIG_HIRAM,
  CONFIG_LORAM,
  MT_BASIC,
  MT_CHAR,
  MT_IO,
  MT_KERNAL,
  MT_NONE,
  MT_PORT,
  MT_RAM,
  MT_ROMH,
  MT_ROML,
} from '../../packages/core/src/memory/bank-map.ts';

const CHAREN_1: Readonly<Record<string, string>> = {
  '1111': 'RRRRRRRRRRBBRIKK',
  '1110': 'RRRRRRRRLLBBRIKK',
  '1101': 'RNNNNNNNLLNNNIHH',
  '1100': 'RRRRRRRRLLHHRIKK',
  '1011': 'RRRRRRRRRRRRRIRR',
  '1010': 'RRRRRRRRRRRRRIRR',
  '1001': 'RNNNNNNNLLNNNIHH',
  '1000': 'RRRRRRRRRRRRRIRR',
  '0111': 'RRRRRRRRRRRRRIKK',
  '0110': 'RRRRRRRRRRRRRIKK',
  '0101': 'RNNNNNNNLLNNNIHH',
  '0100': 'RRRRRRRRRRHHRIKK',
  '0011': 'RRRRRRRRRRRRRRRR',
  '0010': 'RRRRRRRRRRRRRRRR',
  '0001': 'RNNNNNNNLLNNNIHH',
  '0000': 'RRRRRRRRRRRRRRRR',
};
const CHAREN_0: Readonly<Record<string, string>> = {
  '1111': 'RRRRRRRRRRBBRCKK',
  '1110': 'RRRRRRRRLLBBRCKK',
  '1101': 'RNNNNNNNLLNNNIHH',
  '1100': 'RRRRRRRRLLHHRCKK',
  '1011': 'RRRRRRRRRRRRRCRR',
  '1010': 'RRRRRRRRRRRRRCRR',
  '1001': 'RNNNNNNNLLNNNIHH',
  '1000': 'RRRRRRRRRRRRRRRR',
  '0111': 'RRRRRRRRRRRRRCKK',
  '0110': 'RRRRRRRRRRRRRCKK',
  '0101': 'RNNNNNNNLLNNNIHH',
  '0100': 'RRRRRRRRRRHHRCKK',
  '0011': 'RRRRRRRRRRRRRRRR',
  '0010': 'RRRRRRRRRRRRRRRR',
  '0001': 'RNNNNNNNLLNNNIHH',
  '0000': 'RRRRRRRRRRRRRRRR',
};

const LETTERS: Record<number, string> = {
  [MT_RAM]: 'R',
  [MT_PORT]: 'R',
  [MT_BASIC]: 'B',
  [MT_CHAR]: 'C',
  [MT_KERNAL]: 'K',
  [MT_IO]: 'I',
  [MT_ROML]: 'L',
  [MT_ROMH]: 'H',
  [MT_NONE]: 'N',
};

function row(config: number): string {
  let text = '';
  for (let page = 0; page < 16; page++) {
    text += LETTERS[BANK_MAP[(config << 4) | page]!]!;
  }
  return text;
}

describe('bank map', () => {
  it('equals the PLA-derived read view of c64-memory-map.md in all 32 configurations', () => {
    const differing: { config: number; got: string; want: string }[] = [];
    for (let config = 0; config < 32; config++) {
      const lhgx =
        ((config & CONFIG_LORAM) !== 0 ? '1' : '0') +
        ((config & CONFIG_HIRAM) !== 0 ? '1' : '0') +
        ((config & CONFIG_GAME) !== 0 ? '1' : '0') +
        ((config & CONFIG_EXROM) !== 0 ? '1' : '0');
      const want = (config & CONFIG_CHAREN) !== 0 ? CHAREN_1[lhgx]! : CHAREN_0[lhgx]!;
      const got = row(config);
      if (got !== want) differing.push({ config, got, want });
    }
    expect(differing).toEqual([]);
  });

  it('puts the processor port in page 0 of every configuration', () => {
    for (let config = 0; config < 32; config++) {
      expect(BANK_MAP[config << 4]).toBe(MT_PORT);
    }
    expect(BANK_MAP.length).toBe(512);
  });

  it('reads an input line of the port as 1 and an output line as its data bit', () => {
    expect(bankConfig(0x00, 0x00, 1, 1)).toBe(31);
    expect(bankConfig(0x2f, 0x37, 1, 1)).toBe(31);
    expect(bankConfig(0x2f, 0x36, 1, 1)).toBe(30);
    expect(bankConfig(0x2f, 0x30, 1, 1)).toBe(24);
    expect(bankConfig(0x2e, 0x30, 1, 1)).toBe(25);
  });

  it('adds GAME as bit 3 and EXROM as bit 4, each 1 when the line is high', () => {
    expect(bankConfig(0x07, 0x07, 0, 0)).toBe(7);
    expect(bankConfig(0x07, 0x07, 1, 0)).toBe(15);
    expect(bankConfig(0x07, 0x07, 0, 1)).toBe(23);
  });
});
