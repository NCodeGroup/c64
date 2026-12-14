// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { defineConfig } from 'vitest/config';
import { RomFilesFirst } from './test/rom-sequencer.ts';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Node.js loads each module itself, with its types stripped: Vite's module runner reads each imported binding
    // through a getter, which slows the core in every whole-machine test (test/core/module-loading.test.ts).
    experimental: { viteModuleRunner: false },
    // Starts the test files of Lorenz's suite and VICE's first, longest first, so each part of CI's ROM tests starts
    // test/vice/vice-interrupts.test.ts, its longest file, as it starts (test/rom-sequencer.ts).
    sequence: { sequencer: RomFilesFirst },
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'docs/lookups/**/*.ts'],
      reporter: ['text-summary', 'lcov'],
      reportsDirectory: 'coverage',
    },
  },
});
