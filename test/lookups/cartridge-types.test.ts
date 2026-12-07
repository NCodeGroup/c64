// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { CARTRIDGE_TYPES, GENERIC_START_MODES } from '../../docs/lookups/cartridge-types.ts';

describe('CARTRIDGE_TYPES', () => {
  it('has 88 rows whose id is the index', () => {
    expect(CARTRIDGE_TYPES).toHaveLength(88);
    CARTRIDGE_TYPES.forEach((row, index) => {
      expect(row.id).toBe(index);
    });
  });

  it('names every type', () => {
    for (const row of CARTRIDGE_TYPES) {
      expect(row.name.length).toBeGreaterThan(0);
    }
  });

  it('marks the eleven types supported first', () => {
    const first = CARTRIDGE_TYPES.filter((row) => row.first).map((row) => row.id);
    expect(first).toEqual([0, 1, 3, 5, 7, 8, 15, 17, 19, 32, 36]);
  });
});

describe('GENERIC_START_MODES', () => {
  it('covers the four combinations of exrom and game once each', () => {
    expect(GENERIC_START_MODES).toHaveLength(4);
    for (const row of GENERIC_START_MODES) {
      expect([0, 1]).toContain(row.exrom);
      expect([0, 1]).toContain(row.game);
    }
    const combinations = new Set(GENERIC_START_MODES.map((row) => `${row.exrom}${row.game}`));
    expect([...combinations].sort()).toEqual(['00', '01', '10', '11']);
  });
});
