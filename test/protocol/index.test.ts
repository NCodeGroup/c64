// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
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
