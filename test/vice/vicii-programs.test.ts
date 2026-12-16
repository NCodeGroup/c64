// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The list of VICE's VIC-II programs against VICE's own list (docs/references/vice-testprogs.md, "The VIC-II
// programs"), and the refusals of its parser.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  parseViciiPrograms,
  VICII_CORRECTIONS,
  VICII_PROGRAMS,
  type ViciiProgram,
  viciiReference,
} from './vicii-programs.ts';

// The line whose reference, a screenshot of VICE, shows the byte at $3FFF where the 6569 reads $38FF, which ADR-1037
// corrects (docs/references/vice-testprogs.md, "VICII/vsp-tester"; docs/designs/vic-ii.md, Q17).
const DMA_DELAY_REFERENCE = 'VICII/colorfetchbug/main.prg';
// The folder of the programs whose references ADR-1038 corrects (docs/references/vice-vicii-captures.md).
const VIDEOMODE = 'VICII/videomode/';
// The line whose reference shows the first bit alone of sprite 0's last pair where the 6569 shows both, which ADR-1039
// corrects (docs/references/vice-testprogs.md, "VICII/spritefetchbug"; docs/designs/vic-ii.md, Q20).
const SPRITE_FETCH_REFERENCE = 'VICII/spritefetchbug/test-136-2a.prg';
// The folder of the three programs whose references ADR-1040 corrects.
const TIMING = 'VICII/vicii_timing/';
// The runs that those three corrections share, as `row column pixels`, after the seven rows of column 109.
const TIMING_SHARED_RUNS = [
  '180 121 0',
  '180 125 0',
  '181 121 f00',
  '181 125 f00',
  '182 121 f00',
  '182 125 f00',
  '183 120 00f',
  '183 124 00f',
  '184 120 00f',
  '184 124 00f',
  '185 120 ff',
  '185 124 ff',
  '186 122 0',
  '186 126 0',
  '197 353 0',
  '201 355 0',
  '202 355 0',
  '205 353 0',
  '209 355 0',
  '210 355 0',
];

function written(p: ViciiProgram): string {
  if (p.expect === 'pass') return 'pass';
  return 'bug' in p.expect ? `bug ${p.expect.bug}` : `adr ${p.expect.adr}`;
}

function find(path: string): ViciiProgram | undefined {
  return VICII_PROGRAMS.find((p) => p.path === path);
}

/** The lines whose path starts with `folder`. */
function inFolder(folder: string): ViciiProgram[] {
  return VICII_PROGRAMS.filter((p) => p.path.startsWith(folder));
}

