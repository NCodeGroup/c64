// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import {
  A_CAPACITY,
  A_MAGIC,
  A_SAMPLE_RATE,
  A_VERSION,
  AUDIO_CAPACITY,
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
