// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The newest frame from either path of the Worker's output: the shared video buffer or the transferred buffers
// (docs/designs/emulator-design.md, section 8).

import {
  type FrameMessage,
  SH_FRAME,
  SH_HEIGHT,
  SH_MODEL,
  SH_WIDTH,
  slotHeaderIndex,
  slotPixelsOffset,
  takeSlot,
  VIDEO_INITIAL_FRONT,
  VIDEO_PIXELS_OFFSET,
  VIDEO_SLOT_BYTES,
  visibleWindow,
} from '@ncode-c64/core/protocol';

/** A frame of colour indices, one byte a pixel, row by row. */
export interface IndexFrame {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly model: number;
  readonly frameNumber: number;
}

/**
 * Where the presenter gets frames. The next `take` may overwrite the pixels of the frame it returned earlier, unless it
 * throws: a frame of a model without a visible window, or of a size no slot holds, is refused before any copy.
 */
export interface FrameSource {
  take(): IndexFrame | null;
}

/** The bytes of a frame of `width` by `height` pixels; throws for sizes not whole and positive, or past a slot. */
function frameBytes(width: number, height: number): number {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError(`a frame of ${width} by ${height} pixels has no whole, positive size`);
  }
  const size = width * height;
  if (size > VIDEO_SLOT_BYTES) {
    throw new RangeError(`a frame of ${size} bytes does not fit a video slot of ${VIDEO_SLOT_BYTES}`);
  }
  return size;
}

/** The shared path: it takes the newest published slot and copies its pixels, so the Worker can reuse the slot. */
export class SharedFrames implements FrameSource {
  private readonly video: SharedArrayBuffer;
  private readonly header: Int32Array;
  private readonly pixels = new Uint8Array(VIDEO_SLOT_BYTES);
  private front = VIDEO_INITIAL_FRONT;

  constructor(video: SharedArrayBuffer) {
    this.video = video;
    this.header = new Int32Array(video, 0, VIDEO_PIXELS_OFFSET / Int32Array.BYTES_PER_ELEMENT);
  }

  take(): IndexFrame | null {
    const taken = takeSlot(this.header, this.front);
    if (taken === this.front) {
      return null;
    }
    this.front = taken;
    const word = (index: number): number => this.header[slotHeaderIndex(taken, index)] as number;
    const width = word(SH_WIDTH);
    const height = word(SH_HEIGHT);
    const model = word(SH_MODEL);
    const frameNumber = word(SH_FRAME);
    visibleWindow(model);
    const size = frameBytes(width, height);
    this.pixels.set(new Uint8Array(this.video, slotPixelsOffset(taken), size));
    return { pixels: this.pixels.subarray(0, size), width, height, model, frameNumber };
  }
}

/** The transfer path: it keeps the newest message and gives each buffer back once its pixels are copied or replaced. */
export class TransferFrames implements FrameSource {
  private readonly giveBack: (buffer: ArrayBuffer) => void;
  private readonly pixels = new Uint8Array(VIDEO_SLOT_BYTES);
  private newest: FrameMessage | null = null;

  constructor(giveBack: (buffer: ArrayBuffer) => void) {
    this.giveBack = giveBack;
  }

  receive(message: FrameMessage): void {
    try {
      visibleWindow(message.model);
      if (frameBytes(message.width, message.height) > message.buffer.byteLength) {
        throw new RangeError(`a buffer of ${message.buffer.byteLength} bytes is too small for its frame`);
      }
    } catch (error) {
      this.giveBack(message.buffer);
      throw error;
    }
    if (this.newest !== null) {
      this.giveBack(this.newest.buffer);
    }
    this.newest = message;
  }

  take(): IndexFrame | null {
    const message = this.newest;
    if (message === null) {
      return null;
    }
    this.newest = null;
    const size = frameBytes(message.width, message.height);
    this.pixels.set(new Uint8Array(message.buffer, 0, size));
    this.giveBack(message.buffer);
    return {
      pixels: this.pixels.subarray(0, size),
      width: message.width,
      height: message.height,
      model: message.model,
      frameNumber: message.frameNumber,
    };
  }
}
