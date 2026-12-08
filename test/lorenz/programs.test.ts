// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The list of Lorenz's programs against the suite's Makefile (docs/references/lorenz-suite.md, "The programs in src/").

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LORENZ_BUGS, LORENZ_NEEDS_DRIVE, LORENZ_PROGRAMS } from './programs.ts';

function onDisk(disk: number): string[] {
  return LORENZ_PROGRAMS.filter((p) => p.disk === disk).map((p) => p.name);
}

describe("the list of Lorenz's programs", () => {
  it('holds the four disks of the old CIA, each disk but the last ending with its nextdisk program', () => {
    expect([1, 2, 3, 4].map((disk) => onDisk(disk).length)).toEqual([144, 100, 21, 38]);
    expect(LORENZ_PROGRAMS.length).toBe(303);
    expect(new Set(LORENZ_PROGRAMS.map((p) => p.name)).size).toBe(303);
    expect([1, 2, 3].map((disk) => onDisk(disk).at(-1))).toEqual(['nextdisk1', 'nextdisk2', 'nextdisk3']);
    expect(onDisk(1)[0]).toBe('start');
    expect(onDisk(2)[0]).toBe('beqr');
    expect(onDisk(3)[0]).toBe('irq');
    expect(onDisk(4).slice(0, 2)).toEqual(['aneb', 'lxab']);
    expect(onDisk(4).slice(-2)).toEqual(['finish', 'template']);
  });

  it("lists the old CIA's programs and none of the new CIA's", () => {
    const names = LORENZ_PROGRAMS.map((p) => p.name);
    for (const name of ['irq', 'nmi', 'icr01', 'imr', 'cia1ta', 'cia1tb', 'cia1tab', 'cia2ta', 'cia2tb']) {
      expect(names).toContain(name);
      expect(names).not.toContain(`${name}new`);
    }
  });

  it('marks the nextdisk programs, and only them, as needing the drive', () => {
    const drive = LORENZ_PROGRAMS.filter((p) => p.status === 'drive').map((p) => p.name);
    expect(drive).toEqual(['nextdisk1', 'nextdisk2', 'nextdisk3']);
    expect(LORENZ_NEEDS_DRIVE).toEqual(drive);
  });

  it('gives each Bug a program that runs, and that program the Bug', () => {
    for (const [name, bug] of Object.entries(LORENZ_BUGS)) {
      expect(Number.isSafeInteger(bug) && bug > 0, `${name}: #${bug}`).toBe(true);
      expect(LORENZ_PROGRAMS.find((p) => p.name === name)?.status).toEqual({ bug });
    }
    const bugs = LORENZ_PROGRAMS.filter((p) => typeof p.status === 'object').map((p) => p.name);
    expect(bugs.sort()).toEqual(Object.keys(LORENZ_BUGS).sort());
  });

  it('has each program it runs, and no other file, in the set lorenz of the lock, at the pin', () => {
    const lock = JSON.parse(readFileSync(new URL('../data.lock.json', import.meta.url), 'utf8'));
    const set = lock.sets.lorenz;
    expect(set.repository).toBe('libsidplayfp/VICE-testprogs');
    expect(set.commit).toBe('e7aa2aab2e5ac4208fcd53acd4bb237902149e4f');
    expect(set.path).toBe('general/Lorenz-2.15/src');
    const runs = LORENZ_PROGRAMS.filter((p) => p.status !== 'drive').map((p) => `${p.name}.prg`);
    expect(Object.keys(set.files).sort()).toEqual(runs.sort());
  });
});
