// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The tests run the core as Node.js loads it, with its types stripped, not as Vite's module runner rewrites it. The
// runner turns each imported binding into a read through a getter of the imported module's object, such as
// `__vite_ssr_import_2__.FETCH`, which slows the core in every whole-machine test (#73). A class's source text, which
// `toString()` gives, shows which of the two loaded it.

import { describe, expect, it } from 'vitest';
import { C64Bus, C64Machine, Cia1, Cia2, Clock, Cpu6510, Vic } from '../../packages/core/src/index.ts';

/** The prefix of each name Vite's module runner gives an import or an export in the code it rewrites. */
const RUNNER_PREFIX = '__vite_ssr_';

/** The core's classes that the whole machine steps in every cycle. */
const CLASSES = [C64Machine, Cpu6510, Vic, Cia1, Cia2, C64Bus, Clock];

describe("the core's modules", () => {
  it.each(CLASSES.map((type) => [type.name, type] as const))('%s loads as Node.js loads it', (_name, type) => {
    expect(type.toString()).not.toContain(RUNNER_PREFIX);
  });
});
