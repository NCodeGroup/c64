// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPCODES } from '../../docs/lookups/opcodes.ts';
import { FETCH, KIND_FETCH, KIND_JAM, KIND_READ, KIND_WRITE } from '../../packages/core/src/cpu/cpu-states.ts';
import { createCpu, RecordingBus } from './helpers.ts';

export const TEST_DATA = fileURLToPath(new URL('../../.cache/test-data/', import.meta.url));

/** True where the run must have every set CI fetches, so a missing file fails a test instead of skipping it. */
export const REQUIRE_TEST_DATA = process.env.CI === 'true';

/** The cached file for an opcode: the full set's when it holds it, else the sample's, else `undefined`. */
export function harteFile(opcode: number): string | undefined {
  const name = `${opcode.toString(16).padStart(2, '0')}.json`;
  for (const set of ['harte', 'harte-sample']) {
    const path = join(TEST_DATA, set, name);
    if (existsSync(path)) {
      return path;
    }
  }
  return undefined;
}

interface HarteState {
  pc: number;
  s: number;
  a: number;
  x: number;
  y: number;
  p: number;
  ram: [number, number][];
}

interface HarteTest {
  name: string;
  initial: HarteState;
  final: HarteState;
  cycles: [number, number, string][];
}

function hex(value: number): string {
  return `0x${value.toString(16)}`;
}

/** Runs one test and returns the first check that fails, or `undefined`. */
function runTest(test: HarteTest, bus: RecordingBus, cpu: ReturnType<typeof createCpu>, opcode: number) {
  const { initial, final } = test;
  for (const [address, value] of initial.ram) {
    bus.ram[address] = value;
  }
  cpu.pc = initial.pc;
  cpu.s = initial.s;
  cpu.a = initial.a;
  cpu.x = initial.x;
  cpu.y = initial.y;
  cpu.p = initial.p & 0xcf;
  cpu.state = FETCH;
  cpu.held = 0;
  cpu.jammed = 0;
  cpu.irqSeen = 0;
  cpu.nmiSeen = 0;
  cpu.nmiLevel = 0;
  cpu.doIrq = 0;
  cpu.doNmi = 0;
  bus.clear();

  for (let i = 0; i < test.cycles.length; i++) {
    const [address, value, type] = test.cycles[i]!;
    const write = type === 'write';
    cpu.cycle();
    if (bus.count !== i + 1) {
      return `cycle ${i + 1}: ${bus.count} accesses, expected ${i + 1}`;
    }
    const found = `${bus.isWrite[i] === 1 ? 'write' : 'read'} ${hex(bus.addresses[i]!)} = ${hex(bus.values[i]!)}`;
    if (bus.addresses[i] !== address || bus.values[i] !== value || (bus.isWrite[i] === 1) !== write) {
      return `cycle ${i + 1}: ${found}, expected ${type} ${hex(address)} = ${hex(value)}`;
    }
    if (cpu.addr !== address || cpu.data !== value) {
      return `cycle ${i + 1}: addr ${hex(cpu.addr)} data ${hex(cpu.data)}, expected addr ${hex(address)} data ${hex(value)}`;
    }
    const kindOk = write
      ? cpu.kind === KIND_WRITE
      : i === 0
        ? cpu.kind === KIND_FETCH
        : cpu.kind === KIND_READ || cpu.kind === KIND_JAM;
    if (!kindOk) {
      return `cycle ${i + 1}: kind ${cpu.kind} for a ${type}`;
    }
  }

  if (OPCODES[opcode]!.access !== 'jam' && cpu.state !== FETCH) {
    return `state ${hex(cpu.state)} after the last cycle, expected ${hex(FETCH)}`;
  }
  const registers: [string, number, number][] = [
    ['pc', cpu.pc, final.pc],
    ['s', cpu.s, final.s],
    ['a', cpu.a, final.a],
    ['x', cpu.x, final.x],
    ['y', cpu.y, final.y],
    ['p', cpu.p, final.p & 0xcf],
  ];
  for (const [name, found, expected] of registers) {
    if (found !== expected) {
      return `register ${name} = ${hex(found)}, expected ${hex(expected)}`;
    }
  }
  for (const [address, expected] of final.ram) {
    if (bus.ram[address] !== expected) {
      return `ram ${hex(address)} = ${hex(bus.ram[address]!)}, expected ${hex(expected)}`;
    }
  }
  return undefined;
}

/** Runs every test of one SingleStepTests file on one CPU and returns how many ran and the first failures. */
export function runHarteFile(path: string, opcode: number, magic: number): { tests: number; failures: string[] } {
  const tests = JSON.parse(readFileSync(path, 'utf8')) as HarteTest[];
  const bus = new RecordingBus();
  const cpu = createCpu(bus);
  cpu.aneMagic = magic;
  cpu.lxaMagic = magic;
  const failures: string[] = [];
  for (const test of tests) {
    const problem = runTest(test, bus, cpu, opcode);
    if (problem !== undefined) {
      failures.push(`"${test.name}": ${problem}`);
      if (failures.length >= 10) {
        break;
      }
    }
  }
  return { tests: tests.length, failures };
}
