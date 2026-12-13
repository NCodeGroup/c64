// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  SH_CYCLE_HI,
  SH_CYCLE_LO,
  SH_FLAGS,
  SH_FRAME,
  SH_HEIGHT,
  SH_MODEL,
  SH_WIDTH,
  TRANSFER_FRAME_POOL,
  VIDEO_BYTES,
  VIDEO_PIXELS_OFFSET,
  VIDEO_SLOT_BYTES,
} from '../../packages/core/src/protocol/layout.ts';
import type { FrameMessage } from '../../packages/core/src/protocol/messages.ts';
import { slotHeaderIndex, slotPixelsOffset, takeSlot } from '../../packages/core/src/protocol/video.ts';
import { type FrameInfo, SharedFrameSink, TransferFrameSink } from '../../packages/core/src/worker/frame-sink.ts';

const WIDTH = 504;
const HEIGHT = 312;

function makeFrame(seed: number): Uint8Array {
  const frame = new Uint8Array(WIDTH * HEIGHT);
  for (let i = 0; i < frame.length; i++) {
    frame[i] = (i + seed) & 0xff;
  }
  return frame;
}

function infoOf(frameNumber: number, cycle = 100): FrameInfo {
  return { frameNumber, width: WIDTH, height: HEIGHT, model: 0, cycle };
}

describe('SharedFrameSink', () => {
  function make(): { video: SharedArrayBuffer; header: Int32Array; sink: SharedFrameSink } {
    const video = new SharedArrayBuffer(VIDEO_BYTES);
    const sink = new SharedFrameSink(video);
    return { video, header: new Int32Array(video, 0, VIDEO_PIXELS_OFFSET / 4), sink };
  }

  it('publishes pixels that the taken slot holds', () => {
    const { video, header, sink } = make();
    const frame = makeFrame(3);
    sink.publish(frame, infoOf(1));
    const slot = takeSlot(header, 1);
    expect(new Uint8Array(video, slotPixelsOffset(slot), frame.length)).toEqual(frame);
  });

  it('writes the slot header words from the info', () => {
    const { header, sink } = make();
    sink.publish(makeFrame(0), { frameNumber: 5, width: WIDTH, height: HEIGHT, model: 0, cycle: 2 ** 32 + 7 });
    const slot = takeSlot(header, 1);
    const word = (index: number): number => header[slotHeaderIndex(slot, index)] as number;
    expect([
      word(SH_FRAME),
      word(SH_WIDTH),
      word(SH_HEIGHT),
      word(SH_MODEL),
      word(SH_CYCLE_LO),
      word(SH_CYCLE_HI),
      word(SH_FLAGS),
    ]).toEqual([5, WIDTH, HEIGHT, 0, 7, 1, 0]);
  });

  it('takes the newest of two published frames', () => {
    const { header, sink } = make();
    sink.publish(makeFrame(1), infoOf(1));
    sink.publish(makeFrame(2), infoOf(2));
    const slot = takeSlot(header, 1);
    expect(header[slotHeaderIndex(slot, SH_FRAME)]).toBe(2);
  });

  it('takes a frame of exactly the size of a slot', () => {
    const { header, sink } = make();
    sink.publish(new Uint8Array(VIDEO_SLOT_BYTES), infoOf(1));
    const slot = takeSlot(header, 1);
    expect(header[slotHeaderIndex(slot, SH_FRAME)]).toBe(1);
  });

  it('throws a RangeError for a frame larger than a slot', () => {
    const { sink } = make();
    expect(() => sink.publish(new Uint8Array(VIDEO_SLOT_BYTES + 1), infoOf(1))).toThrow(RangeError);
  });
});

describe('TransferFrameSink', () => {
  function make(): { posts: { message: FrameMessage; transfer: ArrayBuffer[] }[]; sink: TransferFrameSink } {
    const posts: { message: FrameMessage; transfer: ArrayBuffer[] }[] = [];
    const sink = new TransferFrameSink((message, transfer) => {
      posts.push({ message, transfer });
    });
    return { posts, sink };
  }

  it('posts one frame message whose buffer holds the pixels and is transferred', () => {
    const { posts, sink } = make();
    const frame = makeFrame(9);
    sink.publish(frame, infoOf(4));
    const post = posts[0];
    expect(posts).toHaveLength(1);
    expect(new Uint8Array(post?.message.buffer as ArrayBuffer, 0, frame.length)).toEqual(frame);
    expect(post?.transfer).toEqual([post?.message.buffer]);
  });

  it('posts a frame of exactly the size of a buffer', () => {
    const { posts, sink } = make();
    sink.publish(new Uint8Array(VIDEO_SLOT_BYTES), infoOf(1));
    expect(posts).toHaveLength(1);
  });

  it('throws a RangeError for a frame larger than a buffer', () => {
    const { sink } = make();
    expect(() => sink.publish(new Uint8Array(VIDEO_SLOT_BYTES + 1), infoOf(1))).toThrow(RangeError);
  });

  it('keeps every buffer after a refused frame', () => {
    const { posts, sink } = make();
    expect(() => sink.publish(new Uint8Array(VIDEO_SLOT_BYTES + 1), infoOf(1))).toThrow(RangeError);
    for (let i = 0; i < TRANSFER_FRAME_POOL; i++) sink.publish(makeFrame(i), infoOf(i));
    expect([posts.length, sink.dropped]).toEqual([TRANSFER_FRAME_POOL, 0]);
  });

  it('carries the frame number, size and model in the message', () => {
    const { posts, sink } = make();
    sink.publish(makeFrame(0), infoOf(4));
    const message = posts[0]?.message;
    expect([message?.frameNumber, message?.width, message?.height, message?.model]).toEqual([4, WIDTH, HEIGHT, 0]);
  });

  it('drops a fourth frame while none is returned', () => {
    const { posts, sink } = make();
    for (let i = 1; i <= 4; i++) {
      sink.publish(makeFrame(i), infoOf(i));
    }
    expect([sink.dropped, posts.length]).toEqual([1, 3]);
  });

  it('publishes again once a buffer is given back', () => {
    const { posts, sink } = make();
    for (let i = 1; i <= 3; i++) {
      sink.publish(makeFrame(i), infoOf(i));
    }
    expect(sink.give(posts[0]?.message.buffer as ArrayBuffer)).toBe(true);
    sink.publish(makeFrame(4), infoOf(4));
    expect(posts).toHaveLength(4);
  });

  it('refuses a buffer of the wrong size', () => {
    const { sink } = make();
    expect(sink.give(new ArrayBuffer(10))).toBe(false);
  });

  it('refuses a buffer when the pool is already full', () => {
    const { sink } = make();
    expect(sink.give(new ArrayBuffer(VIDEO_SLOT_BYTES))).toBe(false);
  });
});
