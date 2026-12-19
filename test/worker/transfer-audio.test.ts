// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The Worker's side of the audio on the transfer path: whole messages from a pool, the frames it holds, the fill it
// estimates and the audioStatus that gives the buffers back (docs/designs/emulator-design.md, section 4.6).

import { describe, expect, it } from 'vitest';
import { AUDIO_CHANNELS, TRANSFER_AUDIO_FRAMES, TRANSFER_AUDIO_POOL } from '../../packages/core/src/protocol/layout.ts';
import type { AudioMessage } from '../../packages/core/src/protocol/messages.ts';
import { SID_HELD_FRAMES } from '../../packages/core/src/sid/sid.ts';
import { TRANSFER_AUDIO_BYTES, TransferAudio } from '../../packages/core/src/worker/transfer-audio.ts';

/** Frames short of a whole message. */
const PART = 200;
const WRAP = 2 ** 32;
/** The largest count an audioStatus carries, one below WRAP. */
const LAST_COUNT = WRAP - 1;
/** The underruns an audioStatus reports in the tests that read them. */
const UNDERRUNS = 3;
/** A resampling ratio's offset from 1 that an audioStatus gives, in parts per million. */
const RATIO_PPM = -250;
/** The least and the greatest whole number an Int32 holds. */
const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;
/** What `take` answers for a ratioPpm it refuses. */
const RATIO_REFUSAL = 'audioStatus needs ratioPpm, where it gives one, as a whole number that an Int32 holds';
/** What `take` answers for a buffer the pool cannot take. */
const BUFFER_REFUSAL = 'audioStatus gave back a buffer that the pool cannot take';
/** The frames of a message for each buffer of the pool and one more, which empty it. */
const FULL_POOL = TRANSFER_AUDIO_FRAMES * (TRANSFER_AUDIO_POOL + 1);

