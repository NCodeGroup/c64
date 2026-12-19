// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { audioTargetFrames, initAudio, sliceFrames, writeAudio } from '../../packages/core/src/protocol/audio.ts';
import { createSharedBuffers } from '../../packages/core/src/protocol/buffers.ts';
import * as P from '../../packages/core/src/protocol/index.ts';

describe('protocol index', () => {
  it('exports the protocol version', () => {
    expect(P.PROTOCOL_VERSION).toBe(1);
  });

  it('exports the layout constants', () => {
    expect(P.S_FRAME).toBe(36);
  });

  it('exports the pure functions', () => {
    expect(typeof P.takeSlot).toBe('function');
  });

  it('exports the shared buffers helper', () => {
    expect(P.createSharedBuffers).toBe(createSharedBuffers);
  });

  it('exports the audio header writer', () => {
    expect(P.initAudio).toBe(initAudio);
  });

  it('exports the audio ring writer', () => {
    expect(P.writeAudio).toBe(writeAudio);
  });

  it('exports the target fill of a latency setting', () => {
    expect(P.audioTargetFrames).toBe(audioTargetFrames);
  });

  it('exports the frames of a slice', () => {
    expect(P.sliceFrames).toBe(sliceFrames);
  });

  it('exports the error codes in order', () => {
    expect(P.ERROR_CODES).toEqual([
      'protocol',
      'init',
      'state',
      'message',
      'rom',
      'program',
      'unsupported',
      'internal',
    ]);
  });
});
