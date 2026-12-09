// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The start states of scope c64 that both parsers refuse, with the problem each reports after "start state: ", and
// one both accept at the limits: test/headless/c64-start-state.test.ts runs them through
// packages/core/src/headless/c64-start-state.ts and test/tools/oracle-runner.test.ts through
// tools/oracle/src/c64-start-state.h, so the two parsers stay in step.

/** A valid state with `overrides` on top; an override of undefined drops the key. */
export function c64StartText(overrides: Record<string, unknown> = {}): string {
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

export interface C64Reject {
  readonly overrides: Record<string, unknown>;
  readonly message: string;
}

export const C64_REJECTS: readonly C64Reject[] = [
  { overrides: { v: 2 }, message: 'v: must be 1' },
  { overrides: { model: '6567' }, message: 'model: must be "6569"' },
  { overrides: { model: undefined }, message: 'model: must be "6569"' },
  { overrides: { cia: '8521' }, message: 'cia: must be "6526"' },
  { overrides: { sid: '8580' }, message: 'sid: must be "6581"' },
  { overrides: { roms: 'kernal' }, message: 'roms: must be "open-roms" or "env"' },
  { overrides: { roms: undefined }, message: 'roms: must be "open-roms" or "env"' },
  {
    overrides: { columns: ['bus', 'cpu'] },
    message: 'columns: must be ["bus", "cpu", "vic", "cia1", "cia2", "port"]',
  },
  {
    overrides: { columns: ['bus', 'cpu', 'vic', 'cia2', 'cia1', 'port'] },
    message: 'columns: must be ["bus", "cpu", "vic", "cia1", "cia2", "port"]',
  },
  { overrides: { ram: { file: 'image.bin' } }, message: 'ram: must be the "blocks" pattern' },
  { overrides: { ram: 3 }, message: 'ram: must be an object with exactly one of "pattern" and "file"' },
  { overrides: { inject: 3 }, message: 'inject: must be an array' },
  {
    overrides: { inject: [{ cycle: 0, address: 0 }] },
    message: 'inject[0]: must be an object with exactly one of "file" and "bytes"',
  },
  { overrides: { events: 3 }, message: 'events: must be an array' },
  { overrides: { events: [3] }, message: 'events[0]: must be an object' },
  {
    overrides: { events: [{ cycle: -1, type: 'reset' }] },
    message: 'events[0].cycle: must be a safe integer, 0 or more',
  },
  { overrides: { events: [{ cycle: 0, type: 'irq' }] }, message: 'events[0].type: must be "keys" or "reset"' },
  {
    overrides: { events: [{ cycle: 0, type: 'keys', words: [0, 0] }] },
    message: 'events[0].words: must be an array of three integers from 0 to 4294967295',
  },
  {
    overrides: { events: [{ cycle: 0, type: 'keys', words: [0, 4294967296, 0] }] },
    message: 'events[0].words: must be an array of three integers from 0 to 4294967295',
  },
  { overrides: { events: [{ cycle: 0, type: 'keys', words: [0, 0, 1] }] }, message: 'events[0].words[2]: must be 0' },
  { overrides: { stop: 3 }, message: 'stop: must be an object' },
  { overrides: { stop: { cycles: 0 } }, message: 'stop.cycles: must be a safe integer, 1 or more' },
  { overrides: { stop: { cycles: 5, debugCart: true } }, message: 'stop.debugCart: must be absent or false' },
];

export const C64_AT_THE_LIMITS: Record<string, unknown> = {
  events: [{ cycle: 0, type: 'keys', words: [4294967295, 4294967295, 0] }],
  stop: { cycles: 1 },
};
