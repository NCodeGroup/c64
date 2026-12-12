// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs each of VICE's CIA/tod/hzsync0.prg to hzsync6.prg on Commodore's ROMs from C64_ROMS, started as `startVice`
// starts it, until its first `jsr sync` returns, and checks that cycle against MEASURED_SYNC, the cycles the replay of
// test/cia/cia-tod-hzsync.test.ts starts from (docs/references/vice-cia-tod.md, "The hzsync programs"). A change to the
// boot's length fails it where the replay, which needs no ROMs, would pass on stale cycles. The programs come from the
// set vice-testprogs of test/data.lock.json, which tools/fetch-test-data.mjs fetches.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MEASURED_SYNC } from '../cia/hzsync.ts';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';
import { firstReturn, startVice } from './runner.ts';

const TIMEOUT = 60_000;
/** The programs' folder in the fetched set. */
const FOLDER = join(TEST_DATA, 'vice-testprogs', 'CIA', 'tod');
/** Where a run stops looking for the return, counted from power-on: twice the latest measured one. */
const LIMIT = 2 * Math.max(...Object.values(MEASURED_SYNC));
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';

describe("VICE's hzsync programs on Commodore's ROMs", () => {
  for (const [program, measured] of Object.entries(MEASURED_SYNC)) {
    it(`${program} returns from its first sync in cycle ${measured} ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
      const set = requireRoms(context);
      const file = join(FOLDER, `${program}.prg`);
      if (!existsSync(file)) {
        if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: ${FETCH}`);
        context.skip(`${file} is missing: ${FETCH}`);
      }
      const roms = { basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes };
      // test/vice/programs.txt runs each of them on the old CIA.
      const m = startVice(roms, new Uint8Array(readFileSync(file)), 'old');
      expect(firstReturn(m, LIMIT)).toBe(measured);
    });
  }
});
