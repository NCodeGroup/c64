// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MAGIC } from '../../docs/lookups/opcodes.ts';
import { FlatBus } from '../../packages/core/src/cpu/bus.ts';
import { harteFile, REQUIRE_TEST_DATA, runHarteFile } from './harte-runner.ts';
import { createCpu } from './helpers.ts';

describe('the magic constants of ANE and LXA', () => {
  it('default to the product values of MAGIC in the CPU', () => {
    const cpu = createCpu(new FlatBus());
    expect(cpu.aneMagic).toBe(MAGIC.aneDefault);
    expect(cpu.lxaMagic).toBe(MAGIC.lxaDefault);
  });

  it('gives ANE a default with bit 0 set and a high nibble of $4, $5, $E or $F', () => {
    expect(MAGIC.aneDefault & 1).toBe(1);
    expect([4, 5, 14, 15]).toContain(MAGIC.aneDefault >> 4);
  });

  for (const op of [0x8b, 0xab]) {
    const hh = op.toString(16).padStart(2, '0');
    const file = harteFile(op);

    it.skipIf(file === undefined && !REQUIRE_TEST_DATA)(
      `passes every test of ${hh}.json at MAGIC.harte`,
      () => {
        expect(file, `${hh}.json is not in .cache/test-data/harte or harte-sample`).toBeDefined();
        const result = runHarteFile(file!, op, MAGIC.harte);
        expect(result.failures).toEqual([]);
        expect(result.tests).toBe(10_000);
      },
      120_000,
    );

    if (op === 0x8b) {
      it.skipIf(file === undefined && !REQUIRE_TEST_DATA)(
        `fails ${hh}.json at the default of ANE`,
        () => {
          expect(file, `${hh}.json is not in .cache/test-data/harte or harte-sample`).toBeDefined();
          const result = runHarteFile(file!, op, MAGIC.aneDefault);
          expect(result.failures.length).toBeGreaterThan(0);
        },
        120_000,
      );
    } else {
      it.skipIf(file === undefined && !REQUIRE_TEST_DATA)(
        `passes every test of ${hh}.json at the default of LXA`,
        () => {
          expect(file, `${hh}.json is not in .cache/test-data/harte or harte-sample`).toBeDefined();
          const result = runHarteFile(file!, op, MAGIC.lxaDefault);
          expect(result.failures).toEqual([]);
          expect(result.tests).toBe(10_000);
        },
        120_000,
      );
    }
  }
});
