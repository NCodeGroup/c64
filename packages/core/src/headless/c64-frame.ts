// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The frame file of scope `c64` (docs/designs/emulator-design.md, section 11.5): the window of the frame that the
// oracle draws, as text. Its twin is writeC64Frame in tools/oracle/src/c64-frame.h.

import { PIXELS_PER_CYCLE, VIC_GEOMETRY } from '../lookups/vic-cycles.ts';
import { DRAW_FIRST_CYCLE, DRAW_LAST_CYCLE } from '../vic/vic.ts';
import type { Vic } from '../vic/vic.ts';

/** The first word of a frame file's header line. */
export const FRAME_MAGIC = '#ncode-c64-frame';

const GEOMETRY = VIC_GEOMETRY['6569'];

/** The window a frame file holds: the lines and the columns of the 6569's frame that the oracle draws. */
export const FRAME_WINDOW = {
  top: GEOMETRY.lastVblankLine + 1,
  left: (DRAW_FIRST_CYCLE - 1) * PIXELS_PER_CYCLE,
  width: (DRAW_LAST_CYCLE - DRAW_FIRST_CYCLE + 1) * PIXELS_PER_CYCLE,
  height: GEOMETRY.visibleLines,
} as const;

/** `vic`'s frame as a frame file: the header line, then each row of the window as runs `<index>*<count>`. */
export function frameText(vic: Vic): string {
  const { frame, frameWidth } = vic;
  const { top, left, width, height } = FRAME_WINDOW;
  const lines = [`${FRAME_MAGIC} ${width} ${height} ${top} ${left}`];
  for (let y = top; y < top + height; y++) {
    const end = y * frameWidth + left + width;
    const runs: string[] = [];
    let x = end - width;
    while (x < end) {
      const index = frame[x]!;
      let next = x + 1;
      while (next < end && frame[next] === index) next++;
      runs.push(`${index.toString(16)}*${next - x}`);
      x = next;
    }
    lines.push(runs.join(' '));
  }
  return `${lines.join('\n')}\n`;
}
