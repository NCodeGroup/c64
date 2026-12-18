// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The SID module's range of sample rates that the core holds in packages/core/src/sid/engine.ts, against the constants
// of the module's source, packages/sid-wasm/src/sid.cpp: the tests of the module itself skip where it is not built.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SID_RATE_MAX, SID_RATE_MIN } from '../../packages/core/src/sid/engine.ts';

const SOURCE = readFileSync(new URL('../../packages/sid-wasm/src/sid.cpp', import.meta.url), 'utf8');

/** The value of the `constexpr double` named `name` in the module's source, or NaN where the source holds none. */
function sourceDouble(name: string): number {
  const match = new RegExp(`constexpr double ${name} = ([0-9.]+);`).exec(SOURCE);
  return match === null ? Number.NaN : Number(match[1]);
}

describe("the SID module's range of sample rates", () => {
  it('holds the least rate of the module as SID_RATE_MIN', () => {
    expect(SID_RATE_MIN).toBe(sourceDouble('SID_RATE_MIN'));
  });

  it('holds the greatest rate of the module as SID_RATE_MAX', () => {
    expect(SID_RATE_MAX).toBe(sourceDouble('SID_RATE_MAX'));
  });
});
