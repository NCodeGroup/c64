// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MODEL_6567R8, MODEL_6569, VIDEO_BYTES, VIDEO_SLOT_BYTES } from '../../packages/core/src/protocol/layout.ts';
import type { FrameMessage } from '../../packages/core/src/protocol/messages.ts';
import { SharedFrameSink } from '../../packages/core/src/worker/frame-sink.ts';
import { SharedFrames, TransferFrames } from '../../packages/web/src/presenter/frames.ts';

const WIDTH = 504;
const HEIGHT = 312;
const PALETTE_MASK = 15;
const CYCLE = 100;

function makeFrame(seed: number): Uint8Array {
  const frame = new Uint8Array(WIDTH * HEIGHT);
  for (let i = 0; i < frame.length; i++) {
    frame[i] = (i + seed) & PALETTE_MASK;
  }
  return frame;
}

/** A frame of exactly the bytes a video slot holds, as one row. */
function makeSlotFrame(): Uint8Array {
  return Uint8Array.from({ length: VIDEO_SLOT_BYTES }, (_, i) => i & PALETTE_MASK);
}

function infoOf(
  frameNumber: number,
  width = WIDTH,
  model = MODEL_6569,
): { frameNumber: number; width: number; height: number; model: number; cycle: number } {
  return { frameNumber, width, height: HEIGHT, model, cycle: CYCLE };
}

function messageOf(frame: Uint8Array, buffer: ArrayBuffer, frameNumber: number, model = MODEL_6569): FrameMessage {
  new Uint8Array(buffer).set(frame);
  return { type: 'frame', buffer, width: WIDTH, height: HEIGHT, frameNumber, model };
}

/** Runs `action`, which refuses its frame; another case checks the refusal, and this one what follows it. */
function ignoreRefusal(action: () => unknown): void {
  try {
    action();
  } catch {
    // The refusal is checked by its own case.
  }
}

describe('SharedFrames', () => {
  function make(): { video: SharedArrayBuffer; sink: SharedFrameSink; frames: SharedFrames } {
    const video = new SharedArrayBuffer(VIDEO_BYTES);
    const sink = new SharedFrameSink(video);
    return { video, sink, frames: new SharedFrames(video) };
  }

  it('takes nothing before any publish', () => {
    expect(make().frames.take()).toBeNull();
  });

  it('takes a published frame with its header words', () => {
    const { sink, frames } = make();
    const pixels = makeFrame(3);
    sink.publish(pixels, infoOf(7));
    expect(frames.take()).toEqual({
      pixels,
      width: WIDTH,
      height: HEIGHT,
      model: MODEL_6569,
      frameNumber: 7,
    });
  });

  it('takes nothing on a second take with nothing new', () => {
    const { sink, frames } = make();
    sink.publish(makeFrame(3), infoOf(7));
    frames.take();
    expect(frames.take()).toBeNull();
  });

  it('takes the newer of two frames published before a take', () => {
    const { sink, frames } = make();
    sink.publish(makeFrame(1), infoOf(7));
    sink.publish(makeFrame(2), infoOf(8));
    expect(frames.take()?.frameNumber).toBe(8);
  });

  it('keeps the taken pixels when the video buffer is overwritten', () => {
    const { video, sink, frames } = make();
    const pixels = makeFrame(5);
    sink.publish(pixels, infoOf(7));
    const taken = frames.take();
    new Uint8Array(video).fill(PALETTE_MASK);
    expect(taken?.pixels).toEqual(pixels);
  });

  it('throws RangeError for a frame wider than a slot holds', () => {
    const { sink, frames } = make();
    sink.publish(makeFrame(1), infoOf(7, 1000));
    expect(() => frames.take()).toThrow(RangeError);
  });

  it('throws RangeError for a frame of a model other than the 6569', () => {
    const { sink, frames } = make();
    sink.publish(makeFrame(1), infoOf(7, WIDTH, MODEL_6567R8));
    expect(() => frames.take()).toThrow(RangeError);
  });

  it('keeps the pixels of the frame taken before a refused one', () => {
    const { sink, frames } = make();
    sink.publish(makeFrame(3), infoOf(7));
    const taken = frames.take();
    sink.publish(makeFrame(9), infoOf(8, WIDTH, MODEL_6567R8));
    ignoreRefusal(() => frames.take());
    expect(taken?.pixels).toEqual(makeFrame(3));
  });

  it('takes the frame published after a refused one', () => {
    const { sink, frames } = make();
    sink.publish(makeFrame(1), infoOf(7, WIDTH, MODEL_6567R8));
    ignoreRefusal(() => frames.take());
    sink.publish(makeFrame(2), infoOf(8));
    expect(frames.take()?.frameNumber).toBe(8);
  });

  it.each([
    { name: 'no width', width: 0, height: HEIGHT },
    { name: 'no height', width: WIDTH, height: 0 },
    { name: 'one byte more than a slot holds', width: VIDEO_SLOT_BYTES + 1, height: 1 },
  ])('throws RangeError for a frame of $name', ({ width, height }) => {
    const { sink, frames } = make();
    sink.publish(new Uint8Array(0), { ...infoOf(7), width, height });
    expect(() => frames.take()).toThrow(RangeError);
  });

  it('takes a frame of exactly the bytes a slot holds', () => {
    const { sink, frames } = make();
    const pixels = makeSlotFrame();
    sink.publish(pixels, { ...infoOf(7), width: VIDEO_SLOT_BYTES, height: 1 });
    expect(frames.take()?.pixels).toEqual(pixels);
  });
});

