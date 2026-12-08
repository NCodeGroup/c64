// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CpuMachine, STOP_PC_LOOP, traceStart } from '../../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../../packages/core/src/headless/start-state.ts';
import { CORE_VERSION } from '../../packages/core/src/index.ts';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';

const TRACE = fileURLToPath(new URL('../trace/', import.meta.url));
const IMAGE = join(TEST_DATA, 'dormann', '6502_functional_test.bin');

function trace(name: string, cycles?: number): { hash: string; header: string; lines: string[] } {
  const bytes = readFileSync(resolve(TRACE, name));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const load = (p: string): Uint8Array => new Uint8Array(readFileSync(resolve(TRACE, p)));
  const start = parseStartState(bytes.toString('utf8'), load);
  const texts: string[] = [];
  traceStart(start, hash, { write: (text) => texts.push(text) }, cycles ?? start.stopCycles);
  const pieces = texts.join('').split('\n');
  pieces.pop();
  return { hash, header: pieces[0]!, lines: pieces.slice(1) };
}

function golden(name: string): string[] {
  return readFileSync(resolve(TRACE, name), 'utf8').replaceAll('\r\n', '\n').trimEnd().split('\n');
}

describe('golden traces', () => {
  it('the interrupt start state', () => {
    const { hash, header, lines } = trace('irq.start.json');
    expect(header).toBe(
      `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"${hash}"}`,
    );
    expect(lines).toEqual(golden('irq.golden.txt'));
  });

  it.each(['reset-nmi', 'reset-irq-pulse', 'reset-nmi-pulse'])('the reset start state %s', (name) => {
    const { hash, header, lines } = trace(`${name}.start.json`);
    expect(header).toBe(
      `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"${hash}"}`,
    );
    expect(lines).toEqual(golden(`${name}.golden.txt`));
  });

  it('the start state pcloop-irq, whose run ends with an interrupt sequence under pcLoop', () => {
    const { hash, header, lines } = trace('pcloop-irq.start.json');
    expect(header).toBe(
      `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"${hash}"}`,
    );
    expect(lines).toEqual(golden('pcloop-irq.golden.txt'));
  });

  it('stops the start state pcloop-irq by pcLoop at cycle 49', () => {
    const load = (p: string): Uint8Array => new Uint8Array(readFileSync(resolve(TRACE, p)));
    const start = parseStartState(readFileSync(resolve(TRACE, 'pcloop-irq.start.json'), 'utf8'), load);
    const machine = new CpuMachine(start);
    machine.powerOn();
    expect(machine.runPlain(start.stopCycles)).toBe(STOP_PC_LOOP);
    expect(machine.clock.cycle).toBe(49);
    expect(machine.cpu.pc).toBe(0x0001);
  });

  it.skipIf(!existsSync(IMAGE) && !REQUIRE_TEST_DATA)("the first 40 lines of Dormann's trace", () => {
    expect(existsSync(IMAGE), 'run node tools/fetch-test-data.mjs dormann').toBe(true);
    const { hash, header, lines } = trace('dormann.start.json', 40);
    expect(header).toBe(
      `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"${hash}"}`,
    );
    expect(lines).toEqual(golden('dormann.golden.txt'));
  });

  it.skipIf(!existsSync(IMAGE) && !REQUIRE_TEST_DATA)(
    "Dormann's start state runs to its pcLoop at $3469",
    () => {
      expect(existsSync(IMAGE), 'run node tools/fetch-test-data.mjs dormann').toBe(true);
      const load = (p: string): Uint8Array => new Uint8Array(readFileSync(resolve(TRACE, p)));
      const start = parseStartState(readFileSync(resolve(TRACE, 'dormann.start.json'), 'utf8'), load);
      const machine = new CpuMachine(start);
      machine.powerOn();
      expect(machine.runPlain(start.stopCycles)).toBe(STOP_PC_LOOP);
      expect(machine.cpu.pc).toBe(0x3469);
      expect(machine.clock.cycle).toBe(96241369);
    },
    120_000,
  );
});
