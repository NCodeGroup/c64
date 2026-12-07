// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { OPCODES } from '../../docs/lookups/opcodes.ts';
import {
  FETCH,
  KIND_FETCH,
  KIND_HELD,
  KIND_JAM,
  KIND_READ,
  KIND_WRITE,
  LAST_CYCLE,
  OP_IRQ,
  OP_JAM_LOOP,
  OP_NMI,
  OP_RESET,
  STATE_COUNT,
  VALID_STEP,
  WRITE_STEP,
} from '../../packages/core/src/cpu/cpu-states.ts';

describe('the CPU state tables', () => {
  it('has the numbers of design section 10', () => {
    expect(FETCH).toBe(0);
    expect([OP_RESET, OP_IRQ, OP_NMI, OP_JAM_LOOP]).toEqual([0x100, 0x101, 0x102, 0x103]);
    expect(STATE_COUNT).toBe(0x1040);
    expect([KIND_READ, KIND_WRITE, KIND_FETCH, KIND_HELD, KIND_JAM]).toEqual([1, 2, 3, 4, 5]);
  });

  it('sizes the tables and marks FETCH valid', () => {
    expect(VALID_STEP.length).toBe(STATE_COUNT);
    expect(WRITE_STEP.length).toBe(STATE_COUNT);
    expect(LAST_CYCLE.length).toBe(256);
    expect(VALID_STEP[FETCH]).toBe(1);
    expect(WRITE_STEP[FETCH]).toBe(0);
  });

  it('makes every writing state a valid state', () => {
    for (let state = 0; state < STATE_COUNT; state++) {
      if (WRITE_STEP[state] === 1) {
        expect(VALID_STEP[state], `state ${state.toString(16)}`).toBe(1);
      }
    }
  });

  it('is valid for cycles 2 to LAST_CYCLE of each opcode', () => {
    for (let op = 0; op < 256; op++) {
      for (let c = 0; c < 16; c++) {
        if (((op << 4) | c) === FETCH) {
          continue; // FETCH is valid for every opcode's cycle 1
        }
        const expected = c >= 2 && c <= LAST_CYCLE[op]! ? 1 : 0;
        expect(VALID_STEP[(op << 4) | c], `opcode ${op.toString(16)} cycle ${c}`).toBe(expected);
      }
    }
  });

  it('ends each implemented opcode at the cycle its row of the opcode table gives', () => {
    for (const row of OPCODES) {
      const last = LAST_CYCLE[row.code]!;
      if (last === 0) {
        continue;
      }
      let expected = row.cycles;
      if (row.access === 'jam') {
        expected = 6;
      } else if (row.penalty === 'index') {
        expected = row.cycles + 1;
      } else if (row.penalty === 'branch') {
        expected = row.cycles + 2;
      }
      expect(last, row.mnemonic).toBe(expected);
    }
  });

  it('holds only the pseudo-opcode states of design section 10 from 0x1000 up', () => {
    for (let state = 0x1000; state < STATE_COUNT; state++) {
      if (VALID_STEP[state] !== 1) {
        continue;
      }
      const known =
        (state >= 0x1001 && state <= 0x1007) ||
        (state >= 0x1012 && state <= 0x1017) ||
        (state >= 0x1022 && state <= 0x1027) ||
        state === 0x1030;
      expect(known, `state ${state.toString(16)}`).toBe(true);
    }
  });
});
