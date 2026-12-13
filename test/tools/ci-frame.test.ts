// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CYCLES_PER_FRAME } from '../machine-helpers.ts';

const CI = fileURLToPath(new URL('../../.github/workflows/ci.yml', import.meta.url));
const SIDE_BORDER = fileURLToPath(new URL('../trace/c64-vic-side-border.start.json', import.meta.url));

describe("CI's Oracle jobs choose the start states that get --frame", () => {
  it("by the core's frame length", () => {
    const text = readFileSync(CI, 'utf8');
    const match = /\$frameCycles = (\d+) \* (\d+)\n/.exec(text);

    expect(match).not.toBeNull();
    expect(Number(match?.[1]) * Number(match?.[2])).toBe(CYCLES_PER_FRAME);
  });

  it('so that c64-vic-side-border, the start state the frame comparison is for, is among them', () => {
    const { stop } = JSON.parse(readFileSync(SIDE_BORDER, 'utf8'));

    expect(stop.cycles).toBeGreaterThanOrEqual(CYCLES_PER_FRAME);
  });
});
