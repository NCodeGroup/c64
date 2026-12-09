// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { parseC64StartState, startScope } from '../../packages/core/src/headless/c64-start-state.ts';
import { C64_REJECTS, c64StartText } from './c64-start-state-cases.ts';

const files = new Map<string, Uint8Array>([['image.bin', Uint8Array.from([0xa9, 0x01, 0x60])]]);
const load = (path: string): Uint8Array => {
  const bytes = files.get(path);
  if (bytes === undefined) throw new Error(`no file ${path}`);
  return bytes;
};

const pattern = { pattern: 'blocks', period: 128, first: 0, second: 255 };

function rejects(overrides: Record<string, unknown>, message: string): void {
  expect(() => parseC64StartState(c64StartText(overrides), load)).toThrow(`start state: ${message}`);
}

describe('startScope', () => {
  it('reads the scope, or answers an empty string', () => {
    expect(startScope('{"scope":"c64"}')).toBe('c64');
    expect(startScope('{"scope":"cpu"}')).toBe('cpu');
    expect(startScope('{"scope":3}')).toBe('');
    expect(startScope('[]')).toBe('');
    expect(startScope('{')).toBe('');
  });
});

describe('parseC64StartState', () => {
  it('accepts a file with every field', () => {
    const start = parseC64StartState(
      c64StartText({
        cia: '6526',
        sid: '6581',
        ram: pattern,
        inject: [
          { cycle: 5, address: 0x8000, bytes: [1, 2] },
          { cycle: 0, address: 0x8009, file: 'image.bin', skip: 1 },
          { cycle: 5, address: 0x8100, bytes: [3] },
        ],
        events: [
          { cycle: 30, type: 'reset' },
          { cycle: 20, type: 'keys', words: [0x80000001, 0x00000002, 0] },
          { cycle: 20, type: 'keys', words: [0, 0, 0] },
        ],
        stop: { cycles: 1000, debugCart: false },
      }),
      load,
    );
    expect(start.ram?.length).toBe(65536);
    expect([0, 63, 64, 127, 128].map((i) => start.ram?.[i])).toEqual([0, 0, 255, 255, 0]);
    expect(start.injections.map((i) => [i.cycle, i.address, [...i.bytes]])).toEqual([
      [0, 0x8009, [0x01, 0x60]],
      [5, 0x8000, [1, 2]],
      [5, 0x8100, [3]],
    ]);
    expect(start.events).toEqual([
      { cycle: 20, type: 'keys', lo: -0x7fffffff, hi: 2 },
      { cycle: 20, type: 'keys', lo: 0, hi: 0 },
      { cycle: 30, type: 'reset' },
    ]);
    expect(start.stopCycles).toBe(1000);
  });

  it('leaves power-on RAM, the injections and the events empty when absent', () => {
    const start = parseC64StartState(c64StartText(), load);
    expect(start.roms).toBe('open-roms');
    expect(start.ram).toBeNull();
    expect(start.injections).toEqual([]);
    expect(start.events).toEqual([]);
    expect(start.stopCycles).toBe(10);
  });

  it('accepts the largest keyboard words', () => {
    const start = parseC64StartState(
      c64StartText({ events: [{ cycle: 0, type: 'keys', words: [4294967295, 4294967295, 0] }] }),
      load,
    );
    expect(start.events).toEqual([{ cycle: 0, type: 'keys', lo: -1, hi: -1 }]);
  });

  it('accepts a run of one cycle', () => {
    const start = parseC64StartState(c64StartText({ stop: { cycles: 1 } }), load);
    expect(start.stopCycles).toBe(1);
  });

  it('reads roms "env", the ROMs of the folder C64_ROMS names', () => {
    const start = parseC64StartState(c64StartText({ roms: 'env' }), load);
    expect(start.roms).toBe('env');
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseC64StartState('{', load)).toThrow(/^start state: JSON: /);
  });

  it('rejects a root that is not an object', () => {
    expect(() => parseC64StartState('[]', load)).toThrow('start state: (root): must be an object');
  });

  it('rejects each field that is wrong', () => {
    // The oracle's runner reads such a file as scope cpu, so this row is the core's alone.
    rejects({ scope: 'cpu' }, 'scope: must be "c64"');
    for (const { overrides, message } of C64_REJECTS) rejects(overrides, message);
  });
});
