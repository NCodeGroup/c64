// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The Worker's side of the audio on the transfer path: whole messages from a pool, the frames it holds, the fill it
// estimates and the audioStatus that gives the buffers back (docs/designs/emulator-design.md, section 4.6).

import { describe, expect, it } from 'vitest';
import { TRANSFER_AUDIO_FRAMES, TRANSFER_AUDIO_POOL } from '../../packages/core/src/protocol/layout.ts';
import type { AudioMessage } from '../../packages/core/src/protocol/messages.ts';
import { SID_HELD_FRAMES } from '../../packages/core/src/sid/sid.ts';
import { TRANSFER_AUDIO_BYTES, TransferAudio } from '../../packages/core/src/worker/transfer-audio.ts';

/** Frames short of a whole message. */
const PART = 200;
const WRAP = 2 ** 32;
/** The frames of a message for each buffer of the pool and one more, which empty it. */
const FULL_POOL = TRANSFER_AUDIO_FRAMES * (TRANSFER_AUDIO_POOL + 1);

/** `count` frames numbered from `first`: frame n is n on the left and -n on the right. */
function frames(count: number, first = 1): Float32Array {
  const source = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    source[i * 2] = first + i;
    source[i * 2 + 1] = -(first + i);
  }
  return source;
}

/** A TransferAudio whose posts the test reads. */
function makeAudio(): { audio: TransferAudio; posts: AudioMessage[] } {
  const posts: AudioMessage[] = [];
  return { audio: new TransferAudio((message) => posts.push(message)), posts };
}

/** An audioStatus with `consumed`, no underrun and `buffers`. */
function status(consumed: number, buffers: ArrayBuffer[] = []): object {
  return { type: 'audioStatus', consumed, fill: 0, underruns: 0, buffers };
}

/** Runs `fn`, which the test expects to throw, and goes on. */
function attempt(fn: () => void): void {
  try {
    fn();
  } catch {
    // The refusal is the case's own; the test reads what it left.
  }
}

const WRITE_REFUSALS = [
  { name: 'negative', count: -1 },
  { name: 'not whole', count: 1.5 },
  { name: 'more than the source holds', count: PART + 1 },
];

const REFUSALS = [
  { name: 'it is no object', data: 7 },
  { name: 'it is another type', data: { ...status(1), type: 'audio' } },
  { name: 'consumed is negative', data: status(-1) },
  { name: 'consumed is not whole', data: status(1.5) },
  { name: 'consumed is 2^32', data: status(WRAP) },
  { name: 'underruns is a string', data: { ...status(1), underruns: '0' } },
  { name: 'buffers is missing', data: { type: 'audioStatus', consumed: 1, underruns: 0 } },
];

