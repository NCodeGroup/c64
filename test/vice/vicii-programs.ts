// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads test/vice/vicii.txt, the list of VICE's VIC-II programs that test/vice/ runs: one line per program, with its
// check, its cycle limit and what the harness expects of it (docs/references/vice-testprogs.md, "The VIC-II
// programs"), and holds the corrections of the references that a decision record makes (ADR-1037 to ADR-1040).

import { readFileSync } from 'node:fs';
import type { ViceCia } from './runner.ts';
import { BLACK, BLUE, type ScreenshotPatch, type ScreenshotRun } from './screenshot.ts';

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

/** A decision record's correction of a reference screenshot: what the 6569 shows where the reference differs. */
export interface ViciiCorrection {
  /** The number of the decision record that makes the correction. */
  readonly adr: number;
  /** The bytes of graphics and the runs of pixels the correction draws over the reference, in this order. */
  readonly drawn: readonly ScreenshotPatch[];
}

/**
 * Row 105 of VICII/videomode/videomode-w.prg from column 205 to 283: pairs of background colours 1 and 2, yellow and
 * green, palette indexes 7 and 5, as the program sets $D022 and $D023 (ADR-1038).
 */
const VIDEOMODE_W_ROW_105 = `555${'7755'.repeat(19)}`;

/** The seven rows from 172 of VICII/vicii_timing's screenshots in which a cleared BMM shows from the sixth pixel. */
const TIMING_BMM_FIRST_ROW = 172;
const TIMING_BMM_ROWS = 7;
const TIMING_BMM_COLUMN = 109;

/**
 * The runs of pixels that the three screenshots of VICII/vicii_timing share where the core's screen and the reference
 * differ besides the cleared BMM's: the 14 of the g-access after a write that clears ECM in columns 120 to 127 of rows
 * 180 to 186, and the 6 of the first pixels past the window after the program's write of $D016, in columns 353 and 355
 * (ADR-1040).
 */
const TIMING_SHARED_RUNS: readonly ScreenshotRun[] = [
  { row: 180, column: 121, pixels: '0' },
  { row: 180, column: 125, pixels: '0' },
  { row: 181, column: 121, pixels: 'f00' },
  { row: 181, column: 125, pixels: 'f00' },
  { row: 182, column: 121, pixels: 'f00' },
  { row: 182, column: 125, pixels: 'f00' },
  { row: 183, column: 120, pixels: '00f' },
  { row: 183, column: 124, pixels: '00f' },
  { row: 184, column: 120, pixels: '00f' },
  { row: 184, column: 124, pixels: '00f' },
  { row: 185, column: 120, pixels: 'ff' },
  { row: 185, column: 124, pixels: 'ff' },
  { row: 186, column: 122, pixels: '0' },
  { row: 186, column: 126, pixels: '0' },
  { row: 197, column: 353, pixels: '0' },
  { row: 201, column: 355, pixels: '0' },
  { row: 202, column: 355, pixels: '0' },
  { row: 205, column: 353, pixels: '0' },
  { row: 209, column: 355, pixels: '0' },
  { row: 210, column: 355, pixels: '0' },
];

/**
 * The correction of a screenshot of VICII/vicii_timing (ADR-1040): the pixel of column 109 in each of the seven rows of
 * the BMM test, whose palette index `bmm` is the one the core draws for the program's fill of $3400 to $3FFF, then the
 * runs the three programs share.
 */
function timingCorrection(bmm: string): ViciiCorrection {
  const bmmRuns: ScreenshotRun[] = Array.from({ length: TIMING_BMM_ROWS }, (_, index) => ({
    row: TIMING_BMM_FIRST_ROW + index,
    column: TIMING_BMM_COLUMN,
    pixels: bmm,
  }));
  return { adr: 1040, drawn: [...bmmRuns, ...TIMING_SHARED_RUNS] };
}

/**
 * The first of the eight columns, 362 to 369, in which VICII/spritefetchbug/test-136-2a.prg shows the last pair of
 * bits of a line of sprite 0, at the X coordinates 354 to 361 (ADR-1039).
 */
