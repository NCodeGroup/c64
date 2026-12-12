// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The cycles in which the first `sync` of VICE's CIA/tod/hzsync0.prg to hzsync6.prg returns on the whole machine with
// Commodore's ROMs, each program started as `startVice` in test/vice/runner.ts starts it: the replay of
// test/cia/cia-tod-hzsync.test.ts starts from them, and test/vice/hzsync-first-sync.test.ts measures them again in CI's
// ROM tests (docs/references/vice-cia-tod.md, "The hzsync programs").

import { VIC_GEOMETRY } from '../../packages/core/src/lookups/vic-cycles.ts';

/** The PAL machine's cycles a raster line. */
export const LINE = VIC_GEOMETRY['6569'].cyclesPerLine;
/** The PAL machine's cycles a frame. */
export const FRAME = VIC_GEOMETRY['6569'].lines * LINE;
/** `sync` returns in this raster line. */
const SYNC_LINE = 0x100;
/** hzsync0, hzsync1 and hzsync6 start their first pass in this frame, counted from 0 at power-on. */
const SYNC_FRAME = 114;

/** The cycle `cycle` cycles into raster line SYNC_LINE of frame `frame`, counted from power-on. */
function inSyncLine(frame: number, cycle: number): number {
  return frame * FRAME + SYNC_LINE * LINE + cycle;
}

/** The start of raster line SYNC_LINE in frame SYNC_FRAME, from which the replay models hzsync2 to hzsync5. */
export const SYNC_BASE = inSyncLine(SYNC_FRAME, 0);

/**
 * `r` of each program's first pass, the cycle before the opcode fetch of the instruction after its first `jsr sync`,
 * by its frame and its cycle from the start of line SYNC_LINE, as the reference's table gives them. hzsync2 to hzsync5
 * wait for the first tenth before their first pass, so it comes 4 to 6 frames later.
 */
export const MEASURED_SYNC = {
  hzsync0: inSyncLine(SYNC_FRAME, 9),
  hzsync1: inSyncLine(SYNC_FRAME, 13),
  hzsync2: inSyncLine(SYNC_FRAME + 4, 14),
  hzsync3: inSyncLine(SYNC_FRAME + 5, 8),
  hzsync4: inSyncLine(SYNC_FRAME + 5, 14),
  hzsync5: inSyncLine(SYNC_FRAME + 6, 14),
  hzsync6: inSyncLine(SYNC_FRAME, 11),
} as const;
