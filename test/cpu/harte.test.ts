// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterAll, describe, expect, it } from 'vitest';
import { MAGIC, OPCODES } from '../../docs/lookups/opcodes.ts';
import { LAST_CYCLE } from '../../packages/core/src/cpu/cpu-states.ts';
import { harteFile, REQUIRE_TEST_DATA, runHarteFile } from './harte-runner.ts';

const requested = process.env.HARTE_OPCODES;

function chosenOpcodes(): number[] {
  if (requested === undefined || requested === '') {
    const all: number[] = [];
    for (let op = 0; op < 256; op++) {
      if (LAST_CYCLE[op] !== 0) {
        all.push(op);
      }
    }
    return all;
  }
  return requested.split(',').map((text) => {
    const op = Number.parseInt(text.trim(), 16);
    if (!/^[0-9a-fA-F]{1,2}$/.test(text.trim()) || op < 0 || op > 255) {
      throw new Error(`HARTE_OPCODES: "${text}" is not an opcode from 0 to ff in hexadecimal`);
    }
    return op;
  });
}

const chosen = chosenOpcodes();
const explicit = requested !== undefined && requested !== '';
let files = 0;
let total = 0;

describe('SingleStepTests 6502/v1', () => {
  it('runs only opcodes 00 to ff', () => {
    for (const op of chosen) {
      expect(op >= 0 && op <= 255, `opcode ${op}`).toBe(true);
    }
  });

  for (const op of chosen) {
    if (!explicit && !REQUIRE_TEST_DATA && harteFile(op) === undefined) {
      continue;
    }
    const hh = op.toString(16).padStart(2, '0');
    it(`${hh} ${OPCODES[op]!.mnemonic}`, () => {
      expect(LAST_CYCLE[op], `opcode ${hh} is not implemented`).not.toBe(0);
      const file = harteFile(op);
      expect(file, `opcode ${hh} is not in .cache/test-data/harte or harte-sample`).toBeDefined();
      const result = runHarteFile(file!, op, MAGIC.harte);
      files++;
      total += result.tests;
      expect(result.failures).toEqual([]);
    }, 120_000);
  }

  afterAll(() => {
    console.log(`SingleStepTests 6502/v1: ran ${files} opcode files, ${total} tests`);
  });
});
