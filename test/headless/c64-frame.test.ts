// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The frame file of scope `c64`: the window of the frame the oracle draws, as rows of runs (docs/designs/
// emulator-design.md, section 11.5).

import { describe, expect, it } from 'vitest';
import { FRAME_MAGIC, FRAME_WINDOW, frameText } from '../../packages/core/src/headless/c64-frame.ts';
import { createVic } from '../vic/helpers.ts';

const WIDTH = 504; // 63 cycles of 8 pixels
const BLUE = 6;
const WHITE = 1;

// A VIC-II whose frame is all BLUE, except WHITE at each [line, column].
function filled(pixels: [number, number][] = []) {
  const { vic } = createVic();
  vic.frame.fill(BLUE);
  for (const [line, column] of pixels) vic.frame[line * WIDTH + column] = WHITE;
  return vic;
}

function row(text: string, n: number): string | undefined {
  return text.split('\n')[n];
}

describe('frameText', () => {
  it('has the window the oracle draws', () => {
    expect(FRAME_WINDOW).toEqual({ top: 16, left: 104, width: 384, height: 284 });
  });

  it("writes the header line with the window's size and origin", () => {
    expect(FRAME_MAGIC).toBe('#ncode-c64-frame');
    expect(row(frameText(filled()), 0)).toBe('#ncode-c64-frame 384 284 16 104');
  });

  it('writes one row for each line of the window and ends with a line break', () => {
    const pieces = frameText(filled()).split('\n');
    expect(pieces).toHaveLength(286);
    expect(pieces[285]).toBe('');
  });

  it('writes a row of one colour as one run', () => {
    expect(row(frameText(filled()), 1)).toBe('6*384');
  });

  it('writes the runs of a row from its first column to its last', () => {
    const text = frameText(
      filled([
        [16, 104],
        [16, 105],
        [16, 487],
      ]),
    );
    expect(row(text, 1)).toBe('1*2 6*381 1*1');
  });

  it('writes the last line of the window as the last row', () => {
    expect(row(frameText(filled([[299, 104]])), 284)).toBe('1*1 6*383');
  });

  it('leaves out the pixels outside the window', () => {
    const outside = filled([
      [15, 104],
      [300, 104],
      [16, 103],
      [16, 488],
    ]);
    expect(frameText(outside)).toBe(frameText(filled()));
  });
});
