// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { traceC64Start } from '../../packages/core/src/headless/c64-headless.ts';
import { parseC64StartState } from '../../packages/core/src/headless/c64-start-state.ts';
import { CpuMachine, STOP_PC_LOOP, traceStart } from '../../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../../packages/core/src/headless/start-state.ts';
import { CORE_VERSION } from '../../packages/core/src/index.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';

const TRACE = fileURLToPath(new URL('../trace/', import.meta.url));
const IMAGE = join(TEST_DATA, 'dormann', '6502_functional_test.bin');
/**
 * Room for the test that runs Dormann's start state through CpuMachine to its pcLoop at $3469, while a full run loads
 * the machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const DORMANN_TIMEOUT = 240_000;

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

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)('the start state c64-golden on the Open ROMs', () => {
    const bytes = readFileSync(resolve(TRACE, 'c64-golden.start.json'));
    const hash = createHash('sha256').update(bytes).digest('hex');
    const start = parseC64StartState(bytes.toString('utf8'), (p) => new Uint8Array(readFileSync(resolve(TRACE, p))));
    const texts: string[] = [];
    traceC64Start(start, readOpenRoms(), hash, { write: (text) => texts.push(text) });
    const pieces = texts.join('').split('\n');
    pieces.pop();
    expect(pieces[0]).toBe(
      `#ncode-c64-trace {"v":1,"scope":"c64","producer":"ncode-c64 ${CORE_VERSION}","model":"6569","columns":["bus","cpu","vic","cia1","cia2","port"],"start":"${hash}"}`,
    );
    const lines = pieces.slice(1);
    expect(lines).toHaveLength(260);
    expect(lines[111]).toBe(
      '111 b s 8009 a9 00 c 8009 c3 00 00 ff 37 v 001 31 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
    );
    expect(lines[138]).toBe('138 b w d01a 01 00 v 002 0d f1 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[139]).toBe(
      '139 b s 8020 58 01 c 8020 01 00 00 ff 35 v 002 0e f1 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35',
    );
    expect(lines[158]).toBe('158 b w d019 f1 01 v 002 21 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[159]).toBe('159 b w d019 f2 00 v 002 22 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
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
    DORMANN_TIMEOUT,
  );
});
