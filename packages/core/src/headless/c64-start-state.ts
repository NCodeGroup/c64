// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The start state of the headless runner in scope `c64`: `docs/designs/emulator-design.md` section 11.3.
// The parser takes the file's text and a function that loads the files it names, so it needs no Node.js API.
// Its twin in the oracle's runner is tools/oracle/src/c64-start-state.h, which accepts and rejects the same files with
// the same messages; both run the refusals of test/headless/c64-start-state-cases.ts.

import {
  AN_ARRAY,
  AN_OBJECT,
  fail,
  type Injection,
  isCycle,
  isIntegerIn,
  isRecord,
  parseInjection,
  parseRam,
} from './start-state.ts';

export type C64Event =
  | {
      readonly cycle: number;
      readonly type: 'keys';
      readonly lo: number;
      readonly hi: number;
    }
  | { readonly cycle: number; readonly type: 'reset' };

export interface PreparedC64Start {
  readonly roms: 'open-roms' | 'env'; // the Open ROMs, or Commodore's from the folder C64_ROMS names
  readonly ram: Uint8Array | null; // the blocks pattern, 65,536 bytes; null leaves power-on's RAM
  readonly injections: readonly Injection[]; // sorted by cycle; the file's order within a cycle
  readonly events: readonly C64Event[]; // the same
  readonly stopCycles: number;
}

const CYCLE_RANGE = 'must be a safe integer, 0 or more';
const WORD_MAX = 4294967295;

// The root's "scope" when it is a string, else ''; a caller picks the parser from it.
export function startScope(text: string): string {
  try {
    const root: unknown = JSON.parse(text);
    if (isRecord(root) && typeof root.scope === 'string') return root.scope;
  } catch {
    // Not JSON: the parser the caller picks reports it.
  }
  return '';
}

function parseC64Event(raw: unknown, index: number): C64Event {
  const name = `events[${index}]`;
  if (!isRecord(raw)) return fail(name, AN_OBJECT);
  const { cycle, type } = raw;
  if (!isCycle(cycle)) return fail(`${name}.cycle`, CYCLE_RANGE);
  if (type === 'reset') return { cycle, type };
  if (type !== 'keys') return fail(`${name}.type`, 'must be "keys" or "reset"');
  const { words } = raw;
  if (!Array.isArray(words) || words.length !== 3 || !words.every((w) => isIntegerIn(w, 0, WORD_MAX))) {
    return fail(`${name}.words`, `must be an array of three integers from 0 to ${WORD_MAX}`);
  }
  if (words[2] !== 0) return fail(`${name}.words[2]`, 'must be 0');
  return { cycle, type, lo: (words[0] as number) | 0, hi: (words[1] as number) | 0 };
}

export function parseC64StartState(text: string, load: (path: string) => Uint8Array): PreparedC64Start {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch (error) {
    return fail('JSON', (error as Error).message);
  }
  if (!isRecord(root)) return fail('(root)', AN_OBJECT);
  if (root.v !== 1) return fail('v', 'must be 1');
  if (root.scope !== 'c64') return fail('scope', 'must be "c64"');
  if (root.model !== '6569') return fail('model', 'must be "6569"');
  if (root.cia !== undefined && root.cia !== '6526') return fail('cia', 'must be "6526"');
  if (root.sid !== undefined && root.sid !== '6581') return fail('sid', 'must be "6581"');
  const { roms } = root;
  if (roms !== 'open-roms' && roms !== 'env') return fail('roms', 'must be "open-roms" or "env"');
  const { columns } = root;
  const names = ['bus', 'cpu', 'vic', 'cia1', 'cia2', 'port'];
  if (!Array.isArray(columns) || columns.length !== names.length || !names.every((n, i) => columns[i] === n)) {
    return fail('columns', 'must be ["bus", "cpu", "vic", "cia1", "cia2", "port"]');
  }
  let ram: Uint8Array | null = null;
  if (root.ram !== undefined) {
    if (isRecord(root.ram) && 'file' in root.ram) return fail('ram', 'must be the "blocks" pattern');
    ram = parseRam(root.ram, load);
  }
  const injections: Injection[] = [];
  if (root.inject !== undefined) {
    if (!Array.isArray(root.inject)) return fail('inject', AN_ARRAY);
    root.inject.forEach((entry: unknown, i: number) => {
      injections.push(parseInjection(entry, i, load));
    });
  }
  const events: C64Event[] = [];
  if (root.events !== undefined) {
    if (!Array.isArray(root.events)) return fail('events', AN_ARRAY);
    root.events.forEach((entry: unknown, i: number) => {
      events.push(parseC64Event(entry, i));
    });
  }
  const { stop } = root;
  if (!isRecord(stop)) return fail('stop', AN_OBJECT);
  const { cycles, debugCart } = stop;
  if (typeof cycles !== 'number' || !Number.isSafeInteger(cycles) || cycles < 1) {
    return fail('stop.cycles', 'must be a safe integer, 1 or more');
  }
  if (debugCart !== undefined && debugCart !== false) return fail('stop.debugCart', 'must be absent or false');
  injections.sort((a, b) => a.cycle - b.cycle);
  events.sort((a, b) => a.cycle - b.cycle);
  return { roms, ram, injections, events, stopCycles: cycles };
}
