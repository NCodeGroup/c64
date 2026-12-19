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
  AUDIO_HEADROOM_FRAMES,
  AUDIO_LAYOUT_VERSION,
  AUDIO_MAGIC,
  AUDIO_SLICE_MS,
  AUDIO_TARGET_MAX_MS,
  AUDIO_TARGET_MIN_MS,
  MS_PER_SECOND,
} from './layout.ts';

/** Throws a RangeError for a sample rate that is not a positive Int32 number of hertz. */
function checkSampleRate(sampleRate: number): void {
  if ((sampleRate | 0) !== sampleRate || sampleRate <= 0) {
    throw new RangeError(`the sample rate ${sampleRate} is not a positive Int32 number of hertz`);
  }
}

/** Writes the audio ring header's magic, version, capacity and sample rate, the words the main thread owns at start. */
export function initAudio(header: Int32Array, sampleRate: number): void {
  checkSampleRate(sampleRate);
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

/**
 * Views the ring of a buffer: the shared path's `audio` buffer, or on the transfer path the worklet's private ring, in
 * memory of its own (section 4.6). Throws a RangeError for a buffer shorter than AUDIO_BYTES.
 */
export function audioRing(buffer: ArrayBufferLike): AudioRing {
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

/** Writes 0 to every sample of the ring and leaves `A_WRITE` and `A_READ`, so the frames it holds play as silence. */
export function silenceAudio(ring: AudioRing): void {
  ring.samples.fill(0);
}

/**
 * The target fill, in frames, of a latency setting of `ms` milliseconds at `sampleRate` Hz: `ms × sampleRate / 1000`,
 * rounded to a whole frame, and at most AUDIO_CAPACITY less AUDIO_HEADROOM_FRAMES, so a block always has room. Throws a
 * RangeError for a setting that is not a number from AUDIO_TARGET_MIN_MS to AUDIO_TARGET_MAX_MS, or a sample rate
 * that is not a positive Int32 number of hertz.
 */
export function audioTargetFrames(ms: number, sampleRate: number): number {
  if (!(ms >= AUDIO_TARGET_MIN_MS && ms <= AUDIO_TARGET_MAX_MS)) {
    throw new RangeError(
      `the latency setting ${ms} is not a number of milliseconds from ${AUDIO_TARGET_MIN_MS} to ${AUDIO_TARGET_MAX_MS}`,
    );
  }
  checkSampleRate(sampleRate);
  return Math.min(Math.round((ms * sampleRate) / MS_PER_SECOND), AUDIO_CAPACITY - AUDIO_HEADROOM_FRAMES);
}

/**
 * The frames of a slice, AUDIO_SLICE_MS of machine time, at `sampleRate` Hz: `AUDIO_SLICE_MS × sampleRate / 1000`,
 * rounded to a whole frame. The Worker's gate on the fill and the worklet's resting fill both add it to the target.
 */
export function sliceFrames(sampleRate: number): number {
  return Math.round((AUDIO_SLICE_MS * sampleRate) / MS_PER_SECOND);
}
