// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The worklet's side of the transfer path's audio: the `audio` messages its private ring takes and those it refuses,
// the `audioStatus` it makes every fourth render quantum, and the page's audio state and target fill.

import { beforeEach, describe, expect, it } from 'vitest';
import { audioFill, audioTargetFrames } from '../../packages/core/src/protocol/audio.ts';
import {
  A_RATIO_PPM,
  A_READ,
  A_SAMPLE_RATE,
  A_STATE,
  A_TARGET,
  A_UNDERRUNS,
  A_WRITE,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  AUDIO_RUNNING,
  AUDIO_STOPPED,
  AUDIO_TARGET_TRANSFER_MS,
  TRANSFER_AUDIO_FRAMES,
} from '../../packages/core/src/protocol/layout.ts';
import type { AudioStatusMessage } from '../../packages/core/src/protocol/messages.ts';
import { RingPlayer, TRANSFER_REST_FRAMES } from '../../packages/web/src/audio/player.ts';
import { STATUS_QUANTA, TransferFeed } from '../../packages/web/src/audio/transfer-feed.ts';
import { QUANTUM_FRAMES } from './sim-audio.ts';

const SAMPLE_RATE = 44_100;
/** The transfer path's default target fill at SAMPLE_RATE, and another. */
const TARGET = audioTargetFrames(AUDIO_TARGET_TRANSFER_MS, SAMPLE_RATE);
const OTHER_TARGET = TARGET + 1;
/** The bytes of an `audio` message's buffer: TRANSFER_AUDIO_FRAMES stereo frames of `Float32` samples. */
const BUFFER_BYTES = TRANSFER_AUDIO_FRAMES * AUDIO_CHANNELS * Float32Array.BYTES_PER_ELEMENT;
const UNDERRUNS = 3;
const RATIO_PPM = -250;
/** The frames the player has read of those the ring took: the `A_READ` that the tests store. */
const READ = 100;
/** The frames of a message that is short of a whole one. */
const SHORT_MESSAGE = 100;
/** The messages that fill the ring, and one more. */
const MESSAGES_PAST_ROOM = AUDIO_CAPACITY / TRANSFER_AUDIO_FRAMES + 1;
/** A count of frames past 2^31, which an Int32 index of the ring holds as a negative number. */
const PAST_SIGN = 2 ** 32 - READ;
/** `A_UNDERRUNS` as an Int32 that has passed 2^31, and the count it stands for. */
const UNDERRUNS_PAST_SIGN = -1;
const LAST_COUNT = 2 ** 32 - 1;

/** An `audio` message of `frames` frames, numbered from 1 on the left and from -1 on the right, in a whole buffer. */
function audio(frames = TRANSFER_AUDIO_FRAMES): { type: string; buffer: ArrayBuffer; frames: number } {
  const buffer = new ArrayBuffer(BUFFER_BYTES);
  const samples = new Float32Array(buffer);
  for (let i = 0; i < TRANSFER_AUDIO_FRAMES; i++) {
    samples[i * AUDIO_CHANNELS] = i + 1;
    samples[i * AUDIO_CHANNELS + 1] = -(i + 1);
  }
  return { type: 'audio', buffer, frames };
}

/** What `take` answers for a message that is no `audio` message, a buffer that is no ArrayBuffer and wrong frames. */
const TYPE_REFUSAL = 'a message of the Worker is an audio message';
const BUFFER_REFUSAL = 'audio needs buffer as an ArrayBuffer';
const FRAMES_REFUSAL = `audio needs frames as a whole number from 0 to the ${TRANSFER_AUDIO_FRAMES} its buffer holds`;

const REFUSALS = [
  { name: 'null', data: null, reason: TYPE_REFUSAL },
  { name: 'a number', data: 7, reason: TYPE_REFUSAL },
  { name: 'a message of another type', data: { ...audio(), type: 'frame' }, reason: TYPE_REFUSAL },
  {
    name: 'a buffer that is no ArrayBuffer',
    data: { ...audio(), buffer: new Float32Array(BUFFER_BYTES) },
    reason: BUFFER_REFUSAL,
  },
  {
    name: 'frames that are no number',
    data: { ...audio(), frames: String(TRANSFER_AUDIO_FRAMES) },
    reason: FRAMES_REFUSAL,
  },
  { name: 'frames that are not whole', data: { ...audio(), frames: 1.5 }, reason: FRAMES_REFUSAL },
  { name: 'negative frames', data: { ...audio(), frames: -1 }, reason: FRAMES_REFUSAL },
  {
    name: 'more frames than the buffer holds',
    data: { ...audio(), frames: TRANSFER_AUDIO_FRAMES + 1 },
    reason: FRAMES_REFUSAL,
  },
];

