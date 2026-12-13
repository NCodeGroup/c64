// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { initAudio } from '../../packages/core/src/protocol/audio.ts';
import {
  A_CAPACITY,
  A_MAGIC,
  A_SAMPLE_RATE,
  A_VERSION,
  A_WRITE,
  AUDIO_BYTES,
  AUDIO_CAPACITY,
  AUDIO_HEADER_BYTES,
  AUDIO_LAYOUT_VERSION,
  AUDIO_MAGIC,
} from '../../packages/core/src/protocol/layout.ts';

const SAMPLE_RATE = 48000;
const INT32_LIMIT = 2 ** 31;
const INT32_MAX = INT32_LIMIT - 1;

function makeHeader(): Int32Array {
  return new Int32Array(new SharedArrayBuffer(AUDIO_BYTES), 0, AUDIO_HEADER_BYTES / Int32Array.BYTES_PER_ELEMENT);
}

describe('audio ring header', () => {
  it('writes the magic, version, capacity and sample rate', () => {
    const header = makeHeader();
    initAudio(header, SAMPLE_RATE);
    expect([header[A_MAGIC], header[A_VERSION], header[A_CAPACITY], header[A_SAMPLE_RATE]]).toEqual([
      AUDIO_MAGIC,
      AUDIO_LAYOUT_VERSION,
      AUDIO_CAPACITY,
      SAMPLE_RATE,
    ]);
  });

  it('leaves the words from A_WRITE on at 0', () => {
    const header = makeHeader();
    initAudio(header, SAMPLE_RATE);
    expect(Array.from(header.subarray(A_WRITE))).toEqual(new Array(header.length - A_WRITE).fill(0));
  });

  it('rejects a sample rate that is not a whole number', () => {
    expect(() => initAudio(makeHeader(), SAMPLE_RATE + 0.5)).toThrow(RangeError);
  });

  it('rejects a sample rate that is not a number', () => {
    expect(() => initAudio(makeHeader(), Number.NaN)).toThrow(RangeError);
  });

  it('rejects a sample rate of 0', () => {
    expect(() => initAudio(makeHeader(), 0)).toThrow(RangeError);
  });

  it('accepts the smallest sample rate, 1', () => {
    const header = makeHeader();
    initAudio(header, 1);
    expect(header[A_SAMPLE_RATE]).toBe(1);
  });

  it('rejects a negative sample rate', () => {
    expect(() => initAudio(makeHeader(), -1)).toThrow(RangeError);
  });

  it('rejects a sample rate past the Int32 range', () => {
    expect(() => initAudio(makeHeader(), INT32_LIMIT)).toThrow(RangeError);
  });

  it('accepts the largest Int32 sample rate', () => {
    const header = makeHeader();
    initAudio(header, INT32_MAX);
    expect(header[A_SAMPLE_RATE]).toBe(INT32_MAX);
  });

  it('writes no word when it rejects a sample rate', () => {
    const header = makeHeader();
    expect(() => initAudio(header, 0)).toThrow(RangeError);
    expect(Array.from(header)).toEqual(new Array(header.length).fill(0));
  });
});
