// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The order test/rom-sequencer.ts gives the test files: the files of Lorenz's suite and VICE's first, longest first.

import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { TestSpecification, Vitest } from 'vitest/node';
import config from '../vitest.config.ts';
import { ROM_FILE_SECONDS, RomFilesFirst, romFilesFirst } from './rom-sequencer.ts';

const LONGEST_FIRST = [
  'test/vice/vice-interrupts.test.ts',
  'test/vice/vice-cia.test.ts',
  'test/lorenz/lorenz-1.test.ts',
  'test/vice/vice-vicii.test.ts',
  'test/lorenz/lorenz-2.test.ts',
  'test/vice/vice-cpu.test.ts',
  'test/lorenz/lorenz-3.test.ts',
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

  it("puts the suites' files longest first, VICE's interrupt programs first of all", () => {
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

describe('RomFilesFirst', () => {
  it("moves the suites' files ahead of vitest's own order, which starts the longest cached file first", async () => {
    const durations: Record<string, number> = {
      '/repo/test/cpu/harte.test.ts': 9_000,
      '/repo/test/vice/vice-cpu.test.ts': 40,
      '/repo/test/core/boot.test.ts': 3_000,
      '/repo/test/vice/vice-cia.test.ts': 20,
    };
    const project = { name: '', config: { sequence: { groupOrder: 0 }, isolate: true } };
    const files = Object.keys(durations).map((moduleId) => ({ moduleId, project }) as unknown as TestSpecification);
    const cache = {
      getTestSpecificationResult: (file: TestSpecification) => ({ failed: false, duration: durations[file.moduleId] }),
    };
    const sorted = await new RomFilesFirst({ cache } as unknown as Vitest).sort(files);
    expect(sorted.map((file) => file.moduleId)).toEqual([
      '/repo/test/vice/vice-cia.test.ts',
      '/repo/test/vice/vice-cpu.test.ts',
      '/repo/test/cpu/harte.test.ts',
      '/repo/test/core/boot.test.ts',
    ]);
  });
});

describe('vitest.config.ts', () => {
  it('sorts the test files with RomFilesFirst', () => {
    expect(config.test?.sequence?.sequencer).toBe(RomFilesFirst);
  });
});
