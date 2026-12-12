// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads test/vice/programs.txt, the list of VICE's CPU, CIA and interrupt programs that test/vice/ runs: one line per
// program and CIA, with its cycle limit and what the harness expects of it (docs/references/vice-testprogs.md, "The
// CPU, CIA and interrupt programs").

import { readFileSync } from 'node:fs';
import type { ViceCia } from './runner.ts';

/** What a program needs that the machine can't yet do. */
export type ViceNeed = 'ntsc' | 'drive' | 'sprites';

/** What the harness expects of a program. */
export type ViceExpect =
  | 'pass' // $00 at $D7FF
  | 'fail' // another byte at $D7FF, as VICE's expect:error says
  | 'timeout' // no write to $D7FF, as VICE's expect:timeout says
  | { readonly bug: number } // fails, as the open Bug of that number records
  | { readonly needs: ViceNeed }; // listed and not run

/** One line of the list. */
export interface ViceProgram {
  /** The path in the set vice-testprogs, such as `CPU/lax/lax.prg`. */
  readonly path: string;
  /** The CIA the program runs on. */
  readonly cia: ViceCia;
  /** The cycle limit, counted from power-on. */
  readonly limit: number;
  /** What the harness expects. */
  readonly expect: ViceExpect;
}

/** Whether `expect` lists a program as one that needs what the machine can't yet do, which no test runs. */
export function viceNeeds(expect: ViceExpect): expect is { readonly needs: ViceNeed } {
  return typeof expect === 'object' && 'needs' in expect;
}

const FIELDS = 4;
const PATH = /^(CPU|CIA|interrupts)\/[A-Za-z0-9._/-]+\.prg$/;
const LIMIT = /^[1-9][0-9]*$/;
const BUG = /^bug ([1-9][0-9]*)$/;
const NEEDS = /^needs (ntsc|drive|sprites)$/;

function parseExpect(text: string, where: string): ViceExpect {
  if (text === 'pass' || text === 'fail' || text === 'timeout') return text;
  const bug = BUG.exec(text);
  if (bug !== null) return { bug: Number(bug[1]) };
  const needs = NEEDS.exec(text);
  if (needs !== null) return { needs: needs[1] as ViceNeed };
  throw new Error(`${where}: ${text} is not pass, fail, timeout, bug <n> or needs <ntsc|drive|sprites>`);
}

/** Parses the text of programs.txt: blank lines and lines that start with `#` are skipped. */
export function parseVicePrograms(text: string): ViceProgram[] {
  const programs: ViceProgram[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trimEnd();
    if (line === '' || line.startsWith('#')) continue;
    const where = `test/vice/programs.txt line ${index + 1}`;
    const fields = line.split(',');
    if (fields.length !== FIELDS) throw new Error(`${where}: ${fields.length} fields, not ${FIELDS}`);
    const [path = '', cia = '', limit = '', expect = ''] = fields;
    if (!PATH.test(path) || path.split('/').includes('..')) {
      throw new Error(`${where}: ${path} is not a program of CPU/, CIA/ or interrupts/`);
    }
    if (cia !== 'old' && cia !== 'new') throw new Error(`${where}: the CIA ${cia} is not old or new`);
    if (!LIMIT.test(limit) || !Number.isSafeInteger(Number(limit))) {
      throw new Error(`${where}: the limit ${limit} is not a cycle count`);
    }
    const key = `${path},${cia}`;
    if (seen.has(key)) throw new Error(`${where}: ${path} on the ${cia} CIA is listed twice`);
    seen.add(key);
    programs.push({ path, cia, limit: Number(limit), expect: parseExpect(expect, where) });
  }
  return programs;
}

/** Every program of the list, in VICE's order. */
export const VICE_PROGRAMS: readonly ViceProgram[] = parseVicePrograms(
  readFileSync(new URL('./programs.txt', import.meta.url), 'utf8'),
);
