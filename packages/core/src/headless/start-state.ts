// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The start state of the headless runner in scope `cpu`: `docs/designs/emulator-design.md` section 11.3.
// The parser takes the file's text and a function that loads the files it names, so it needs no Node.js API.

export interface Injection {
  readonly cycle: number;
  readonly address: number;
  readonly bytes: Uint8Array;
}

export interface LineEvent {
  readonly cycle: number;
  readonly line: 'irq' | 'nmi';
  readonly asserted: boolean;
}

export interface PreparedStart {
  readonly ram: Uint8Array; // 65,536 bytes: the pattern or the image, then the vector
  readonly injections: readonly Injection[]; // sorted by cycle; the file's order within a cycle
  readonly lineEvents: readonly LineEvent[]; // the same
  readonly stopCycles: number;
  readonly pcLoop: boolean;
}

const RAM_SIZE = 65536;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isIntegerIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function isCycle(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

const RAM_SHAPE = 'must be an object with exactly one of "pattern" and "file"';
const INJECT_SHAPE = 'must be an object with exactly one of "file" and "bytes"';
const CYCLE_RANGE = 'must be a safe integer, 0 or more';
const BYTE_RANGE = 'must be an integer from 0 to 255';
const ADDRESS_RANGE = 'must be an integer from 0 to 65535';
const NON_EMPTY_STRING = 'must be a non-empty string';
export const AN_OBJECT = 'must be an object';
export const AN_ARRAY = 'must be an array';
const A_BOOLEAN = 'must be a boolean';
export function fail(field: string, problem: string): never {
  throw new Error(`start state: ${field}: ${problem}`);
}

export function parseRam(raw: unknown, load: (path: string) => Uint8Array): Uint8Array {
  if (!isRecord(raw)) return fail('ram', RAM_SHAPE);
  const hasPattern = 'pattern' in raw;
  const hasFile = 'file' in raw;
  if (hasPattern === hasFile) return fail('ram', RAM_SHAPE);
  const ram = new Uint8Array(RAM_SIZE);
  if (hasPattern) {
    if (raw.pattern !== 'blocks') return fail('ram.pattern', 'must be "blocks"');
    const { period, first, second } = raw;
    if (!isIntegerIn(period, 2, RAM_SIZE) || period % 2 !== 0) {
      return fail('ram.period', 'must be an even integer from 2 to 65536');
    }
    if (!isIntegerIn(first, 0, 255)) return fail('ram.first', BYTE_RANGE);
    if (!isIntegerIn(second, 0, 255)) return fail('ram.second', BYTE_RANGE);
    for (let i = 0; i < RAM_SIZE; i++) ram[i] = i % period < period / 2 ? first : second;
    return ram;
  }
  if (typeof raw.file !== 'string' || raw.file === '') return fail('ram.file', NON_EMPTY_STRING);
  const image = load(raw.file);
  if (image.length < 1 || image.length > RAM_SIZE) return fail('ram.file', 'must hold 1 to 65536 bytes');
  ram.set(image, 0);
  return ram;
}

export function parseInjection(raw: unknown, index: number, load: (path: string) => Uint8Array): Injection {
  const name = `inject[${index}]`;
  if (!isRecord(raw)) return fail(name, INJECT_SHAPE);
  const hasFile = 'file' in raw;
  const hasBytes = 'bytes' in raw;
  if (hasFile === hasBytes) return fail(name, INJECT_SHAPE);
  const { cycle, address } = raw;
  if (!isCycle(cycle)) return fail(`${name}.cycle`, CYCLE_RANGE);
  if (!isIntegerIn(address, 0, 65535)) return fail(`${name}.address`, ADDRESS_RANGE);
  let bytes: Uint8Array;
  if (hasFile) {
    if (typeof raw.file !== 'string' || raw.file === '') return fail(`${name}.file`, NON_EMPTY_STRING);
    const image = load(raw.file);
    if (image.length === 0) return fail(`${name}.file`, 'must hold at least 1 byte');
    let skip = 0;
    if (raw.skip !== undefined) {
      if (!isIntegerIn(raw.skip, 0, image.length - 1)) {
        return fail(`${name}.skip`, "must be an integer from 0 to the file's length minus 1");
      }
      skip = raw.skip;
    }
    bytes = image.subarray(skip);
  } else {
    const list = raw.bytes;
    if (!Array.isArray(list) || list.length === 0 || !list.every((b) => isIntegerIn(b, 0, 255))) {
      return fail(`${name}.bytes`, 'must be a non-empty array of integers from 0 to 255');
    }
    bytes = Uint8Array.from(list as number[]);
  }
  if (address + bytes.length > RAM_SIZE) return fail(name, 'runs past $FFFF');
  return { cycle, address, bytes };
}

function parseLineEvent(raw: unknown, index: number): LineEvent {
  const name = `events[${index}]`;
  if (!isRecord(raw)) return fail(name, AN_OBJECT);
  const { cycle, type, asserted } = raw;
  if (!isCycle(cycle)) return fail(`${name}.cycle`, CYCLE_RANGE);
  if (type !== 'irq' && type !== 'nmi') return fail(`${name}.type`, 'must be "irq" or "nmi"');
  if (typeof asserted !== 'boolean') return fail(`${name}.asserted`, A_BOOLEAN);
  return { cycle, line: type, asserted };
}

export function parseStartState(text: string, load: (path: string) => Uint8Array): PreparedStart {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch (error) {
    return fail('JSON', (error as Error).message);
  }
  if (!isRecord(root)) return fail('(root)', AN_OBJECT);
  if (root.v !== 1) return fail('v', 'must be 1');
  if (root.scope !== 'cpu') return fail('scope', 'must be "cpu"');
  const { columns } = root;
  if (!Array.isArray(columns) || columns.length !== 2 || columns[0] !== 'bus' || columns[1] !== 'cpu') {
    return fail('columns', 'must be ["bus", "cpu"]');
  }
  const ram = parseRam(root.ram, load);
  if (root.vector !== undefined) {
    if (!isIntegerIn(root.vector, 0, 65535)) return fail('vector', ADDRESS_RANGE);
    ram[0xfffc] = root.vector & 0xff;
    ram[0xfffd] = root.vector >> 8;
  }
  const injections: Injection[] = [];
  if (root.inject !== undefined) {
    if (!Array.isArray(root.inject)) return fail('inject', AN_ARRAY);
    root.inject.forEach((entry: unknown, i: number) => {
      injections.push(parseInjection(entry, i, load));
    });
  }
  const lineEvents: LineEvent[] = [];
  if (root.events !== undefined) {
    if (!Array.isArray(root.events)) return fail('events', AN_ARRAY);
    root.events.forEach((entry: unknown, i: number) => {
      lineEvents.push(parseLineEvent(entry, i));
    });
  }
  const { stop } = root;
  if (!isRecord(stop)) return fail('stop', AN_OBJECT);
  const { cycles, pcLoop } = stop;
  if (typeof cycles !== 'number' || !Number.isSafeInteger(cycles) || cycles < 1) {
    return fail('stop.cycles', 'must be a safe integer, 1 or more');
  }
  if (pcLoop !== undefined && typeof pcLoop !== 'boolean') return fail('stop.pcLoop', A_BOOLEAN);
  injections.sort((a, b) => a.cycle - b.cycle);
  lineEvents.sort((a, b) => a.cycle - b.cycle);
  return { ram, injections, lineEvents, stopCycles: cycles, pcLoop: pcLoop === true };
}
