// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { LAST_CYCLE, STATE_COUNT, VALID_STEP } from '../../packages/core/src/cpu/cpu-states.ts';
import { runPaths } from './paths.ts';

describe('every path of the CPU', () => {
  it('implements all 256 opcodes', () => {
    const missing: string[] = [];
    for (let op = 0; op < 0x100; op++) {
      if (LAST_CYCLE[op] === 0) missing.push(`0x${op.toString(16).padStart(2, '0')}`);
    }
    expect(missing).toEqual([]);
  });

  it('reaches every valid state and no other, never the default case', () => {
    const reached = new Uint8Array(STATE_COUNT);
    runPaths((_opcode, state) => {
      reached[state] = 1;
    });
    const wrong: string[] = [];
    for (let s = 0; s < STATE_COUNT; s++) {
      if (reached[s] !== VALID_STEP[s]) {
        wrong.push(`state 0x${s.toString(16)}: reached ${reached[s]}, valid ${VALID_STEP[s]}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
