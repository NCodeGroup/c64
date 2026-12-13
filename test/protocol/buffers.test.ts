// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { createSharedBuffers } from '../../packages/core/src/protocol/buffers.ts';
import {
  A_CAPACITY,
  A_MAGIC,
  A_SAMPLE_RATE,
  A_VERSION,
  AUDIO_BYTES,
  AUDIO_CAPACITY,
  AUDIO_LAYOUT_VERSION,
  AUDIO_MAGIC,
  C_MAGIC,
  CTL_BYTES,
  V_MAGIC,
  VIDEO_BYTES,
} from '../../packages/core/src/protocol/layout.ts';

const SAMPLE_RATE = 44100;

describe('shared buffers', () => {
  it('allocates each buffer as a SharedArrayBuffer', () => {
    const { ctl, audio, video } = createSharedBuffers(SAMPLE_RATE);
    expect([ctl, audio, video].map((buffer) => buffer instanceof SharedArrayBuffer)).toEqual([true, true, true]);
  });

  it('sizes the ctl buffer', () => {
    expect(createSharedBuffers(SAMPLE_RATE).ctl.byteLength).toBe(CTL_BYTES);
  });

  it('sizes the audio buffer', () => {
    expect(createSharedBuffers(SAMPLE_RATE).audio.byteLength).toBe(AUDIO_BYTES);
  });

  it('sizes the video buffer', () => {
    expect(createSharedBuffers(SAMPLE_RATE).video.byteLength).toBe(VIDEO_BYTES);
  });

  it('writes the audio header with the sample rate', () => {
    const words = new Int32Array(createSharedBuffers(SAMPLE_RATE).audio);
    expect([words[A_MAGIC], words[A_VERSION], words[A_CAPACITY], words[A_SAMPLE_RATE]]).toEqual([
      AUDIO_MAGIC,
      AUDIO_LAYOUT_VERSION,
      AUDIO_CAPACITY,
      SAMPLE_RATE,
    ]);
  });

  it('leaves the ctl header to the Worker', () => {
    expect(new Int32Array(createSharedBuffers(SAMPLE_RATE).ctl)[C_MAGIC]).toBe(0);
  });

  it('leaves the video header to the Worker', () => {
    expect(new Int32Array(createSharedBuffers(SAMPLE_RATE).video)[V_MAGIC]).toBe(0);
  });

  it('rejects a sample rate the audio header cannot hold', () => {
    expect(() => createSharedBuffers(0)).toThrow(RangeError);
  });
});
