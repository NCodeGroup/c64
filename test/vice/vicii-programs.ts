// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads test/vice/vicii.txt, the list of VICE's VIC-II programs that test/vice/ runs: one line per program, with its
// check, its cycle limit and what the harness expects of it (docs/references/vice-testprogs.md, "The VIC-II
// programs"), and holds the corrections of the references that a decision record makes (ADR-1037).

import { readFileSync } from 'node:fs';
import type { ViceCia } from './runner.ts';
import { BLACK, BLUE, type ScreenshotByte } from './screenshot.ts';

/**
 * The CIA of VICE's VIC-II programs: testbench/c64-testlist.in names none for them, so the old one, as for the others.
 */
export const VICII_CIA: ViceCia = 'old';

/** How a program gives its verdict: its byte at `$D7FF`, or its screen against its reference screenshot. */
export type ViciiCheck = 'exitcode' | 'screenshot';

/** What the harness expects of a program. */
export type ViciiExpect =
  | 'pass' // $00 at $D7FF, or the reference's screen
  | { readonly bug: number } // fails, as the open Bug of that number records
  | { readonly adr: number }; // the reference's screen, as the decision record of that number corrects it

/** One line of the list. */
export interface ViciiProgram {
  /** The path in the set vice-testprogs, such as `VICII/dentest/den01-48-0.prg`. */
  readonly path: string;
  /** How the program gives its verdict. */
  readonly check: ViciiCheck;
  /** The cycle limit, counted from power-on. */
  readonly limit: number;
  /** What the harness expects. */
  readonly expect: ViciiExpect;
}

const FIELDS = 4;
const PATH = /^VICII\/[A-Za-z0-9._/-]+\.prg$/;
const LIMIT = /^[1-9][0-9]*$/;
const BUG = /^bug ([1-9][0-9]*)$/;
const ADR = /^adr ([1-9][0-9]*)$/;

/** A decision record's correction of a reference screenshot: the byte the 6569 shows where the reference differs. */
export interface ViciiCorrection {
  /** The number of the decision record that makes the correction. */
  readonly adr: number;
  /** The eight pixels the correction draws over the reference. */
  readonly drawn: ScreenshotByte;
}

/**
 * The corrections of the references, by program. The first bad line of VICII/colorfetchbug/main.prg starts in idle
 * state, in the cycle that triggers a DMA delay: VICE's reference shows the byte at $3FFF there, $55, in row 32 from
 * column 40, and the 6569 the byte at $38FF, $8A, in black over the blue background (ADR-1037; docs/designs/vic-ii.md,
 * Q17).
 */
export const VICII_CORRECTIONS: ReadonlyMap<string, ViciiCorrection> = new Map([
  [
    'VICII/colorfetchbug/main.prg',
    { adr: 1037, drawn: { row: 32, column: 40, byte: 0x8a, foreground: BLACK, background: BLUE } },
  ],
]);

function parseExpect(text: string, where: string): ViciiExpect {
  if (text === 'pass') return text;
  const bug = BUG.exec(text);
  if (bug !== null) return { bug: Number(bug[1]) };
  const adr = ADR.exec(text);
  if (adr !== null) return { adr: Number(adr[1]) };
  throw new Error(`${where}: ${text} is not pass, bug <n> or adr <n>`);
}

/** Parses the text of vicii.txt: blank lines and lines that start with `#` are skipped. */
export function parseViciiPrograms(text: string): ViciiProgram[] {
  const programs: ViciiProgram[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trimEnd();
    if (line === '' || line.startsWith('#')) continue;
    const where = `test/vice/vicii.txt line ${index + 1}`;
    const fields = line.split(',');
    if (fields.length !== FIELDS) throw new Error(`${where}: ${fields.length} fields, not ${FIELDS}`);
    const [path = '', check = '', limit = '', expect = ''] = fields;
    if (!PATH.test(path) || path.split('/').includes('..')) {
      throw new Error(`${where}: ${path} is not a program of VICII/`);
    }
    if (check !== 'exitcode' && check !== 'screenshot') {
      throw new Error(`${where}: the check ${check} is not exitcode or screenshot`);
    }
    if (!LIMIT.test(limit) || !Number.isSafeInteger(Number(limit))) {
      throw new Error(`${where}: the limit ${limit} is not a cycle count`);
    }
    if (seen.has(path)) throw new Error(`${where}: ${path} is listed twice`);
    seen.add(path);
    const expected = parseExpect(expect, where);
    if (typeof expected === 'object' && 'adr' in expected) {
      if (check !== 'screenshot') {
        throw new Error(`${where}: an exitcode line has no reference for ADR-${expected.adr} to correct`);
      }
      if (VICII_CORRECTIONS.get(path)?.adr !== expected.adr) {
        throw new Error(`${where}: ADR-${expected.adr} corrects no reference of ${path}`);
      }
    }
    programs.push({ path, check, limit: Number(limit), expect: expected });
  }
  return programs;
}

/** The reference screenshot of the program `path`: `references/<program>.png` in its folder, as VICE names it. */
export function viciiReference(path: string): string {
  const slash = path.lastIndexOf('/');
  return `${path.slice(0, slash)}/references/${path.slice(slash + 1)}.png`;
}

/** Every program of the list, in VICE's order. */
export const VICII_PROGRAMS: readonly ViciiProgram[] = parseViciiPrograms(
  readFileSync(new URL('./vicii.txt', import.meta.url), 'utf8'),
);
