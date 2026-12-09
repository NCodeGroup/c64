// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Node.js loads each module itself, with its types stripped: Vite's module runner reads each imported binding
    // through a getter, which slows the core in every whole-machine test (#73, test/core/module-loading.test.ts).
    experimental: { viteModuleRunner: false },
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'docs/lookups/**/*.ts'],
      reporter: ['text-summary', 'lcov'],
      reportsDirectory: 'coverage',
    },
  },
});
