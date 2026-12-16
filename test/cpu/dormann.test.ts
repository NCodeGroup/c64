// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FlatBus } from '../../packages/core/src/cpu/bus.ts';
import { FETCH } from '../../packages/core/src/cpu/cpu-states.ts';
import { REQUIRE_TEST_DATA, TEST_DATA } from './harte-runner.ts';
import { createCpu } from './helpers.ts';

const IMAGE = join(TEST_DATA, 'dormann', '6502_functional_test.bin');
const MAX_CYCLES = 200_000_000;
/**
 * Room for the test that runs the functional test cycle by cycle to its success trap, while a full run loads the
 * machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const DORMANN_TIMEOUT = 240_000;

describe("Klaus Dormann's 6502 functional test", () => {
  it.skipIf(!existsSync(IMAGE) && !REQUIRE_TEST_DATA)(
    'runs to its success trap at $3469',
    () => {
      expect(existsSync(IMAGE), 'run node tools/fetch-test-data.mjs dormann').toBe(true);
      const bus = new FlatBus();
      bus.ram.set(readFileSync(IMAGE));
      const cpu = createCpu(bus);
      cpu.pc = 0x0400;
      cpu.s = 0xfd;
      cpu.p = 0;
      cpu.state = FETCH;

      let cycles = 0;
      let trapped = false;
      while (cycles < MAX_CYCLES) {
        cpu.cycle();
        cycles++;
        if (cpu.state === FETCH && cpu.pc === cpu.pc0) {
          trapped = true;
          break;
        }
      }

      console.log(`Dormann's functional test: ${cycles} cycles`);
      expect(trapped, `no trap within ${MAX_CYCLES} cycles`).toBe(true);
      expect(cpu.pc.toString(16).padStart(4, '0')).toBe('3469');
    },
    DORMANN_TIMEOUT,
  );
});
