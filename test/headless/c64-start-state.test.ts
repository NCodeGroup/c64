// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { parseC64StartState, startScope } from '../../packages/core/src/headless/c64-start-state.ts';

const files = new Map<string, Uint8Array>([['image.bin', Uint8Array.from([0xa9, 0x01, 0x60])]]);
const load = (path: string): Uint8Array => {
  const bytes = files.get(path);
  if (bytes === undefined) throw new Error(`no file ${path}`);
  return bytes;
};

const pattern = { pattern: 'blocks', period: 128, first: 0, second: 255 };

// A valid state with `overrides` on top; an override of undefined drops the key.
function state(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    v: 1,
    scope: 'c64',
    model: '6569',
    roms: 'open-roms',
    columns: ['bus', 'cpu', 'vic', 'cia1', 'cia2', 'port'],
    stop: { cycles: 10 },
    ...overrides,
  });
}

function rejects(overrides: Record<string, unknown>, message: string): void {
  expect(() => parseC64StartState(state(overrides), load)).toThrow(`start state: ${message}`);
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
      state({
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
    const start = parseC64StartState(state(), load);
    expect(start.ram).toBeNull();
    expect(start.injections).toEqual([]);
    expect(start.events).toEqual([]);
    expect(start.stopCycles).toBe(10);
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseC64StartState('{', load)).toThrow(/^start state: JSON: /);
  });

  it('rejects a root that is not an object', () => {
    expect(() => parseC64StartState('[]', load)).toThrow('start state: (root): must be an object');
  });

  it('rejects each field that is wrong', () => {
    rejects({ v: 2 }, 'v: must be 1');
    rejects({ scope: 'cpu' }, 'scope: must be "c64"');
    rejects({ model: '6567' }, 'model: must be "6569"');
    rejects({ model: undefined }, 'model: must be "6569"');
    rejects({ cia: '8521' }, 'cia: must be "6526"');
    rejects({ sid: '8580' }, 'sid: must be "6581"');
    rejects({ roms: 'env' }, 'roms: must be "open-roms"');
    rejects({ roms: undefined }, 'roms: must be "open-roms"');
    rejects({ columns: ['bus', 'cpu'] }, 'columns: must be ["bus", "cpu", "vic", "cia1", "cia2", "port"]');
    rejects(
      { columns: ['bus', 'cpu', 'vic', 'cia2', 'cia1', 'port'] },
      'columns: must be ["bus", "cpu", "vic", "cia1", "cia2", "port"]',
    );
    rejects({ ram: { file: 'image.bin' } }, 'ram: must be the "blocks" pattern');
    rejects({ ram: 3 }, 'ram: must be an object with exactly one of "pattern" and "file"');
    rejects({ inject: 3 }, 'inject: must be an array');
    rejects(
      { inject: [{ cycle: 0, address: 0 }] },
      'inject[0]: must be an object with exactly one of "file" and "bytes"',
    );
    rejects({ events: 3 }, 'events: must be an array');
    rejects({ events: [3] }, 'events[0]: must be an object');
    rejects({ events: [{ cycle: -1, type: 'reset' }] }, 'events[0].cycle: must be a safe integer, 0 or more');
    rejects({ events: [{ cycle: 0, type: 'irq' }] }, 'events[0].type: must be "keys" or "reset"');
    rejects(
      { events: [{ cycle: 0, type: 'keys', words: [0, 0] }] },
      'events[0].words: must be an array of three integers from 0 to 4294967295',
    );
    rejects(
      { events: [{ cycle: 0, type: 'keys', words: [0, 4294967296, 0] }] },
      'events[0].words: must be an array of three integers from 0 to 4294967295',
    );
    rejects({ events: [{ cycle: 0, type: 'keys', words: [0, 0, 1] }] }, 'events[0].words[2]: must be 0');
    rejects({ stop: 3 }, 'stop: must be an object');
    rejects({ stop: { cycles: 0 } }, 'stop.cycles: must be a safe integer, 1 or more');
    rejects({ stop: { cycles: 5, debugCart: true } }, 'stop.debugCart: must be absent or false');
  });
});
