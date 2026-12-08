// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { parseStartState } from '../../packages/core/src/headless/start-state.ts';

const files = new Map<string, Uint8Array>([
  ['image.bin', Uint8Array.from([0xa9, 0x01, 0x60])],
  ['four.bin', Uint8Array.from([1, 2, 3, 4])],
  ['big.bin', new Uint8Array(65537)],
  ['empty.bin', new Uint8Array(0)],
]);
const loaded: string[] = [];
const load = (path: string): Uint8Array => {
  loaded.push(path);
  const bytes = files.get(path);
  if (bytes === undefined) throw new Error(`no file ${path}`);
  return bytes;
};

const pattern = { pattern: 'blocks', period: 128, first: 0, second: 255 };

// A valid state with `overrides` on top; an override of undefined drops the key.
function state(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    v: 1,
    scope: 'cpu',
    columns: ['bus', 'cpu'],
    ram: pattern,
    stop: { cycles: 10 },
    ...overrides,
  });
}

describe('parseStartState', () => {
  it('builds a pattern of blocks', () => {
    const start = parseStartState(state(), load);
    expect(start.ram.length).toBe(65536);
    expect([0, 63, 64, 127, 128].map((i) => start.ram[i])).toEqual([0, 0, 255, 255, 0]);
    expect(start.injections).toEqual([]);
    expect(start.lineEvents).toEqual([]);
    expect(start.stopCycles).toBe(10);
    expect(start.pcLoop).toBe(false);
  });

  it('loads a RAM image and writes the vector', () => {
    loaded.length = 0;
    const start = parseStartState(state({ ram: { file: 'image.bin' }, vector: 0x0400 }), load);
    expect([...start.ram.subarray(0, 4)]).toEqual([0xa9, 0x01, 0x60, 0]);
    expect(start.ram[0xfffc]).toBe(0x00);
    expect(start.ram[0xfffd]).toBe(0x04);
    expect(loaded).toEqual(['image.bin']);
  });

  it('reads pcLoop', () => {
    expect(parseStartState(state({ stop: { cycles: 5, pcLoop: true } }), load).pcLoop).toBe(true);
    expect(parseStartState(state({ stop: { cycles: 5, pcLoop: false } }), load).pcLoop).toBe(false);
  });

  it('injects a file after skipping leading bytes, or inline bytes', () => {
    const start = parseStartState(
      state({
        inject: [
          { cycle: 0, address: 0x0200, file: 'four.bin', skip: 2 },
          { cycle: 1, address: 0xfffe, bytes: [7, 8] },
          { cycle: 2, address: 0x0300, file: 'four.bin' },
        ],
      }),
      load,
    );
    expect(start.injections.map((x) => [x.cycle, x.address, [...x.bytes]])).toEqual([
      [0, 0x0200, [3, 4]],
      [1, 0xfffe, [7, 8]],
      [2, 0x0300, [1, 2, 3, 4]],
    ]);
  });

  it('sorts injections and events by cycle and keeps the file order within a cycle', () => {
    const start = parseStartState(
      state({
        inject: [
          { cycle: 5, address: 1, bytes: [1] },
          { cycle: 0, address: 2, bytes: [2] },
          { cycle: 5, address: 3, bytes: [3] },
        ],
        events: [
          { cycle: 9, type: 'nmi', asserted: false },
          { cycle: 3, type: 'irq', asserted: true },
          { cycle: 9, type: 'irq', asserted: false },
        ],
      }),
      load,
    );
    expect(start.injections.map((x) => [x.cycle, x.address])).toEqual([
      [0, 2],
      [5, 1],
      [5, 3],
    ]);
    expect(start.lineEvents).toEqual([
      { cycle: 3, line: 'irq', asserted: true },
      { cycle: 9, line: 'nmi', asserted: false },
      { cycle: 9, line: 'irq', asserted: false },
    ]);
  });

  it('rejects an injection whose file is empty', () => {
    const text = state({ inject: [{ cycle: 0, address: 0, file: 'empty.bin' }] });
    expect(() => parseStartState(text, load)).toThrow(/inject\[0\]\.file: must hold at least 1 byte/);
  });

  it("accepts every limit's last valid value", () => {
    const fullImage = new Uint8Array(65536);
    fullImage[65535] = 0x5a;
    const loadFull = (path: string): Uint8Array => (path === 'full.bin' ? fullImage : load(path));

    const blocks = parseStartState(state({ ram: { ...pattern, period: 65536 } }), load);
    expect([blocks.ram[0], blocks.ram[32767], blocks.ram[32768], blocks.ram[65535]]).toEqual([0, 0, 255, 255]);

    expect(parseStartState(state({ ram: { file: 'full.bin' } }), loadFull).ram[65535]).toBe(0x5a);

    const vector = parseStartState(state({ vector: 65535 }), load);
    expect([vector.ram[0xfffc], vector.ram[0xfffd]]).toEqual([0xff, 0xff]);

    const inline = parseStartState(state({ inject: [{ cycle: 0, address: 65534, bytes: [1, 2] }] }), load);
    expect(inline.injections.map((x) => [x.address, x.bytes.length])).toEqual([[65534, 2]]);

    const skipped = parseStartState(state({ inject: [{ cycle: 0, address: 0, file: 'four.bin', skip: 3 }] }), load);
    expect(skipped.injections.map((x) => [...x.bytes])).toEqual([[4]]);
  });

  const bad: readonly [field: string, text: string][] = [
    ['JSON', '{'],
    ['\\(root\\)', '[]'],
    ['\\(root\\)', 'null'],
    ['v', state({ v: 2 })],
    ['scope', state({ scope: 'machine' })],
    ['columns', state({ columns: ['bus'] })],
    ['columns', state({ columns: 'bus,cpu' })],
    ['columns', state({ columns: ['bus', 'vic'] })],
    ['ram', state({ ram: 5 })],
    ['ram', state({ ram: {} })],
    ['ram', state({ ram: { ...pattern, file: 'image.bin' } })],
    ['ram\\.pattern', state({ ram: { ...pattern, pattern: 'stripes' } })],
    ['ram\\.period', state({ ram: { ...pattern, period: 3 } })],
    ['ram\\.period', state({ ram: { ...pattern, period: 0 } })],
    ['ram\\.period', state({ ram: { ...pattern, period: '128' } })],
    ['ram\\.first', state({ ram: { ...pattern, first: 256 } })],
    ['ram\\.second', state({ ram: { ...pattern, second: -1 } })],
    ['ram\\.file', state({ ram: { file: '' } })],
    ['ram\\.file', state({ ram: { file: 'big.bin' } })],
    ['ram\\.file', state({ ram: { file: 'empty.bin' } })],
    ['vector', state({ vector: 65536 })],
    ['inject', state({ inject: {} })],
    ['inject\\[0\\]', state({ inject: [5] })],
    ['inject\\[0\\]', state({ inject: [{ cycle: 0, address: 0 }] })],
    ['inject\\[0\\]', state({ inject: [{ cycle: 0, address: 0, file: 'four.bin', bytes: [1] }] })],
    [
      'inject\\[1\\]',
      state({
        inject: [
          { cycle: 0, address: 0, bytes: [1] },
          { cycle: 0, address: 65535, bytes: [1, 2] },
        ],
      }),
    ],
    ['inject\\[0\\]\\.cycle', state({ inject: [{ cycle: -1, address: 0, bytes: [1] }] })],
    ['inject\\[0\\]\\.address', state({ inject: [{ cycle: 0, address: 65536, bytes: [1] }] })],
    ['inject\\[0\\]\\.file', state({ inject: [{ cycle: 0, address: 0, file: '' }] })],
    ['inject\\[0\\]\\.skip', state({ inject: [{ cycle: 0, address: 0, file: 'four.bin', skip: 4 }] })],
    ['inject\\[0\\]\\.bytes', state({ inject: [{ cycle: 0, address: 0, bytes: [] }] })],
    ['inject\\[0\\]\\.bytes', state({ inject: [{ cycle: 0, address: 0, bytes: [256] }] })],
    ['inject\\[0\\]\\.bytes', state({ inject: [{ cycle: 0, address: 0, bytes: 'ab' }] })],
    ['events', state({ events: 'irq' })],
    ['events\\[0\\]', state({ events: [null] })],
    ['events\\[0\\]\\.cycle', state({ events: [{ cycle: 1.5, type: 'irq', asserted: true }] })],
    ['events\\[0\\]\\.type', state({ events: [{ cycle: 0, type: 'brk', asserted: true }] })],
    ['events\\[0\\]\\.asserted', state({ events: [{ cycle: 0, type: 'irq', asserted: 1 }] })],
    ['stop', state({ stop: undefined })],
    ['stop\\.cycles', state({ stop: {} })],
    ['stop\\.cycles', state({ stop: { cycles: 0 } })],
    ['stop\\.pcLoop', state({ stop: { cycles: 1, pcLoop: 'yes' } })],
  ];

  it.each(bad)('rejects a malformed state at %s', (field, text) => {
    expect(() => parseStartState(text, load)).toThrow(new RegExp(`^start state: ${field}: `));
  });
});
