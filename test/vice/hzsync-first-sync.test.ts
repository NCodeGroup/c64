// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs each of VICE's CIA/tod/hzsync0.prg to hzsync6.prg on Commodore's ROMs from C64_ROMS, started as `startVice`
// starts it, and checks the cycles the replay of test/cia/cia-tod-hzsync.test.ts starts from: the cycle its first
// `jsr sync` returns in against MEASURED_SYNC, the cycle of its first write of CIA 2's control register A against
// MEASURED_CRA, and the cycle of the write of the tenths that starts the clock of hzsync2 to hzsync5 against
// MEASURED_START (docs/references/vice-cia-tod.md, "The hzsync programs"). A change to the boot's length fails it where
// the replay, which needs no ROMs, would pass on stale cycles. The programs come from the set vice-testprogs of
// test/data.lock.json, which tools/fetch-test-data.mjs fetches.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import { REG_CRA, REG_TOD_TENTH } from '../../packages/core/src/cia/cia.ts';
import type { C64Machine } from '../../packages/core/src/index.ts';
import { MEASURED_CRA, MEASURED_START, MEASURED_SYNC } from '../cia/hzsync.ts';
import { REQUIRE_TEST_DATA, TEST_DATA } from '../cpu/harte-runner.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';
import { firstReturn, firstWrite, startVice } from './runner.ts';

const TIMEOUT = 60_000;
/** The programs' folder in the fetched set. */
const FOLDER = join(TEST_DATA, 'vice-testprogs', 'CIA', 'tod');
/** Where a run stops looking for the return, counted from power-on: twice the latest measured one. */
const LIMIT = 2 * Math.max(...Object.values(MEASURED_SYNC));
const FETCH = 'run node tools/fetch-test-data.mjs vice-testprogs';

/** The first of CIA 2's registers (docs/references/c64-memory-map.md). */
const CIA2 = 0xdd00;

/** `program` on Commodore's ROMs as `startVice` starts it; skips or fails `context` without the ROMs or its file. */
function start(context: TestContext, program: string): C64Machine {
  const set = requireRoms(context);
  const file = join(FOLDER, `${program}.prg`);
  if (!existsSync(file)) {
    if (REQUIRE_TEST_DATA) throw new Error(`${file} is missing: ${FETCH}`);
    context.skip(`${file} is missing: ${FETCH}`);
  }
  const roms = { basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes };
  // test/vice/programs.txt runs each of them on the old CIA.
  return startVice(roms, new Uint8Array(readFileSync(file)), 'old');
}

describe("VICE's hzsync programs on Commodore's ROMs", () => {
  for (const [program, measured] of Object.entries(MEASURED_SYNC)) {
    it(`${program} returns from its first sync in cycle ${measured} ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
      expect(firstReturn(start(context, program), LIMIT)).toBe(measured);
    });
  }

  for (const [program, measured] of Object.entries(MEASURED_CRA)) {
    it(`${program} first writes $DD0E in cycle ${measured} ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
      expect(firstWrite(start(context, program), CIA2 + REG_CRA, LIMIT)).toBe(measured);
    });
  }

  for (const [program, measured] of Object.entries(MEASURED_START)) {
    it(`${program} starts the clock in cycle ${measured} ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
      expect(firstWrite(start(context, program), CIA2 + REG_TOD_TENTH, LIMIT)).toBe(measured);
    });
  }
});
