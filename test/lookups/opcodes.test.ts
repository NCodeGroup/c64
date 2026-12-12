// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MAGIC, MODE_BYTES, OPCODES } from '../../docs/lookups/opcodes.ts';
import type { Opcode } from '../../docs/lookups/opcodes.ts';

const FLOW_CYCLES: Readonly<Record<number, number>> = { 0: 7, 32: 6, 64: 6, 76: 3, 96: 6 };

const CYCLES_BY_ACCESS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  zp: { read: 3, write: 3, rmw: 5 },
  zpx: { read: 4, write: 4, rmw: 6 },
  zpy: { read: 4, write: 4, rmw: 6 },
  abs: { read: 4, write: 4, rmw: 6 },
  abx: { read: 4, write: 5, rmw: 7 },
  aby: { read: 4, write: 5, rmw: 7 },
  izx: { read: 6, write: 6, rmw: 8 },
  izy: { read: 5, write: 6, rmw: 8 },
};

function expectedCycles(row: Opcode): number {
  const { mode, access } = row;
  if (access === 'flow') {
    if (mode === 'ind') {
      return 5;
    }
    const cycles = FLOW_CYCLES[row.code];
    if (cycles === undefined) {
      throw new Error(`no cycles for flow opcode ${row.code}`);
    }
    return cycles;
  }
  if (mode === 'imp' && (access === 'none' || access === 'jam')) {
    return 2;
  }
  if (mode === 'acc' && access === 'none') {
    return 2;
  }
  if (mode === 'imm' && access === 'read') {
    return 2;
  }
  if (mode === 'rel' && access === 'branch') {
    return 2;
  }
  if (mode === 'imp' && access === 'push') {
    return 3;
  }
  if (mode === 'imp' && access === 'pull') {
    return 4;
  }
  const cycles = CYCLES_BY_ACCESS[mode]?.[access];
  if (cycles === undefined) {
    throw new Error(`no cycles for ${mode}/${access} at opcode ${row.code}`);
  }
  return cycles;
}

describe('OPCODES', () => {
  it('has 256 rows indexed by code', () => {
    expect(OPCODES.length).toBe(256);
    for (let i = 0; i < 256; i++) {
      expect(OPCODES[i]?.code).toBe(i);
    }
  });

  it('has the length of each mode as bytes', () => {
    for (const row of OPCODES) {
      expect(row.bytes).toBe(MODE_BYTES[row.mode]);
    }
  });

  it('has 151 documented and 105 undocumented rows', () => {
    expect(OPCODES.filter((row) => row.documented).length).toBe(151);
    expect(OPCODES.filter((row) => !row.documented).length).toBe(105);
  });

  it('has 12 jam rows', () => {
    expect(OPCODES.filter((row) => row.access === 'jam').length).toBe(12);
  });

  it('has 7 rows that are not stable', () => {
    const unstable = OPCODES.filter((row) => row.stability !== 'stable');
    expect(unstable.length).toBe(7);
    for (const code of [0x8b, 0xab]) {
      expect(OPCODES[code]?.stability).toBe('magic');
    }
    for (const code of [0x93, 0x9b, 0x9c, 0x9e, 0x9f]) {
      expect(OPCODES[code]?.stability).toBe('high-byte');
    }
  });

  it('has the cycles the CPU design gives for each mode and access', () => {
    for (const row of OPCODES) {
      expect(row.cycles, `opcode ${row.code}`).toBe(expectedCycles(row));
    }
  });

  it('has the penalty index for reads in abx, aby and izy, branch for rel, and none otherwise', () => {
    for (const row of OPCODES) {
      let expected = 'none';
      if (row.access === 'read' && (row.mode === 'abx' || row.mode === 'aby' || row.mode === 'izy')) {
        expected = 'index';
      } else if (row.mode === 'rel') {
        expected = 'branch';
      }
      expect(row.penalty, `opcode ${row.code}`).toBe(expected);
    }
  });
});

// The LXA constants Wizball crashes with, each of which VICE's CPU/lax programs fail on
// (docs/references/vice-testprogs.md, "The magic constants of ANE and LXA").
const WIZBALL_CRASHES: readonly number[] = [0x63, 0x64, 0x67, 0x68, 0x69, 0x6a, 0xd1, 0xd2, 0xef];

describe('MAGIC', () => {
  it('has the same constant for Harte and the oracle, 0xee', () => {
    expect(MAGIC.harte).toBe(MAGIC.oracle);
    expect(MAGIC.harte).toBe(0xee);
    expect(MAGIC.oracle).toBe(0xee);
  });

  it('has 0xef as the default of ANE, with bit 0 set and a high nibble of 4, 5, 14 or 15', () => {
    expect(MAGIC.aneDefault).toBe(0xef);
    expect(MAGIC.aneDefault & 1).toBe(1);
    expect([4, 5, 14, 15]).toContain(MAGIC.aneDefault >> 4);
  });

  it('has 0xee as the default of LXA, the constant of Harte and the oracle', () => {
    expect(MAGIC.lxaDefault).toBe(0xee);
    expect(MAGIC.lxaDefault).toBe(MAGIC.harte);
  });

  it('gives LXA a default that is none of the constants Wizball crashes with', () => {
    expect(WIZBALL_CRASHES, 'MAGIC.lxaDefault is a constant Wizball crashes with').not.toContain(MAGIC.lxaDefault);
  });
});
