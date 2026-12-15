// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The list of VICE's programs against VICE's own list (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt
// programs"), and the refusals of its parser.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseVicePrograms, VICE_PROGRAMS, type ViceProgram, viceNeeds } from './programs.ts';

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
      pass: 295,
      fail: 24,
      timeout: 17,
      'needs ntsc': 5,
      'needs drive': 1,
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

  it('expects a pass from the six programs of the magic constants of ANE and LXA', () => {
    for (const name of ['ane/ane', 'ane/ane-none', 'ane/ane-border', 'lax/lax', 'lax/lax-none', 'lax/lax-border']) {
      expect(find(`CPU/${name}.prg`, 'old')?.expect, name).toBe('pass');
    }
  });

  it('expects a pass from the 19 lines of interrupts/irqdma, which time interrupts under sprite DMA', () => {
    const lines = VICE_PROGRAMS.filter((p) => p.path.startsWith('interrupts/irqdma/'));
    expect(lines.length).toBe(19);
    expect(lines.filter((p) => p.expect !== 'pass').map((p) => p.path)).toEqual([]);
  });

  it('expects a pass from interrupts/irq-ackn-bug/irq-ack-vicii.prg, which reads sprite collisions', () => {
    expect(find('interrupts/irq-ackn-bug/irq-ack-vicii.prg', 'old')?.expect).toBe('pass');
  });

  it('expects a pass on the old CIA from the 20 lines of variants 2 to 5 of CPU/sha, CPU/shs and CPU/shxy', () => {
    const variants = /^CPU\/(sha\/sha(abs|zp)y|shs\/shsabsy|shxy\/sh(xy|yx))[2-5]\.prg$/;
    const lines = VICE_PROGRAMS.filter((p) => variants.test(p.path));
    expect(lines.length).toBe(20);
    expect(lines.filter((p) => p.expect !== 'pass' || p.cia !== 'old').map((p) => p.path)).toEqual([]);
  });

  it('has each program it runs in the set vice-testprogs of the lock, at the pin', () => {
    const lock = JSON.parse(readFileSync(new URL('../data.lock.json', import.meta.url), 'utf8'));
    const set = lock.sets['vice-testprogs'];
    expect([set.repository, set.commit, set.path]).toEqual([
      'libsidplayfp/VICE-testprogs',
      'e7aa2aab2e5ac4208fcd53acd4bb237902149e4f',
      '',
    ]);
    const runs = new Set(VICE_PROGRAMS.filter((p) => !written(p).startsWith('needs ')).map((p) => p.path));
    const files = Object.keys(set.files);
    expect(runs.size).toBe(288);
    expect(files.filter((f) => runs.has(f)).length).toBe(288);
    const others = files.filter((f) => !runs.has(f));
    // test/vice/vicii-programs.test.ts checks the files of VICII/, which test/vice/vicii.txt lists.
    expect(others.filter((f) => !f.startsWith('VICII/'))).toEqual([]);
  });

  it('runs no program of VICII/, which test/vice/vicii.txt lists, and none of interrupts/nmitest', () => {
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
    ['CPU/a.prg,old,1,needs sprites', /needs sprites is not pass, fail, timeout, bug <n> or needs <ntsc\|drive>$/],
    ['CPU/a.prg,old,1,pass\nCPU/a.prg,old,2,pass', /line 2: CPU\/a\.prg on the old CIA is listed twice/],
  ])('refuses %j', (text, message) => {
    expect(() => parseVicePrograms(text)).toThrow(message);
  });
});

describe('viceNeeds', () => {
  it('tells a program that needs what the machine lacks from one that runs', () => {
    expect(viceNeeds({ needs: 'drive' })).toBe(true);
    expect(viceNeeds({ bug: 7 })).toBe(false);
    expect(viceNeeds('pass')).toBe(false);
    expect(viceNeeds('timeout')).toBe(false);
  });
});
