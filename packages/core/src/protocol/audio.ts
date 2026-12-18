// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import {
  A_CAPACITY,
  A_MAGIC,
  A_READ,
  A_SAMPLE_RATE,
  A_VERSION,
  A_WRITE,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  AUDIO_HEADER_BYTES,
  AUDIO_LAYOUT_VERSION,
  AUDIO_MAGIC,
} from './layout.ts';

/** Writes the audio ring header's magic, version, capacity and sample rate, the words the main thread owns at start. */
export function initAudio(header: Int32Array, sampleRate: number): void {
  if ((sampleRate | 0) !== sampleRate || sampleRate <= 0) {
    throw new RangeError(`the sample rate ${sampleRate} is not a positive Int32 number of hertz`);
  }
  Atomics.store(header, A_MAGIC, AUDIO_MAGIC);
  Atomics.store(header, A_VERSION, AUDIO_LAYOUT_VERSION);
  Atomics.store(header, A_CAPACITY, AUDIO_CAPACITY);
  Atomics.store(header, A_SAMPLE_RATE, sampleRate);
}

/** The audio ring's views: the header's `Int32` words, and the samples, AUDIO_CHANNELS `Float32` values a frame. */
export interface AudioRing {
  readonly header: Int32Array;
  readonly samples: Float32Array;
}

/** Views the ring of an `audio` buffer; throws a RangeError for a buffer shorter than AUDIO_BYTES. */
export function audioRing(buffer: SharedArrayBuffer): AudioRing {
  return {
    header: new Int32Array(buffer, 0, AUDIO_HEADER_BYTES / Int32Array.BYTES_PER_ELEMENT),
    samples: new Float32Array(buffer, AUDIO_HEADER_BYTES, AUDIO_CAPACITY * AUDIO_CHANNELS),
  };
}

/** The frames the ring holds, `(A_WRITE - A_READ) >>> 0`, which holds across the wrap of either index at 2^32. */
export function audioFill(header: Int32Array): number {
  return (Atomics.load(header, A_WRITE) - Atomics.load(header, A_READ)) >>> 0;
}

/**
 * Writes the first `frames` frames of `source` into the ring at `A_WRITE`, wrapping at AUDIO_CAPACITY, then stores
 * `A_WRITE` moved on by `frames`, modulo 2^32. Throws a RangeError, and writes nothing, for a count that is not a whole
 * number from 0 to the frames `source` holds, or that is more than the ring has room for.
 */
export function writeAudio(ring: AudioRing, source: Float32Array, frames: number): void {
  const held = Math.floor(source.length / AUDIO_CHANNELS);
  if (!Number.isInteger(frames) || frames < 0 || frames > held) {
    throw new RangeError(`the count ${frames} is not a whole number of frames from 0 to the ${held} of the source`);
  }
  const room = AUDIO_CAPACITY - audioFill(ring.header);
  if (frames > room) {
    throw new RangeError(`${frames} frames are more than the ${room} the ring has room for`);
  }
  const write = Atomics.load(ring.header, A_WRITE);
  const start = write & (AUDIO_CAPACITY - 1);
  const first = Math.min(frames, AUDIO_CAPACITY - start);
  ring.samples.set(source.subarray(0, first * AUDIO_CHANNELS), start * AUDIO_CHANNELS);
  ring.samples.set(source.subarray(first * AUDIO_CHANNELS, frames * AUDIO_CHANNELS), 0);
  Atomics.store(ring.header, A_WRITE, (write + frames) | 0);
}
