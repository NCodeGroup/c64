// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { initAudio } from './audio.ts';
import { AUDIO_BYTES, AUDIO_HEADER_BYTES, CTL_BYTES, VIDEO_BYTES } from './layout.ts';
import type { SharedBuffers } from './messages.ts';

/**
 * Allocates the three buffers of the shared path at their sizes and writes the audio ring's header (the main thread,
 * while `crossOriginIsolated` is true); the Worker writes the headers of `ctl` and `video` when it handles `init`.
 */
export function createSharedBuffers(sampleRate: number): SharedBuffers {
  const audio = new SharedArrayBuffer(AUDIO_BYTES);
  initAudio(new Int32Array(audio, 0, AUDIO_HEADER_BYTES / Int32Array.BYTES_PER_ELEMENT), sampleRate);
  return { ctl: new SharedArrayBuffer(CTL_BYTES), audio, video: new SharedArrayBuffer(VIDEO_BYTES) };
}
