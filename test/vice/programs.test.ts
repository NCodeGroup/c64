// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The list of VICE's programs against VICE's own list (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt
// programs"), and the refusals of its parser.

import { describe, expect, it } from 'vitest';
import { parseVicePrograms, VICE_PROGRAMS, type ViceProgram } from './programs.ts';

function written(p: ViceProgram): string {
  if (typeof p.expect === 'string') return p.expect;
  return 'bug' in p.expect ? `bug ${p.expect.bug}` : `needs ${p.expect.needs}`;
}

function find(path: string, cia: 'old' | 'new'): ViceProgram | undefined {
  return VICE_PROGRAMS.find((p) => p.path === path && p.cia === cia);
}

describe("the list of VICE's programs", () => {
  it('holds the 342 lines of type exitcode with a program from CPU/, CIA/ and interrupts/', () => {
    expect(VICE_PROGRAMS.length).toBe(342);
    const counts: Record<string, number> = {};
    for (const p of VICE_PROGRAMS) counts[written(p)] = (counts[written(p)] ?? 0) + 1;
    expect(counts).toEqual({
      pass: 185,
      fail: 24,
      timeout: 17,
      'bug 91': 64,
      'bug 92': 3,
      'bug 93': 3,
      'bug 94': 1,
      'needs ntsc': 5,
      'needs drive': 1,
      'needs sprites': 39,
    });
    expect(VICE_PROGRAMS.filter((p) => p.cia === 'new').length).toBe(74);
    expect(new Set(VICE_PROGRAMS.map((p) => p.path)).size).toBe(294);
    expect(find('CPU/decimalmode/scanner.prg', 'old')?.limit).toBe(750_000_000);
  });

  it("expects a pass from the programs that settle the CPU design's interrupt questions", () => {
    const passes: [string, 'old' | 'new'][] = [
      ['interrupts/irqnmi/irqnmi-old.prg', 'old'],
      ['interrupts/irqnmi/irqnmi-new.prg', 'new'],
      ['interrupts/branchquirk/branchquirk-old.prg', 'old'],
      ['interrupts/branchquirk/branchquirk-nmiold.prg', 'old'],
      ['interrupts/branchquirk/branchquirk-new.prg', 'new'],
      ['interrupts/branchquirk/branchquirk-nminew.prg', 'new'],
      ['interrupts/cia-int/cia-int-irq.prg', 'old'],
      ['interrupts/cia-int/cia-int-nmi.prg', 'old'],
      ['interrupts/cia-int/cia-int-irq-new.prg', 'new'],
      ['interrupts/cia-int/cia-int-nmi-new.prg', 'new'],
      ['CPU/cpuport/test1.prg', 'old'],
    ];
    for (const [path, cia] of passes) expect(find(path, cia)?.expect, `${path} on ${cia}`).toBe('pass');
  });

  it('runs no program that needs a picture or a key, as VICII/rasterirq and interrupts/nmitest do', () => {
    for (const p of VICE_PROGRAMS) {
      expect(p.path.startsWith('VICII/') || p.path.startsWith('interrupts/nmitest/'), p.path).toBe(false);
    }
  });
});

describe("the parser of the list of VICE's programs", () => {
  it('skips comments and blank lines and reads bugs and needs', () => {
    expect(parseVicePrograms('# a comment\n\nCPU/a.prg,new,5,bug 7\nCIA/b.prg,old,6,needs drive\r\n')).toEqual([
      { path: 'CPU/a.prg', cia: 'new', limit: 5, expect: { bug: 7 } },
      { path: 'CIA/b.prg', cia: 'old', limit: 6, expect: { needs: 'drive' } },
    ]);
  });

  it.each([
    ['CPU/a.prg,old,1', /line 1: 3 fields, not 4/],
    ['VICII/a.prg,old,1,pass', /VICII\/a\.prg is not a program of CPU\/, CIA\/ or interrupts\//],
    ['CPU/../a.prg,old,1,pass', /CPU\/\.\.\/a\.prg is not a program/],
    ['CPU/a.prg,mid,1,pass', /the CIA mid is not old or new/],
    ['CPU/a.prg,old,0,pass', /the limit 0 is not a cycle count/],
    ['CPU/a.prg,old,1,maybe', /maybe is not pass, fail, timeout, bug <n> or needs/],
    ['CPU/a.prg,old,1,pass\nCPU/a.prg,old,2,pass', /line 2: CPU\/a\.prg on the old CIA is listed twice/],
  ])('refuses %j', (text, message) => {
    expect(() => parseVicePrograms(text)).toThrow(message);
  });
});