describe("the list of VICE's VIC-II programs", () => {
  it("holds the 168 lines of VICE's list in VICII/ of type exitcode or screenshot that name no NTSC standard", () => {
    expect(VICII_PROGRAMS.length).toBe(168);
  });

  it('lists each program once', () => {
    expect(new Set(VICII_PROGRAMS.map((p) => p.path)).size).toBe(168);
  });

  it('expects a pass from 158 lines and a corrected reference from ten', () => {
    const counts: Record<string, number> = {};
    for (const p of VICII_PROGRAMS) counts[written(p)] = (counts[written(p)] ?? 0) + 1;
    expect(counts).toEqual({ pass: 158, 'adr 1037': 1, 'adr 1038': 5, 'adr 1039': 1, 'adr 1040': 3 });
  });

  it('expects the three screenshots of VICII/vicii_timing to show their references as ADR-1040 corrects them', () => {
    expect(inFolder(TIMING).map(written)).toEqual(['adr 1040', 'adr 1040', 'adr 1040']);
  });

  it("expects VICE's reference from two videomode programs and the one ADR-1038 corrects from five", () => {
    const lines = inFolder('VICII/videomode/videomode');
    expect(lines.map((p) => `${p.path.slice(VIDEOMODE.length)} ${written(p)}`)).toEqual([
      'videomode1.prg pass',
      'videomode2.prg adr 1038',
      'videomode-v.prg adr 1038',
      'videomode-w.prg adr 1038',
      'videomode-x.prg adr 1038',
      'videomode-y.prg pass',
      'videomode-z.prg adr 1038',
    ]);
  });

  it('checks 139 lines by screenshot and 29 by exit code', () => {
    expect(VICII_PROGRAMS.filter((p) => p.check === 'screenshot').length).toBe(139);
    expect(VICII_PROGRAMS.filter((p) => p.check === 'exitcode').length).toBe(29);
  });

  it("gives each line the cycle limit of its program in VICE's list", () => {
    expect(find('VICII/spritegap/spritegap2.prg')?.limit).toBe(1_000_000_000);
  });

  it("expects VICE's references from the programs of the VIC-II design's Q2, Q6, Q7 and Q12 but the one of Q17", () => {
    const folders: [string, number][] = [
      ['VICII/dentest/', 21],
      ['VICII/spritedma/', 2],
      ['VICII/colorfetchbug/', 4],
      ['VICII/border/', 19],
    ];
    for (const [folder, count] of folders) {
      const lines = inFolder(folder).filter((p) => p.path !== DMA_DELAY_REFERENCE);
      expect(lines.length, folder).toBe(count);
      for (const p of lines) expect([p.check, p.expect], p.path).toEqual(['screenshot', 'pass']);
    }
  });

  it('corrects the reference of the line that shows the byte at $3FFF where the 6569 reads $38FF (ADR-1037)', () => {
    const line = find(DMA_DELAY_REFERENCE);
    expect([line?.check, line?.expect]).toEqual(['screenshot', { adr: 1037 }]);
  });

  it("corrects the reference of the line that shows the first bit alone of a frozen sprite's pair (ADR-1039)", () => {
    const line = find(SPRITE_FETCH_REFERENCE);
    expect([line?.check, line?.expect]).toEqual(['screenshot', { adr: 1039 }]);
  });

  it('expects a pass from VICII/vsp-tester/vsp-tester.prg, which reads the address of that byte', () => {
    const line = find('VICII/vsp-tester/vsp-tester.prg');
    expect([line?.check, line?.expect]).toEqual(['exitcode', 'pass']);
  });

  it("expects a pass from the light pen's programs of the VIC-II design's Q8", () => {
    const lines: [string, string][] = [
      ['VICII/lp-trigger/test1.prg', 'screenshot'],
      ['VICII/lp-trigger/test2.prg', 'exitcode'],
      ['VICII/lplatency/lplatency.prg', 'exitcode'],
      ['VICII/split-tests/lightpen/lightpen.prg', 'exitcode'],
    ];
    for (const [path, check] of lines) expect([find(path)?.check, find(path)?.expect], path).toEqual([check, 'pass']);
  });

  it('runs VICII/rasterirq/rasterirq_hold.prg and VICII/split-tests/modesplit/modesplit.prg by screenshot', () => {
    for (const path of ['VICII/rasterirq/rasterirq_hold.prg', 'VICII/split-tests/modesplit/modesplit.prg']) {
      expect([find(path)?.check, find(path)?.expect], path).toEqual(['screenshot', 'pass']);
    }
  });
});

/** The set vice-testprogs of test/data.lock.json. */
function lockedSet(): { repository: string; commit: string; path: string; files: Record<string, string> } {
  const lock = JSON.parse(readFileSync(new URL('../data.lock.json', import.meta.url), 'utf8'));
  return lock.sets['vice-testprogs'];
}

/** The files the list runs: each program, and the reference of each screenshot line. */
function runFiles(): string[] {
  return VICII_PROGRAMS.flatMap((p) => (p.check === 'screenshot' ? [p.path, viciiReference(p.path)] : [p.path]));
}

