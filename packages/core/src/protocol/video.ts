// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { PIXELS_PER_CYCLE, VIC_GEOMETRY } from '../lookups/vic-cycles.ts';
import {
  MODEL_6569,
  V_MAGIC,
  V_PUBLISHED,
  V_READY,
  V_READY_DIRTY,
  V_READY_SLOT_MASK,
  V_SLOT_BYTES,
  V_TAKEN,
  V_VERSION,
  VIDEO_INITIAL_READY,
  VIDEO_LAYOUT_VERSION,
  VIDEO_MAGIC,
  VIDEO_PIXELS_OFFSET,
  VIDEO_SLOT_BYTES,
  VIDEO_SLOT_HEADER_WORDS,
  VIDEO_SLOT_HEADERS_OFFSET,
  VIDEO_SLOTS,
} from './layout.ts';

/** The index, in the `Int32` view of the video header, of a word of a slot's header. */
export function slotHeaderIndex(slot: number, word: number): number {
  if (!Number.isInteger(slot) || slot < 0 || slot >= VIDEO_SLOTS) {
    throw new RangeError(`video slot ${slot} is outside 0 to ${VIDEO_SLOTS - 1}`);
  }
  if (!Number.isInteger(word) || word < 0 || word >= VIDEO_SLOT_HEADER_WORDS) {
    throw new RangeError(`video slot header word ${word} is outside 0 to ${VIDEO_SLOT_HEADER_WORDS - 1}`);
  }
  return VIDEO_SLOT_HEADERS_OFFSET / Int32Array.BYTES_PER_ELEMENT + slot * VIDEO_SLOT_HEADER_WORDS + word;
}

/** The byte offset of a slot's pixels in the video buffer. */
export function slotPixelsOffset(slot: number): number {
  if (!Number.isInteger(slot) || slot < 0 || slot >= VIDEO_SLOTS) {
    throw new RangeError(`video slot ${slot} is outside 0 to ${VIDEO_SLOTS - 1}`);
  }
  return VIDEO_PIXELS_OFFSET + slot * VIDEO_SLOT_BYTES;
}

/** Writes the video header's magic, version, initial ready word and slot size. */
export function initVideo(header: Int32Array): void {
  Atomics.store(header, V_MAGIC, VIDEO_MAGIC);
  Atomics.store(header, V_VERSION, VIDEO_LAYOUT_VERSION);
  Atomics.store(header, V_READY, VIDEO_INITIAL_READY);
  Atomics.store(header, V_SLOT_BYTES, VIDEO_SLOT_BYTES);
}

/** Publishes the back slot as the ready one and returns the slot it replaced, the new back slot. */
export function publishSlot(header: Int32Array, back: number): number {
  const old = Atomics.exchange(header, V_READY, back | V_READY_DIRTY) & V_READY_SLOT_MASK;
  Atomics.add(header, V_PUBLISHED, 1);
  return old;
}

/** Takes the ready slot when one was published since the last take, and returns the front slot to draw. */
export function takeSlot(header: Int32Array, front: number): number {
  if ((Atomics.load(header, V_READY) & V_READY_DIRTY) === 0) {
    return front;
  }
  const ready = Atomics.exchange(header, V_READY, front) & V_READY_SLOT_MASK;
  Atomics.add(header, V_TAKEN, 1);
  return ready;
}

/** A rectangle of a frame: its first column and row, and its width and height in pixels. */
export interface FrameWindow {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The frame's column of the 6569's X coordinate 0: column `c` is X coordinate `c - 112` (docs/designs/vic-ii.md). */
export const COLUMN_OF_X0 = 112;

/**
 * The visible window of a frame (docs/designs/emulator-design.md, section 4.2): the columns of the X coordinates from
 * `firstVisibleX` to `lastVisibleX` of the cycle lookup's VIC_GEOMETRY, and the lines after `lastVblankLine` and before
 * `firstVblankLine`. The machine builds the 6569 only, so another model throws.
 */
export function visibleWindow(model: number): FrameWindow {
  if (model !== MODEL_6569) {
    throw new RangeError(`VIC-II model ${model} has no visible window: the machine builds the 6569 only`);
  }
  const g = VIC_GEOMETRY['6569'];
  const frameWidth = g.cyclesPerLine * PIXELS_PER_CYCLE;
  const left = (g.firstVisibleX + COLUMN_OF_X0) % frameWidth;
  const right = (g.lastVisibleX + COLUMN_OF_X0) % frameWidth;
  return {
    left,
    top: g.lastVblankLine + 1,
    width: right - left + 1,
    height: g.firstVblankLine - g.lastVblankLine - 1,
  };
}
