// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CpuMachine, traceStart } from '../../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../../packages/core/src/headless/start-state.ts';
import { STOP_BUDGET } from '../../packages/core/src/machine.ts';

const WORKLOAD = fileURLToPath(new URL('../../bench/cpu.start.json', import.meta.url));

function load(): ReturnType<typeof parseStartState> {
  return parseStartState(readFileSync(WORKLOAD, 'utf8'), () => {
    throw new Error('the workload loads no file');
  });
}

describe('the benchmark workload', () => {
  it('fetches its 31 instructions and nothing outside $0800 to $0846 in 40,000 cycles', () => {
    const texts: string[] = [];
    traceStart(load(), '0'.repeat(64), { write: (text) => texts.push(text) }, 40_000);
    const lines = texts.join('').split('\n');
    const addresses = new Set<string>();
    for (const line of lines) {
      expect(line).not.toContain(' b j ');
      if (line.includes(' b s ')) {
        const address = line.split(' ')[3]!;
        expect(address >= '0800' && address <= '0846', line).toBe(true);
        addresses.add(address);
      }
    }
    expect(addresses.size).toBe(31);
  });

  it('runs one PAL frame without a JAM', () => {
    const machine = new CpuMachine(load());
    machine.powerOn();
    expect(machine.runPlain(19_656)).toBe(STOP_BUDGET);
    expect(machine.cpu.jammed).toBe(0);
  });
});