describe('the VIC-II programs in the set vice-testprogs of the lock', () => {
  it('pins the set at the commit of libsidplayfp/VICE-testprogs that vice-testprogs.md names', () => {
    const set = lockedSet();
    expect([set.repository, set.commit, set.path]).toEqual([
      'libsidplayfp/VICE-testprogs',
      'e7aa2aab2e5ac4208fcd53acd4bb237902149e4f',
      '',
    ]);
  });

  it('runs 307 files: each program, and the reference of each screenshot line', () => {
    expect(runFiles().length).toBe(307);
  });

  it('holds each file the list runs, and no other file of VICII/', () => {
    const files = Object.keys(lockedSet().files).filter((f) => f.startsWith('VICII/'));
    expect(files.toSorted()).toEqual(runFiles().toSorted());
  });
});

describe("the parser of the list of VICE's VIC-II programs", () => {
  it('skips comments and blank lines', () => {
    expect(parseViciiPrograms('# a comment\n\nVICII/a.prg,exitcode,5,pass\n')).toEqual([
      { path: 'VICII/a.prg', check: 'exitcode', limit: 5, expect: 'pass' },
    ]);
  });

  it('reads the number of a Bug', () => {
    expect(parseViciiPrograms('VICII/a.prg,exitcode,5,bug 7\n')).toEqual([
      { path: 'VICII/a.prg', check: 'exitcode', limit: 5, expect: { bug: 7 } },
    ]);
  });

  it('reads the number of a decision record that corrects the reference of a screenshot line', () => {
    expect(parseViciiPrograms('VICII/colorfetchbug/main.prg,screenshot,5,adr 1037\n')).toEqual([
      { path: 'VICII/colorfetchbug/main.prg', check: 'screenshot', limit: 5, expect: { adr: 1037 } },
    ]);
  });

  it('reads a screenshot line that ends in a carriage return', () => {
    expect(parseViciiPrograms('VICII/b/c.prg,screenshot,6,pass\r\n')).toEqual([
      { path: 'VICII/b/c.prg', check: 'screenshot', limit: 6, expect: 'pass' },
    ]);
  });

  it('reads the largest safe integer as a cycle limit', () => {
    expect(parseViciiPrograms(`VICII/a.prg,exitcode,${Number.MAX_SAFE_INTEGER},pass\n`)).toEqual([
      { path: 'VICII/a.prg', check: 'exitcode', limit: Number.MAX_SAFE_INTEGER, expect: 'pass' },
    ]);
  });

  it.each([
    ['VICII/a.prg,exitcode,1', /line 1: 3 fields, not 4/],
    ['CPU/a.prg,exitcode,1,pass', /CPU\/a\.prg is not a program of VICII\//],
    ['VICII/../a.prg,exitcode,1,pass', /VICII\/\.\.\/a\.prg is not a program of VICII\//],
    ['VICII/a.prg,analyzer,1,pass', /the check analyzer is not exitcode or screenshot/],
    ['VICII/a.prg,exitcode,0,pass', /the limit 0 is not a cycle count/],
    ['VICII/a.prg,exitcode,9007199254740993,pass', /the limit 9007199254740993 is not a cycle count/],
    ['VICII/a.prg,exitcode,1,fail', /fail is not pass, bug <n> or adr <n>/],
    ['VICII/colorfetchbug/main.prg,exitcode,1,adr 1037', /an exitcode line has no reference for ADR-1037 to correct/],
    ['VICII/a.prg,screenshot,1,adr 1037', /ADR-1037 corrects no reference of VICII\/a\.prg/],
    [
      'VICII/colorfetchbug/main.prg,screenshot,1,adr 1036',
      /ADR-1036 corrects no reference of VICII\/colorfetchbug\/main\.prg/,
    ],
    ['VICII/a.prg,exitcode,1,pass\nVICII/a.prg,screenshot,2,pass', /line 2: VICII\/a\.prg is listed twice/],
  ])('refuses %j', (text, message) => {
    expect(() => parseViciiPrograms(text)).toThrow(message);
  });
});

describe("the corrections of VICE's references", () => {
  it("draw the byte at $38FF, $8A, in black over blue in row 32 of colorfetchbug's main.prg from column 40", () => {
    expect(VICII_CORRECTIONS.get(DMA_DELAY_REFERENCE)).toEqual({
      adr: 1037,
      drawn: [{ row: 32, column: 40, byte: 0x8a, foreground: 0, background: 6 }],
    });
  });

  it("correct the references of colorfetchbug's main.prg, five videomode programs, test-136-2a.prg and the three of VICII/vicii_timing, and no other", () => {
    expect([...VICII_CORRECTIONS.keys()]).toEqual([
      DMA_DELAY_REFERENCE,
      ...['videomode2.prg', 'videomode-v.prg', 'videomode-w.prg', 'videomode-x.prg', 'videomode-z.prg'].map(
        (name) => VIDEOMODE + name,
      ),
      SPRITE_FETCH_REFERENCE,
      ...['vicii_reg_timing.prg', 'vicii_reg_timing-a5.prg', 'vicii_reg_timing-ff.prg'].map((name) => TIMING + name),
    ]);
  });

  it.each([
    ['videomode2.prg', ['110 149 6']],
    ['videomode-v.prg', ['100 232 ee22', '100 239 6', '105 189 7']],
    [
      'videomode-w.prg',
      ['100 237 6', '105 205 5557755775577557755775577557755775577557755775577557755775577557755775577557755'],
    ],
    ['videomode-x.prg', ['105 134 22', '105 285 e']],
    ['videomode-z.prg', ['105 216 2', '105 221 3', '105 223 3']],
  ])('draw the runs of pixels that ADR-1038 gives over the reference of %s', (name, runs) => {
    const correction = VICII_CORRECTIONS.get(VIDEOMODE + name);
    const drawn = correction?.drawn.map((p) => ('pixels' in p ? `${p.row} ${p.column} ${p.pixels}` : 'a byte'));
    expect([correction?.adr, drawn]).toEqual([1038, runs]);
  });

  it("draw both bits of sprite 0's last pair over the reference of test-136-2a.prg, as ADR-1039 gives them", () => {
    const correction = VICII_CORRECTIONS.get(SPRITE_FETCH_REFERENCE);
    const drawn = correction?.drawn.map((p) => ('pixels' in p ? `${p.row} ${p.column} ${p.pixels}` : 'a byte'));
    const black = [43, 44, 51, 52, 59, 60, 67, 68, 75, 76].map((row) => `${row} 362 00000000`);
    const white = [47, 48, 55, 56, 63, 64, 71, 72, 79, 80].map((row) => `${row} 362 11111111`);
    expect([correction?.adr, drawn]).toEqual([1039, [...black, ...white]]);
  });

  it.each([
    ['vicii_reg_timing.prg', '0'],
    ['vicii_reg_timing-a5.prg', 'f'],
    ['vicii_reg_timing-ff.prg', 'f'],
  ])('draw the runs of pixels that ADR-1040 gives over the reference of %s', (name, bmm) => {
    const correction = VICII_CORRECTIONS.get(TIMING + name);
    const drawn = correction?.drawn.map((p) => ('pixels' in p ? `${p.row} ${p.column} ${p.pixels}` : 'a byte'));
    const column = [172, 173, 174, 175, 176, 177, 178].map((row) => `${row} 109 ${bmm}`);
    expect([correction?.adr, drawn]).toEqual([1040, [...column, ...TIMING_SHARED_RUNS]]);
  });
});

describe('viciiReference', () => {
  it("names the reference VICE's testbench compares a program's screen with", () => {
    expect(viciiReference('VICII/split-tests/modesplit/modesplit.prg')).toBe(
      'VICII/split-tests/modesplit/references/modesplit.prg.png',
    );
  });
});
