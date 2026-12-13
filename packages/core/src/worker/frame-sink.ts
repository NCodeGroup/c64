// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import {
  SH_CYCLE_HI,
  SH_CYCLE_LO,
  SH_FLAGS,
  SH_FRAME,
  SH_HEIGHT,
  SH_MODEL,
  SH_WIDTH,
  TRANSFER_FRAME_POOL,
  VIDEO_INITIAL_BACK,
  VIDEO_PIXELS_OFFSET,
  VIDEO_SLOT_BYTES,
} from '../protocol/layout.ts';
import type { FrameMessage } from '../protocol/messages.ts';
import { initVideo, publishSlot, slotHeaderIndex, slotPixelsOffset } from '../protocol/video.ts';

/** What the Worker knows about a frame it publishes. */
export interface FrameInfo {
  frameNumber: number;
  width: number;
  height: number;
  model: number;
  cycle: number;
}

/** Where the Worker puts each finished frame. */
export interface FrameSink {
  publish(frame: Uint8Array, info: FrameInfo): void;
}

const CYCLE_HI_DIVISOR = 2 ** 32;

/** The shared path's sink: it copies into the video buffer's back slot and publishes it. */
export class SharedFrameSink implements FrameSink {
  private readonly video: SharedArrayBuffer;
  private readonly header: Int32Array;
  private back = VIDEO_INITIAL_BACK;

  constructor(video: SharedArrayBuffer) {
    this.video = video;
    this.header = new Int32Array(video, 0, VIDEO_PIXELS_OFFSET / Int32Array.BYTES_PER_ELEMENT);
    initVideo(this.header);
  }

  publish(frame: Uint8Array, info: FrameInfo): void {
    if (frame.length > VIDEO_SLOT_BYTES) {
      throw new RangeError(`a frame of ${frame.length} bytes does not fit a video slot of ${VIDEO_SLOT_BYTES}`);
    }
    new Uint8Array(this.video, slotPixelsOffset(this.back), frame.length).set(frame);
    const header = this.header;
    const slot = this.back;
    header[slotHeaderIndex(slot, SH_FRAME)] = info.frameNumber;
    header[slotHeaderIndex(slot, SH_WIDTH)] = info.width;
    header[slotHeaderIndex(slot, SH_HEIGHT)] = info.height;
    header[slotHeaderIndex(slot, SH_MODEL)] = info.model;
    header[slotHeaderIndex(slot, SH_CYCLE_LO)] = info.cycle;
    header[slotHeaderIndex(slot, SH_CYCLE_HI)] = Math.floor(info.cycle / CYCLE_HI_DIVISOR);
    header[slotHeaderIndex(slot, SH_FLAGS)] = 0;
    this.back = publishSlot(header, this.back);
  }
}

/** The transfer path's sink: it posts each frame in a buffer of a pool of three, and drops one when none is free. */
export class TransferFrameSink implements FrameSink {
  dropped = 0;
  private readonly post: (message: FrameMessage, transfer: ArrayBuffer[]) => void;
  private readonly pool: ArrayBuffer[] = [];

  constructor(post: (message: FrameMessage, transfer: ArrayBuffer[]) => void) {
    this.post = post;
    for (let i = 0; i < TRANSFER_FRAME_POOL; i++) {
      this.pool.push(new ArrayBuffer(VIDEO_SLOT_BYTES));
    }
  }

  publish(frame: Uint8Array, info: FrameInfo): void {
    if (frame.length > VIDEO_SLOT_BYTES) {
      throw new RangeError(`a frame of ${frame.length} bytes does not fit a video slot of ${VIDEO_SLOT_BYTES}`);
    }
    const buffer = this.pool.pop();
    if (buffer === undefined) {
      this.dropped++;
      return;
    }
    new Uint8Array(buffer).set(frame);
    this.post(
      {
        type: 'frame',
        buffer,
        width: info.width,
        height: info.height,
        frameNumber: info.frameNumber,
        model: info.model,
      },
      [buffer],
    );
  }

  /** Takes a buffer back from the page; false when it is not one of this pool's. */
  give(buffer: ArrayBuffer): boolean {
    if (buffer.byteLength !== VIDEO_SLOT_BYTES || this.pool.length >= TRANSFER_FRAME_POOL) {
      return false;
    }
    this.pool.push(buffer);
    return true;
  }
}