describe('the transfer feed', () => {
  let feed: TransferFeed;

  const at = (word: number): number => Atomics.load(feed.ring.header, word);

  /** The audioStatus of the next report: counts quanta until the feed gives one. */
  const report = (): AudioStatusMessage => {
    for (let i = 1; i < STATUS_QUANTA; i++) {
      feed.quantum();
    }
    return feed.quantum() as AudioStatusMessage;
  };

  /**
   * Takes whole messages and then one of SHORT_MESSAGE frames, which leaves room for SHORT_MESSAGE frames less than a
   * whole message, and then a whole message, which fits only in part.
   */
  const takeMessageThatFitsInPart = (): void => {
    for (let i = 0; i < MESSAGES_PAST_ROOM - 2; i++) {
      feed.take(audio());
    }
    feed.take(audio(SHORT_MESSAGE));
    feed.take(audio());
  };

  beforeEach(() => {
    feed = new TransferFeed(SAMPLE_RATE);
  });

  it("names the sample rate in its ring's header", () => {
    expect(at(A_SAMPLE_RATE)).toBe(SAMPLE_RATE);
  });

  it('refuses a sample rate that is not a positive whole number', () => {
    expect(() => new TransferFeed(0)).toThrow(RangeError);
  });

  it('starts with the audio stopped', () => {
    expect(at(A_STATE)).toBe(AUDIO_STOPPED);
  });

  it('takes an audio message', () => {
    expect(feed.take(audio())).toBeUndefined();
  });

  it("puts an audio message's frames into its ring", () => {
    feed.take(audio());
    expect(audioFill(feed.ring.header)).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('puts the left samples into its ring as they are', () => {
    feed.take(audio());
    const last = (TRANSFER_AUDIO_FRAMES - 1) * AUDIO_CHANNELS;
    expect(feed.ring.samples[last]).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('puts the right samples into its ring as they are', () => {
    feed.take(audio());
    const last = (TRANSFER_AUDIO_FRAMES - 1) * AUDIO_CHANNELS;
    expect(feed.ring.samples[last + 1]).toBe(-TRANSFER_AUDIO_FRAMES);
  });

  it('takes only the frames a message names', () => {
    feed.take(audio(SHORT_MESSAGE));
    expect(audioFill(feed.ring.header)).toBe(SHORT_MESSAGE);
  });

  it('takes a message of no frames', () => {
    expect(feed.take(audio(0))).toBeUndefined();
  });

  it.for(REFUSALS)('refuses $name', ({ data, reason }) => {
    expect(feed.take(data)).toBe(reason);
  });

  it.for(REFUSALS)('puts nothing into its ring for $name', ({ data }) => {
    feed.take(data);
    expect(audioFill(feed.ring.header)).toBe(0);
  });

  it.for(REFUSALS)('gives back no buffer for $name', ({ data }) => {
    feed.take(data);
    expect(report().buffers).toEqual([]);
  });

  it('gives no audioStatus before the fourth quantum', () => {
    expect([feed.quantum(), feed.quantum(), feed.quantum()]).toEqual([undefined, undefined, undefined]);
  });

  it('gives an audioStatus at the fourth quantum', () => {
    expect(report().type).toBe('audioStatus');
  });

  it('gives the next audioStatus four quanta later', () => {
    report();
    expect([feed.quantum(), feed.quantum(), feed.quantum(), feed.quantum()?.type]).toEqual([
      undefined,
      undefined,
      undefined,
      'audioStatus',
    ]);
  });

  it('reports the frames its ring holds as fill', () => {
    feed.take(audio());
    expect(report().fill).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('reports the frames the player has read as consumed', () => {
    feed.take(audio());
    Atomics.store(feed.ring.header, A_READ, READ);
    expect(report().consumed).toBe(READ);
  });

  it('reports an A_READ past 2^31 as a consumed below 2^32', () => {
    Atomics.store(feed.ring.header, A_WRITE, PAST_SIGN | 0);
    Atomics.store(feed.ring.header, A_READ, PAST_SIGN | 0);
    expect(report().consumed).toBe(PAST_SIGN);
  });

  it("reports the ring's A_UNDERRUNS as underruns", () => {
    Atomics.store(feed.ring.header, A_UNDERRUNS, UNDERRUNS);
    expect(report().underruns).toBe(UNDERRUNS);
  });

  it('reports an A_UNDERRUNS past 2^31 as a count below 2^32', () => {
    Atomics.store(feed.ring.header, A_UNDERRUNS, UNDERRUNS_PAST_SIGN);
    expect(report().underruns).toBe(LAST_COUNT);
  });

  it("reports the ring's A_RATIO_PPM as ratioPpm", () => {
    Atomics.store(feed.ring.header, A_RATIO_PPM, RATIO_PPM);
    expect(report().ratioPpm).toBe(RATIO_PPM);
  });

  it('gives back the buffer of each message it took', () => {
    const first = audio();
    const second = audio();
    feed.take(first);
    feed.take(second);
    expect(report().buffers).toEqual([first.buffer, second.buffer]);
  });

  it('gives a buffer back once', () => {
    feed.take(audio());
    report();
    expect(report().buffers).toEqual([]);
  });

  it('lets go of the frames its ring has no room for', () => {
    for (let i = 0; i < MESSAGES_PAST_ROOM; i++) {
      feed.take(audio());
    }
    expect(report().fill).toBe(AUDIO_CAPACITY);
  });

  it('counts the frames it let go for want of room as consumed', () => {
    for (let i = 0; i < MESSAGES_PAST_ROOM; i++) {
      feed.take(audio());
    }
    expect(report().consumed).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('gives back the buffer of a message it had no room for', () => {
    const messages = Array.from({ length: MESSAGES_PAST_ROOM }, () => audio());
    for (const message of messages) {
      feed.take(message);
    }
    expect(report().buffers.at(-1)).toBe(messages.at(-1)?.buffer);
  });

  it('fills its ring to the last frame for a message that fits only in part', () => {
    takeMessageThatFitsInPart();
    expect(report().fill).toBe(AUDIO_CAPACITY);
  });

  it('counts the frames of a message that fits only in part past the room as consumed', () => {
    takeMessageThatFitsInPart();
    expect(report().consumed).toBe(SHORT_MESSAGE);
  });

  it('writes the target fill to A_TARGET', () => {
    feed.control(false, TARGET);
    expect(at(A_TARGET)).toBe(TARGET);
  });

  it('writes a running audio to A_STATE', () => {
    feed.control(true, TARGET);
    expect(at(A_STATE)).toBe(AUDIO_RUNNING);
  });

  it('writes a stopped audio to A_STATE', () => {
    feed.control(true, TARGET);
    feed.control(false, TARGET);
    expect(at(A_STATE)).toBe(AUDIO_STOPPED);
  });

  it('lets go of the frames it holds where the audio starts', () => {
    feed.take(audio());
    feed.control(true, TARGET);
    expect(report().fill).toBe(0);
  });

  it('counts the frames it let go at a start as consumed', () => {
    feed.take(audio());
    feed.control(true, TARGET);
    expect(report().consumed).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('keeps its frames where the audio stops', () => {
    feed.control(true, TARGET);
    feed.take(audio());
    feed.control(false, TARGET);
    expect(report().fill).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('keeps its frames at another target while the audio runs', () => {
    feed.control(true, TARGET);
    feed.take(audio());
    feed.control(true, OTHER_TARGET);
    expect(report().fill).toBe(TRANSFER_AUDIO_FRAMES);
  });

  it('writes another target to A_TARGET while the audio runs', () => {
    feed.control(true, TARGET);
    feed.control(true, OTHER_TARGET);
    expect(at(A_TARGET)).toBe(OTHER_TARGET);
  });

  it('gives a ring player on its ring the frames of the messages it took', () => {
    const player = new RingPlayer(feed.ring, TRANSFER_REST_FRAMES);
    const left = new Float32Array(QUANTUM_FRAMES);
    feed.control(true, TARGET);
    for (let i = 0; i * TRANSFER_AUDIO_FRAMES < TARGET; i++) {
      feed.take(audio());
    }
    player.process(left, new Float32Array(QUANTUM_FRAMES));
    expect(left[0]).toBe(1);
  });
});
