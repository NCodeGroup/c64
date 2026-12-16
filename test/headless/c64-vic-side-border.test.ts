// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseC64StartState } from '../../packages/core/src/headless/c64-start-state.ts';
import { HeadlessC64 } from '../../packages/core/src/headless/c64-headless.ts';
import { C64TraceWriter } from '../../packages/core/src/headless/c64-trace-writer.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';

const START = fileURLToPath(new URL('../trace/c64-vic-side-border.start.json', import.meta.url));
const RUN_CYCLES = 120_000; // a few hundred lines past the program's start, with the loop in step with the lines
const FRAME_WIDTH = 504;
const COLUMN_OF_X0 = 112; // the frame column of X coordinate 0
const FIRST_LINE = 51; // the first line of the 25-line window
const LAST_LINE = 250; // its last line
const RIGHT_EDGE_X = 344; // the first X the 40-column window leaves to the border
const BORDER = 0; // $D020 in the program
const BACKGROUND = 1; // $D021 in the program
/**
 * Room for the test that runs c64-vic-side-border's start state on the Open ROMs for RUN_CYCLES cycles, writing its
 * trace to a sink that drops it, while a full run loads the machine. A conservative bound, not a measurement: see the
 * test-timeout convention in AGENTS.md.
 */
const RUN_TIMEOUT = 30_000;

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)('c64-vic-side-border on the Open ROMs', () => {
  it('shows the background where the right border is open, on some lines of the window, and the border elsewhere', {
    timeout: RUN_TIMEOUT,
  }, () => {
    const bytes = readFileSync(START);
    const start = parseC64StartState(bytes.toString('utf8'), () => new Uint8Array());
    const sink = { write: (_text: string) => undefined };
    const writer = new C64TraceWriter(sink);
    writer.header(createHash('sha256').update(bytes).digest('hex'));
    const machine = new HeadlessC64(start, readOpenRoms(), writer);
    machine.runTo(RUN_CYCLES);
    const { frame } = machine.vic;
    let open = 0;
    let closed = 0;
    for (let line = FIRST_LINE; line <= LAST_LINE; line++) {
      const from = line * FRAME_WIDTH + COLUMN_OF_X0 + RIGHT_EDGE_X;
      const cells = frame.subarray(from, from + 32);
      const first = cells[0]!;
      expect(cells.every((value) => value === first)).toBe(true);
      expect([BORDER, BACKGROUND]).toContain(first);
      if (first === BACKGROUND) open++;
      else closed++;
    }
    expect(open).toBeGreaterThan(0);
    expect(closed).toBeGreaterThan(0);
  });
});