/** `count` frames numbered from `first`: frame n is n on the left and -n on the right. */
function frames(count: number, first = 1): Float32Array {
  const source = new Float32Array(count * AUDIO_CHANNELS);
  for (let i = 0; i < count; i++) {
    source[i * AUDIO_CHANNELS] = first + i;
    source[i * AUDIO_CHANNELS + 1] = -(first + i);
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
  { name: 'ratioPpm is not whole', data: { ...status(1), ratioPpm: 0.5 } },
  { name: 'ratioPpm is 2^31', data: { ...status(1), ratioPpm: INT32_MAX + 1 } },
  { name: 'ratioPpm is below -2^31', data: { ...status(1), ratioPpm: INT32_MIN - 1 } },
  { name: 'ratioPpm is a string', data: { ...status(1), ratioPpm: '1' } },
  { name: 'ratioPpm is null', data: { ...status(1), ratioPpm: null } },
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

  it('posts one message where it is given a whole message and a part', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES + PART), TRANSFER_AUDIO_FRAMES + PART);
    expect(posts.length).toBe(1);
  });

  it('holds the frames short of a whole message', () => {
    const { audio } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES + PART), TRANSFER_AUDIO_FRAMES + PART);
    expect(audio.held).toBe(PART);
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

  it('posts one message for each buffer of the pool', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    expect(posts.length).toBe(TRANSFER_AUDIO_POOL);
  });

  it('holds a whole message once the pool is empty', () => {
    const { audio } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    expect(audio.held).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('has no buffer free once the pool is empty', () => {
    const { audio } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    expect(audio.free).toBe(0);
  });

  it('posts the message it held once an audioStatus gives a buffer back', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(FULL_POOL), FULL_POOL);
    audio.take(status(0, [posts[0]?.buffer as ArrayBuffer]));
    expect(new Float32Array(posts[TRANSFER_AUDIO_POOL]?.buffer as ArrayBuffer)[0]).toBe(
      FULL_POOL - TRANSFER_AUDIO_FRAMES + 1,
    );
  });

  it('takes consumed from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), underruns: UNDERRUNS });
    expect(audio.consumed).toBe(PART);
  });

  it('takes underruns from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), underruns: UNDERRUNS });
    expect(audio.underruns).toBe(UNDERRUNS);
  });

  it('takes a consumed of 2^32 - 1 from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take(status(LAST_COUNT));
    expect(audio.consumed).toBe(LAST_COUNT);
  });

  it('takes underruns of 2^32 - 1 from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(0), underruns: LAST_COUNT });
    expect(audio.underruns).toBe(LAST_COUNT);
  });

  it('takes ratioPpm from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), ratioPpm: RATIO_PPM });
    expect(audio.ratioPpm).toBe(RATIO_PPM);
  });

  it('takes a ratioPpm of -2^31 from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), ratioPpm: INT32_MIN });
    expect(audio.ratioPpm).toBe(INT32_MIN);
  });

  it('takes a ratioPpm of 2^31 - 1 from an audioStatus', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), ratioPpm: INT32_MAX });
    expect(audio.ratioPpm).toBe(INT32_MAX);
  });

  it('has a ratioPpm of 0 before an audioStatus gives one', () => {
    const { audio } = makeAudio();
    audio.take(status(PART));
    expect(audio.ratioPpm).toBe(0);
  });

  it('keeps the last ratioPpm where an audioStatus gives none', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), ratioPpm: RATIO_PPM });
    audio.take(status(PART));
    expect(audio.ratioPpm).toBe(RATIO_PPM);
  });

  it('says what it needs of a ratioPpm it refuses', () => {
    const { audio } = makeAudio();
    expect(audio.take({ ...status(PART), ratioPpm: 0.5 })).toBe(RATIO_REFUSAL);
  });

  it('keeps the last ratioPpm where it refuses an audioStatus for its ratioPpm', () => {
    const { audio } = makeAudio();
    audio.take({ ...status(PART), ratioPpm: RATIO_PPM });
    audio.take({ ...status(PART), ratioPpm: 0.5 });
    expect(audio.ratioPpm).toBe(RATIO_PPM);
  });

  it('counts an audioStatus it takes in reports', () => {
    const { audio } = makeAudio();
    audio.take(status(PART));
    expect(audio.reports).toBe(1);
  });

  it('counts an audioStatus whose buffer it refused in reports', () => {
    const { audio } = makeAudio();
    audio.take(status(0, [new ArrayBuffer(PART)]));
    expect(audio.reports).toBe(1);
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

  it.for(REFUSALS)('counts no report where it refuses a message because $name', ({ data }) => {
    const { audio } = makeAudio();
    audio.take(data);
    expect(audio.reports).toBe(0);
  });

  it('refuses a buffer of another size', () => {
    const { audio } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES), TRANSFER_AUDIO_FRAMES);
    expect(audio.take(status(0, [new ArrayBuffer(PART)]))).toBe(BUFFER_REFUSAL);
  });

  it('keeps a buffer of another size out of the pool', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES), TRANSFER_AUDIO_FRAMES);
    audio.take(status(0, [new ArrayBuffer(PART)]));
    expect(audio.free).toBe(TRANSFER_AUDIO_POOL - posts.length);
  });

  it('refuses a buffer while the pool is full', () => {
    const { audio } = makeAudio();
    expect(audio.take(status(0, [new ArrayBuffer(TRANSFER_AUDIO_BYTES)]))).toBe(BUFFER_REFUSAL);
  });

  it('keeps a buffer out of a pool that is full', () => {
    const { audio } = makeAudio();
    audio.take(status(0, [new ArrayBuffer(TRANSFER_AUDIO_BYTES)]));
    expect(audio.free).toBe(TRANSFER_AUDIO_POOL);
  });

  it('refuses a buffer it was given back twice', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES * 2), TRANSFER_AUDIO_FRAMES * 2);
    const buffer = posts[0]?.buffer as ArrayBuffer;
    expect(audio.take(status(0, [buffer, buffer]))).toBe(BUFFER_REFUSAL);
  });

  it('takes a buffer it was given back twice into the pool once', () => {
    const { audio, posts } = makeAudio();
    audio.write(frames(TRANSFER_AUDIO_FRAMES * 2), TRANSFER_AUDIO_FRAMES * 2);
    const buffer = posts[0]?.buffer as ArrayBuffer;
    audio.take(status(0, [buffer, buffer]));
    expect(audio.free).toBe(TRANSFER_AUDIO_POOL - 1);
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
