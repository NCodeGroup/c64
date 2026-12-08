// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs one program of Lorenz's suite on the whole machine: boots the ROMs to READY, puts the program into RAM at $0801,
// types RUN and RETURN through the keyboard matrix, and stops at the program's first write to the debug cartridge's
// register, $D7FF, which each of the mirror's programs makes before it loads the next one: $00 when it passed, $FF
// when a check failed (docs/references/lorenz-suite.md, "The programs in src/").

import { NO_DEBUG_EXIT, type RomSet, STOP_DEBUG_CART, STOP_JAM } from '../../packages/core/src/index.ts';
import { bootToReady, EARLY_STOPS, machineOn, press, screen } from '../machine-helpers.ts';

/** The address every program of the suite loads at (docs/references/lorenz-suite.md). */
export const LORENZ_LOAD_ADDRESS = 0x0801;

/**
 * The cycles a program may run after RETURN. VICE's list gives the slowest, cia1ta, 190,000,000
 * (docs/references/lorenz-suite.md).
 */
export const LORENZ_CYCLE_LIMIT = 200_000_000;

/** How a run ended: at a write to $D7FF, at the cycle limit, or at a jam of the CPU. */
export type LorenzEnd = 'exit' | 'limit' | 'jam';

/** The result of one run. */
export interface LorenzRun {
  /** The first byte written to $D7FF, or `NO_DEBUG_EXIT`. */
  readonly exit: number;
  /** How the run ended. */
  readonly ended: LorenzEnd;
  /** The cycles from the start of RETURN's press to the end of the run. */
  readonly cycles: number;
  /** Screen RAM as `screen` reads it when the run ended. */
  readonly screen: string[];
}

/** Runs `prg`, a PRG file (its load address, low byte first, then its bytes), for at most `limit` cycles. */
export function runLorenz(roms: RomSet, prg: Uint8Array, limit: number = LORENZ_CYCLE_LIMIT): LorenzRun {
  if (prg.length < 3) throw new RangeError(`a PRG of ${prg.length} bytes holds no program`);
  const load = (prg[0] ?? 0) | ((prg[1] ?? 0) << 8);
  if (load !== LORENZ_LOAD_ADDRESS)
    throw new RangeError(
      `the PRG loads at $${load.toString(16)}, not at $${LORENZ_LOAD_ADDRESS.toString(16).padStart(4, '0')}`,
    );
  const m = machineOn(roms);
  bootToReady(m);
  m.poke(load, prg.subarray(2));
  m.setDebugCartridge(true);
  press(m, 'R');
  press(m, 'U');
  press(m, 'N');
  const start = m.cycle;
  let stop = press(m, 'RETURN');
  while (stop === 0 && m.cycle - start < limit) stop = m.run(limit - (m.cycle - start)) & EARLY_STOPS;
  const ended: LorenzEnd = (stop & STOP_DEBUG_CART) !== 0 ? 'exit' : (stop & STOP_JAM) !== 0 ? 'jam' : 'limit';
  return { exit: ended === 'exit' ? m.debugExit : NO_DEBUG_EXIT, ended, cycles: m.cycle - start, screen: screen(m) };
}
