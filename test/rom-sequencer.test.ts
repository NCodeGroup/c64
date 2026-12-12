// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The order test/rom-sequencer.ts gives the test files: the files of Lorenz's suite and VICE's first, longest first.

import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROM_FILE_SECONDS, romFilesFirst } from './rom-sequencer.ts';

const LONGEST_FIRST = [
  'test/vice/vice-cia.test.ts',
  'test/lorenz/lorenz-1.test.ts',
  'test/lorenz/lorenz-2.test.ts',
  'test/vice/vice-cpu.test.ts',
  'test/lorenz/lorenz-3.test.ts',
  'test/vice/vice-interrupts.test.ts',
];

/** The files in the folder `folder` of test/ whose names start with `prefix` and end in .test.ts. */
function suiteFiles(folder: string, prefix: string): string[] {
  return readdirSync(fileURLToPath(new URL(`./${folder}/`, import.meta.url)))
    .filter((name) => name.startsWith(prefix) && name.endsWith('.test.ts'))
    .map((name) => `test/${folder}/${name}`);
}

describe('ROM_FILE_SECONDS', () => {
  it('names each file of the suites, the files that pnpm run test leaves out', () => {
    expect(Object.keys(ROM_FILE_SECONDS).toSorted()).toEqual(
      [...suiteFiles('lorenz', 'lorenz-'), ...suiteFiles('vice', 'vice-')].toSorted(),
    );
  });
});

describe('romFilesFirst', () => {
  const path = (file: string): string => file;

  it("puts the suites' files longest first, VICE's CIA programs first of all", () => {
    expect(romFilesFirst(LONGEST_FIRST.toReversed(), path)).toEqual(LONGEST_FIRST);
  });

  it("keeps the order given of the other files, after the suites' files", () => {
    const files = [
      '/repo/test/cpu/harte.test.ts',
      '/repo/test/lorenz/lorenz-3.test.ts',
      '/repo/test/core/boot.test.ts',
      '/repo/test/vice/vice-cia.test.ts',
    ];
    expect(romFilesFirst(files, path)).toEqual([
      '/repo/test/vice/vice-cia.test.ts',
      '/repo/test/lorenz/lorenz-3.test.ts',
      '/repo/test/cpu/harte.test.ts',
      '/repo/test/core/boot.test.ts',
    ]);
  });

  it("reads a Windows path, and takes no file whose name only ends in a suite file's", () => {
    const files = ['C:/repo/test/vice/old-vice-cia.test.ts', 'C:\\repo\\test\\vice\\vice-cia.test.ts'];
    expect(romFilesFirst(files, path)).toEqual([
      'C:\\repo\\test\\vice\\vice-cia.test.ts',
      'C:/repo/test/vice/old-vice-cia.test.ts',
    ]);
  });
});
