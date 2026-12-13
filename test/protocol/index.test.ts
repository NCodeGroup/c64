// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { initAudio } from '../../packages/core/src/protocol/audio.ts';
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