describe('the audio of the transfer path', () => {
  it('posts a whole message in a buffer of TRANSFER_AUDIO_BYTES bytes', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES), TRANSFER_AUDIO_FRAMES);
    expect(posts.map((m) => [m.type, m.frames, m.buffer.byteLength])).toEqual([
      ['audio', TRANSFER_AUDIO_FRAMES, TRANSFER_AUDIO_BYTES],
    ]);
  });

  it('posts the frames in the order it was given them', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(PART), PART);
    audio.write(frames(TRANSFER_AUDIO_FRAMES, PART + 1), TRANSFER_AUDIO_FRAMES);
    expect(new Float32Array(posts[0]?.buffer as ArrayBuffer)).toEqual(frames(TRANSFER_AUDIO_FRAMES));
  });

  it('holds the frames short of a whole message', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES + PART), TRANSFER_AUDIO_FRAMES + PART);
    expect([posts.length, audio.held]).toEqual([1, PART]);
  });

  it('counts the frames it posted in sent', () => {
    const { audio } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES * 2), TRANSFER_AUDIO_FRAMES * 2);
    expect(audio.sent).toBe(TRANSFER_AUDIO_FRAMES * 2);
  });

  it('gives as its fill the frames posted less those consumed, and the frames held', () => {
    const { audio } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES * 2 + PART), TRANSFER_AUDIO_FRAMES * 2 + PART);
    audio.take(status(PART));
    expect(audio.fill).toBe(TRANSFER_AUDIO_FRAMES * 2);
  });

  it('gives its fill across the wrap of sent at 2^32', () => {
    const { audio } = makeAudio();
    audio.sent = WRAP - PART;
    audio.write(frames(TRANSFER_AUDIO_FRAMES), TRANSFER_AUDIO_FRAMES);
    audio.take(status(WRAP - PART));
    expect(audio.fill).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('holds a whole message once the pool is empty', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    expect([posts.length, audio.held, audio.free]).toEqual([TRANSFER_AUDIO_POOL, TRANSFER_AUDIO_FRAMES, 0]);
  });

  it('posts the message it held once an audioStatus gives a buffer back', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    audio.take(status(0, [posts[0]?.buffer as ArrayBuffer]));
    expect(new Float32Array(posts[TRANSFER_AUDIO_POOL]?.buffer as ArrayBuffer)[0]).toBe(
      FULL_POOL - TRANSFER_AUDIO_FRAMES + 1,
    );
  });

  it('takes consumed and underruns from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), underruns: 3 });
    expect([audio.consumed, audio.underruns]).toEqual([PART, 3]);
  });

  it.for(REFUSALS)('refuses a message of the worklet where $name', ({ data }) => {
    const { audio } = makeAudio();
    expect(audio.take(data)).toMatch(/audioStatus/);
  });

  it.for(REFUSALS)('keeps consumed where it refuses a message because $name', ({ data }) => {
    const { audio } = makeAudio();
    audio.take(data);
    expect(audio.consumed).toBe(0);
  });

  it('refuses a buffer of another size', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES), TRANSFER_AUDIO_FRAMES);
    expect([audio.take(status(0, [new ArrayBuffer(PART)])), audio.free]).toEqual([
      'audioStatus gave back a buffer that the pool cannot take',
      TRANSFER_AUDIO_POOL - posts.length,
    ]);
  });

  it('refuses a buffer while the pool is full', () => {
    const { audio } = makeAudio();
    expect([audio.take(status(0, [new ArrayBuffer(TRANSFER_AUDIO_BYTES)])), audio.free]).toEqual([
      'audioStatus gave back a buffer that the pool cannot take',
      TRANSFER_AUDIO_POOL,
    ]);
  });

  it('refuses a buffer it was given back twice', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES * 2), TRANSFER_AUDIO_FRAMES * 2);
    const buffer = posts[0]?.buffer as ArrayBuffer;
    expect([audio.take(status(0, [buffer, buffer])), audio.free]).toEqual([
      'audioStatus gave back a buffer that the pool cannot take',
      TRANSFER_AUDIO_POOL - 1,
    ]);
  });

  it('drops the frames it holds on clear', () => {
    const { audio } = makeAudio();
    audio.write(frames(PART), PART);
    audio.clear();
    expect(audio.held).toBe(0);
  });

  it.for(WRITE_REFUSALS)('refuses a count that is $name', ({ count }) => {
    const { audio } = makeAudio();
    expect(() => audio.write(frames(PART), count)).toThrow(RangeError);
  });

  it.for(WRITE_REFUSALS)('holds nothing after a count that is $name', ({ count }) => {
    const { audio } = makeAudio();
    attempt(() => audio.write(frames(PART), count));
    expect(audio.held).toBe(0);
  });

  it('refuses more frames than it has room for', () => {
    const { audio } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    expect(() => audio.write(frames(SID_HELD_FRAMES + 1), SID_HELD_FRAMES + 1)).toThrow(RangeError);
  });

  it('holds no more frames after a count past its room', () => {
    const { audio } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    attempt(() => audio.write(frames(SID_HELD_FRAMES + 1), SID_HELD_FRAMES + 1));
    expect(audio.held).toBe(TRANSFER_AUDIO_FRAMES);
  });
});
