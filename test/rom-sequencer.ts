// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Starts the test files of Lorenz's suite and VICE's first, longest first, so that test/vice/vice-interrupts.test.ts,
// the longest file of every part of CI's ROM tests (.github/workflows/roms.yml), starts as the run starts. Without a
// cache of earlier runs, as in CI, vitest starts the largest files first, and these files, about 210 bytes each, would
// otherwise start behind the others. vitest.config.ts names RomFilesFirst as its sequencer.

import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * The seconds the tests of each file of the suites took in the slowest part of CI's ROM tests on 2026-12-12, part 2/3
 * of run 48930105459 (https://github.com/NCodeGroup/c64/actions/runs/48930105459/job/150490005421): the sum of the
 * times the verbose reporter printed for the file's tests, by the file's path from the repository's root.
 * test/rom-seconds.ts holds the seconds of each program, which split the programs between the parts. The two tables
 * are measured apart: that one scales medians to one runner and gives a program under 2 s a default, so a file's sum
 * there differs from its seconds here. Each is refreshed from the logs of a run of the ROM tests. The entry of
 * test/vice/vice-vicii.test.ts comes from no such run: it is the planning run's, the sum of the times its programs
 * took in the part of three that took longest, measured on 2026-12-14 in a Linux container
 * (docs/references/vice-testprogs.md, "The VIC-II programs"). The entry of test/vice/vice-interrupts.test.ts is that
 * run's 5.5 s and 196 s more for the lines of interrupts/irqdma, which no run of the ROM tests has timed yet: seven of
 * the 19 lines, the most that a part of three runs, at the 28 s test/rom-seconds.ts gives each from the planning run of
 * 2026-12-14 (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs").
 */
export const ROM_FILE_SECONDS: Readonly<Record<string, number>> = {
  'test/vice/vice-interrupts.test.ts': 201.5,
  'test/vice/vice-cia.test.ts': 171,
  'test/lorenz/lorenz-1.test.ts': 115.6,
  'test/lorenz/lorenz-2.test.ts': 62.6,
  'test/vice/vice-cpu.test.ts': 47.1,
  'test/vice/vice-vicii.test.ts': 36.1,
  'test/lorenz/lorenz-3.test.ts': 21.2,
};

/** The seconds romFilesFirst gives a file that ROM_FILE_SECONDS lacks: fewer than any entry's. */
const NOT_A_ROM_FILE = -1;

/**
 * `files` in a new order: the files ROM_FILE_SECONDS names first, the one of the most seconds first, then the others in
 * the order given. `path` gives a file's path, absolute or from the repository's root, with `/` or `\` between its
 * folders: a file is an entry's when its path is the entry or ends in `/` and the entry.
 */
export function romFilesFirst<T>(files: readonly T[], path: (file: T) => string): T[] {
  const names = Object.keys(ROM_FILE_SECONDS);
  return files
    .map((file, index) => {
      const slashed = path(file).replaceAll('\\', '/');
      const name = names.find((entry) => slashed === entry || slashed.endsWith(`/${entry}`));
      return { file, index, time: name === undefined ? NOT_A_ROM_FILE : ROM_FILE_SECONDS[name]! };
    })
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map(({ file }) => file);
}

/** Vitest's own order, by its cache of earlier runs or else by size, with the suites' files moved first. */
export class RomFilesFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    return romFilesFirst(await super.sort(files), (file) => file.moduleId);
  }
}