const SPRITE_FETCH_COLUMN = 362;
/** The rows of the lines of sprite 0 whose last pair is "01", and the pair's eight pixels: $D025's black, 0. */
const SPRITE_FETCH_ROWS_01: readonly number[] = [43, 44, 51, 52, 59, 60, 67, 68, 75, 76];
const SPRITE_FETCH_PAIR_01 = '00000000';
/** The rows of the lines of sprite 0 whose last pair is "11", and the pair's eight pixels: $D026's white, 1. */
const SPRITE_FETCH_ROWS_11: readonly number[] = [47, 48, 55, 56, 63, 64, 71, 72, 79, 80];
const SPRITE_FETCH_PAIR_11 = '11111111';

/**
 * The corrections of the references, by program. The first bad line of VICII/colorfetchbug/main.prg starts in idle
 * state, in the cycle that triggers a DMA delay: VICE's reference shows the byte at $3FFF there, $55, in row 32 from
 * column 40, and the 6569 the byte at $38FF, $8A, in black over the blue background (ADR-1037; docs/designs/vic-ii.md,
 * Q17). Five references of VICII/videomode take the pixels of the step after a write that clears ECM or BMM as the
 * captured 6569R5 and videomode-y.prg's reference show them, and videomode-w.prg's the colours its program sets
 * (ADR-1038; docs/references/vice-vicii-captures.md). VICII/spritefetchbug/test-136-2a.prg takes both bits of sprite
 * 0's last pair in the eight pixels that show it while the sprite's shift register is frozen, as the 6569R3 of the
 * folder's readme shows them (ADR-1039; docs/references/vice-testprogs.md, "VICII/spritefetchbug"). The three
 * screenshots of VICII/vicii_timing take the 45 pixels in which the core's screen differs, 27 runs each: the 6569R5's
 * pixels after a write that clears BMM or ECM, and the six past the window where VICE's pixel pipeline starts a
 * background pair in cycle 58 and the oracle and the core do not (ADR-1040; docs/references/vice-vicii-captures.md).
 */
export const VICII_CORRECTIONS: ReadonlyMap<string, ViciiCorrection> = new Map([
  [
    'VICII/colorfetchbug/main.prg',
    { adr: 1037, drawn: [{ row: 32, column: 40, byte: 0x8a, foreground: BLACK, background: BLUE }] },
  ],
  ['VICII/videomode/videomode2.prg', { adr: 1038, drawn: [{ row: 110, column: 149, pixels: '6' }] }],
  [
    'VICII/videomode/videomode-v.prg',
    {
      adr: 1038,
      drawn: [
        { row: 100, column: 232, pixels: 'ee22' },
        { row: 100, column: 239, pixels: '6' },
        { row: 105, column: 189, pixels: '7' },
      ],
    },
  ],
  [
    'VICII/videomode/videomode-w.prg',
    {
      adr: 1038,
      drawn: [
        { row: 100, column: 237, pixels: '6' },
        { row: 105, column: 205, pixels: VIDEOMODE_W_ROW_105 },
      ],
    },
  ],
  [
    'VICII/videomode/videomode-x.prg',
    {
      adr: 1038,
      drawn: [
        { row: 105, column: 134, pixels: '22' },
        { row: 105, column: 285, pixels: 'e' },
      ],
    },
  ],
  [
    'VICII/videomode/videomode-z.prg',
    {
      adr: 1038,
      drawn: [
        { row: 105, column: 216, pixels: '2' },
        { row: 105, column: 221, pixels: '3' },
        { row: 105, column: 223, pixels: '3' },
      ],
    },
  ],
  [
    'VICII/spritefetchbug/test-136-2a.prg',
    {
      adr: 1039,
      drawn: [
        ...SPRITE_FETCH_ROWS_01.map((row) => ({ row, column: SPRITE_FETCH_COLUMN, pixels: SPRITE_FETCH_PAIR_01 })),
        ...SPRITE_FETCH_ROWS_11.map((row) => ({ row, column: SPRITE_FETCH_COLUMN, pixels: SPRITE_FETCH_PAIR_11 })),
      ],
    },
  ],
  ['VICII/vicii_timing/vicii_reg_timing.prg', timingCorrection('0')],
  ['VICII/vicii_timing/vicii_reg_timing-a5.prg', timingCorrection('f')],
  ['VICII/vicii_timing/vicii_reg_timing-ff.prg', timingCorrection('f')],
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
