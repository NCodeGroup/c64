// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { PIXELS_PER_CYCLE, VIC_GEOMETRY } from '../../packages/core/src/lookups/vic-cycles.ts';
import {
  MODEL_6567R8,
  MODEL_6569,
  V_MAGIC,
  V_PUBLISHED,
  V_READY,
  V_SLOT_BYTES,
  V_TAKEN,
  V_VERSION,
  VIDEO_BYTES,
  VIDEO_INITIAL_BACK,
  VIDEO_INITIAL_FRONT,
  VIDEO_LAYOUT_VERSION,
  VIDEO_MAGIC,
  VIDEO_PIXELS_OFFSET,
  VIDEO_SLOT_BYTES,
} from '../../packages/core/src/protocol/layout.ts';
import {
  COLUMN_OF_X0,
  initVideo,
  publishSlot,
  slotHeaderIndex,
  slotPixelsOffset,
  takeSlot,
  visibleWindow,
} from '../../packages/core/src/protocol/video.ts';

function makeHeader(): Int32Array {
  const header = new Int32Array(new SharedArrayBuffer(VIDEO_BYTES), 0, VIDEO_PIXELS_OFFSET / 4);
  initVideo(header);
  return header;
}

function isPermutation(a: number, b: number, c: number): boolean {
  return [a, b, c].sort().join() === '0,1,2';
}

describe('video triple buffer', () => {
  it('indexes a slot header word', () => {
    expect(slotHeaderIndex(2, 3)).toBe(16 + 16 + 3);
  });

  it('rejects a slot header index outside the slots', () => {
    expect(() => slotHeaderIndex(3, 0)).toThrow(RangeError);
  });

  it('rejects a slot header word outside the header', () => {
    expect(() => slotHeaderIndex(0, 8)).toThrow(RangeError);
  });

  it('gives the byte offset of a slot', () => {
    expect(slotPixelsOffset(2)).toBe(VIDEO_PIXELS_OFFSET + 2 * VIDEO_SLOT_BYTES);
  });

  it('rejects a pixel offset outside the slots', () => {
    expect(() => slotPixelsOffset(3)).toThrow(RangeError);
  });

  it('initializes the header', () => {
    const header = makeHeader();
    expect([header[V_MAGIC], header[V_VERSION], header[V_READY], header[V_SLOT_BYTES]]).toEqual([
      VIDEO_MAGIC,
      VIDEO_LAYOUT_VERSION,
      2,
      VIDEO_SLOT_BYTES,
    ]);
  });

  it('keeps the front slot when nothing was published', () => {
    const header = makeHeader();
    expect(takeSlot(header, 1)).toBe(1);
    expect(header[V_TAKEN]).toBe(0);
  });

  it('returns the replaced ready slot as the new back slot', () => {
    const header = makeHeader();
    expect(publishSlot(header, 0)).toBe(2);
  });

  it('takes the published slot and counts the publish and the take', () => {
    const header = makeHeader();
    publishSlot(header, 0);
    expect(takeSlot(header, 1)).toBe(0);
    expect([header[V_PUBLISHED], header[V_TAKEN]]).toEqual([1, 1]);
  });

  it('takes the newest of two publishes', () => {
    const header = makeHeader();
    const second = publishSlot(header, VIDEO_INITIAL_BACK);
    publishSlot(header, second);
    expect(takeSlot(header, VIDEO_INITIAL_FRONT)).toBe(second);
  });

  it('makes the older of two publishes the next back slot', () => {
    const header = makeHeader();
    const second = publishSlot(header, VIDEO_INITIAL_BACK);
    expect(publishSlot(header, second)).toBe(VIDEO_INITIAL_BACK);
  });

  it('keeps back, front and ready a permutation of the three slots', () => {
    const header = makeHeader();
    let back = VIDEO_INITIAL_BACK;
    let front = VIDEO_INITIAL_FRONT;
    const steps: boolean[] = [];
    for (const take of [false, true, false, false, true]) {
      back = publishSlot(header, back);
      if (take) {
        front = takeSlot(header, front);
      }
      steps.push(isPermutation(back, front, (header[V_READY] ?? 0) & 3));
    }
    expect(steps).toEqual([true, true, true, true, true]);
  });
});

describe('visibleWindow', () => {
  const g = VIC_GEOMETRY['6569'];

  it('is the 6569 window of columns 88 to 492 and rows 16 to 299', () => {
    expect(visibleWindow(MODEL_6569)).toEqual({ left: 88, top: 16, width: 405, height: 284 });
  });

  it('starts at the column of the first visible X coordinate', () => {
    expect(visibleWindow(MODEL_6569).left).toBe(g.firstVisibleX + COLUMN_OF_X0 - g.cyclesPerLine * PIXELS_PER_CYCLE);
  });

  it('is as high as the visible lines of the lookup', () => {
    expect(visibleWindow(MODEL_6569).height).toBe(g.visibleLines);
  });

  it('rejects a model other than the 6569', () => {
    expect(() => visibleWindow(MODEL_6567R8)).toThrow(RangeError);
  });
});
