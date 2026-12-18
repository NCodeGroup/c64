// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  JOYSTICK_BITS,
  KEY_MATRIX,
  POSITIONAL_KEY_MAP,
  SYMBOLIC_KEY_MAP,
} from '../../packages/web/src/lookups/keyboard.ts';

const matrixKeys = new Set<string>(Object.keys(KEY_MATRIX));

describe('KEY_MATRIX', () => {
  it('has 64 keys', () => {
    expect(matrixKeys.size).toBe(64);
  });

  it('puts every key at a pair of integers from 0 to 7', () => {
    for (const [name, position] of Object.entries(KEY_MATRIX)) {
      expect(position, name).toHaveLength(2);
      for (const line of position) {
        expect(Number.isInteger(line), name).toBe(true);
        expect(line, name).toBeGreaterThanOrEqual(0);
        expect(line, name).toBeLessThanOrEqual(7);
      }
    }
  });

  it('has 64 distinct positions', () => {
    const bits = new Set(Object.values(KEY_MATRIX).map(([pa, pb]) => pa * 8 + pb));
    expect(bits.size).toBe(64);
  });
});

describe('POSITIONAL_KEY_MAP', () => {
  const names = new Set<string>();
  for (const value of Object.values(POSITIONAL_KEY_MAP)) {
    for (const name of value) {
      names.add(name);
    }
  }

  it('names only keys of KEY_MATRIX, RESTORE and SHIFT_LOCK', () => {
    for (const name of names) {
      expect(matrixKeys.has(name) || name === 'RESTORE' || name === 'SHIFT_LOCK', name).toBe(true);
    }
  });

  it('uses every key of KEY_MATRIX and RESTORE', () => {
    for (const key of matrixKeys) {
      expect(names.has(key), key).toBe(true);
    }
    expect(names.has('RESTORE')).toBe(true);
  });
});

describe('SYMBOLIC_KEY_MAP', () => {
  it('maps every value to a key of KEY_MATRIX and a boolean shift', () => {
    for (const [name, value] of Object.entries(SYMBOLIC_KEY_MAP)) {
      expect(matrixKeys.has(value.key), name).toBe(true);
      expect(typeof value.shift, name).toBe('boolean');
    }
  });
});

describe('JOYSTICK_BITS', () => {
  it('numbers the directions and the fire button', () => {
    expect(JOYSTICK_BITS).toEqual({ up: 0, down: 1, left: 2, right: 3, fire: 4 });
  });
});