describe('TransferFrames', () => {
  function make(): { given: ArrayBuffer[]; frames: TransferFrames } {
    const given: ArrayBuffer[] = [];
    return { given, frames: new TransferFrames((buffer) => given.push(buffer)) };
  }

  it('takes nothing before any receive', () => {
    expect(make().frames.take()).toBeNull();
  });

  it('takes the received frame in full', () => {
    const { frames } = make();
    const pixels = makeFrame(3);
    frames.receive(messageOf(pixels, new ArrayBuffer(WIDTH * HEIGHT), 7));
    expect(frames.take()).toEqual({ pixels, width: WIDTH, height: HEIGHT, model: MODEL_6569, frameNumber: 7 });
  });

  it('gives the buffer back when the frame is taken', () => {
    const { given, frames } = make();
    const buffer = new ArrayBuffer(WIDTH * HEIGHT);
    frames.receive(messageOf(makeFrame(3), buffer, 7));
    frames.take();
    expect(given).toEqual([buffer]);
  });

  it('gives the first buffer back when a second frame replaces it', () => {
    const { given, frames } = make();
    const first = new ArrayBuffer(WIDTH * HEIGHT);
    frames.receive(messageOf(makeFrame(1), first, 7));
    frames.receive(messageOf(makeFrame(2), new ArrayBuffer(WIDTH * HEIGHT), 8));
    expect(given).toEqual([first]);
  });

  it('throws RangeError for a buffer too small for its frame', () => {
    const { frames } = make();
    const message = messageOf(new Uint8Array(0), new ArrayBuffer(16), 7);
    expect(() => frames.receive(message)).toThrow(RangeError);
  });

  it('gives back the buffer of a refused message', () => {
    const { given, frames } = make();
    const buffer = new ArrayBuffer(16);
    try {
      frames.receive(messageOf(new Uint8Array(0), buffer, 7));
    } catch {
      // The refusal is the case under test; the buffer returns to the pool.
    }
    expect(given).toEqual([buffer]);
  });

  it('throws RangeError for a message of a model other than the 6569', () => {
    const { frames } = make();
    const message = messageOf(makeFrame(1), new ArrayBuffer(WIDTH * HEIGHT), 7, MODEL_6567R8);
    expect(() => frames.receive(message)).toThrow(RangeError);
  });

  it('gives back the buffer of a message of another model', () => {
    const { given, frames } = make();
    const buffer = new ArrayBuffer(WIDTH * HEIGHT);
    ignoreRefusal(() => frames.receive(messageOf(makeFrame(1), buffer, 7, MODEL_6567R8)));
    expect(given).toEqual([buffer]);
  });

  it('keeps the pixels of the frame taken before a refused message', () => {
    const { frames } = make();
    frames.receive(messageOf(makeFrame(3), new ArrayBuffer(WIDTH * HEIGHT), 7));
    const taken = frames.take();
    const refused = messageOf(makeFrame(9), new ArrayBuffer(WIDTH * HEIGHT), 8, MODEL_6567R8);
    ignoreRefusal(() => frames.receive(refused));
    expect(taken?.pixels).toEqual(makeFrame(3));
  });

  it.each([
    { name: 'no width', width: 0, height: HEIGHT },
    { name: 'no height', width: WIDTH, height: 0 },
    { name: 'a fractional width', width: WIDTH + 0.5, height: HEIGHT },
    { name: 'one byte more than a slot holds', width: VIDEO_SLOT_BYTES + 1, height: 1 },
  ])('throws RangeError for a message of a frame of $name', ({ width, height }) => {
    const { frames } = make();
    const buffer = new ArrayBuffer(VIDEO_SLOT_BYTES + 1);
    const message: FrameMessage = { type: 'frame', buffer, width, height, frameNumber: 7, model: MODEL_6569 };
    expect(() => frames.receive(message)).toThrow(RangeError);
  });

  it('takes a message of exactly the bytes a slot holds', () => {
    const { frames } = make();
    const pixels = makeSlotFrame();
    const buffer = new ArrayBuffer(VIDEO_SLOT_BYTES);
    new Uint8Array(buffer).set(pixels);
    frames.receive({ type: 'frame', buffer, width: VIDEO_SLOT_BYTES, height: 1, frameNumber: 7, model: MODEL_6569 });
    expect(frames.take()?.pixels).toEqual(pixels);
  });
});
