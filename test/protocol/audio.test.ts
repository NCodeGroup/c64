// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  type AudioRing,
  audioFill,
  audioRing,
  audioTargetFrames,
  initAudio,
  silenceAudio,
  sliceFrames,
  writeAudio,
} from '../../packages/core/src/protocol/audio.ts';
import {
  A_CAPACITY,
  A_MAGIC,
  A_READ,
  A_SAMPLE_RATE,
  A_VERSION,
  A_WRITE,
  AUDIO_BYTES,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  AUDIO_HEADER_BYTES,
  AUDIO_LAYOUT_VERSION,
  AUDIO_MAGIC,
  AUDIO_TARGET_DEFAULT_MS,
  AUDIO_TARGET_MAX_MS,
  AUDIO_TARGET_MIN_MS,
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

const BLOCK_FRAMES = 4;
const LAST_FRAME = AUDIO_CAPACITY - 1;
const INT32_WRAP = 2 ** 32;
const FRAMES_BEFORE = 10;

function makeRing(): AudioRing {
  return audioRing(new SharedArrayBuffer(AUDIO_BYTES));
}

/** A block of `frames` frames whose sample i holds i + 1, so no sample of it is 0. */
function makeBlock(frames: number): Float32Array {
  return Float32Array.from({ length: frames * AUDIO_CHANNELS }, (_, i) => i + 1);
}

/** Sets both indices of the ring to `frame`, modulo 2^32, so the ring is empty there. */
function emptyAt(ring: AudioRing, frame: number): void {
  ring.header[A_WRITE] = frame | 0;
  ring.header[A_READ] = frame | 0;
}

describe('audio ring view', () => {
  it('views the header words from byte 0 of the buffer', () => {
    const buffer = new SharedArrayBuffer(AUDIO_BYTES);
    new Int32Array(buffer)[A_WRITE] = 7;
    expect(audioRing(buffer).header[A_WRITE]).toBe(7);
  });

  it('views the AUDIO_HEADER_BYTES of the header as Int32 words', () => {
    expect(makeRing().header.length).toBe(AUDIO_HEADER_BYTES / Int32Array.BYTES_PER_ELEMENT);
  });

  it('views the samples from byte AUDIO_HEADER_BYTES of the buffer', () => {
    const buffer = new SharedArrayBuffer(AUDIO_BYTES);
    new Float32Array(buffer, AUDIO_HEADER_BYTES, 1)[0] = 0.5;
    expect(audioRing(buffer).samples[0]).toBe(0.5);
  });

  it('views the samples of AUDIO_CAPACITY stereo frames', () => {
    expect(makeRing().samples.length).toBe(AUDIO_CAPACITY * AUDIO_CHANNELS);
  });

  it('rejects a buffer shorter than AUDIO_BYTES', () => {
    expect(() => audioRing(new SharedArrayBuffer(AUDIO_BYTES - Float32Array.BYTES_PER_ELEMENT))).toThrow(RangeError);
  });

  it('views the header words of a buffer that is not shared', () => {
    const buffer = new ArrayBuffer(AUDIO_BYTES);
    new Int32Array(buffer)[A_WRITE] = 7;
    expect(audioRing(buffer).header[A_WRITE]).toBe(7);
  });

  it('views the samples of a buffer that is not shared', () => {
    const buffer = new ArrayBuffer(AUDIO_BYTES);
    new Float32Array(buffer, AUDIO_HEADER_BYTES, 1)[0] = 0.5;
    expect(audioRing(buffer).samples[0]).toBe(0.5);
  });
});

describe('audio ring fill', () => {
  it('is A_WRITE less A_READ', () => {
    const ring = makeRing();
    ring.header[A_WRITE] = 300;
    ring.header[A_READ] = 100;
    expect(audioFill(ring.header)).toBe(200);
  });

  it('holds across the wrap of A_WRITE at 2^32', () => {
    const ring = makeRing();
    ring.header[A_WRITE] = (INT32_WRAP + 5) | 0;
    ring.header[A_READ] = (INT32_WRAP - 3) | 0;
    expect(audioFill(ring.header)).toBe(8);
  });

  it('holds across the sign of A_WRITE at 2^31', () => {
    const ring = makeRing();
    ring.header[A_WRITE] = (2 ** 31 + 4) | 0;
    ring.header[A_READ] = 2 ** 31 - 4;
    expect(audioFill(ring.header)).toBe(8);
  });
});

describe('audio ring write', () => {
  it('moves A_WRITE on by the frames of the block', () => {
    const ring = makeRing();
    emptyAt(ring, FRAMES_BEFORE);
    writeAudio(ring, makeBlock(BLOCK_FRAMES), BLOCK_FRAMES);
    expect(ring.header[A_WRITE]).toBe(FRAMES_BEFORE + BLOCK_FRAMES);
  });

  it('leaves the samples of the block in the frames before the new A_WRITE', () => {
    const ring = makeRing();
    emptyAt(ring, FRAMES_BEFORE);
    writeAudio(ring, makeBlock(BLOCK_FRAMES), BLOCK_FRAMES);
    const end = (FRAMES_BEFORE + BLOCK_FRAMES) * AUDIO_CHANNELS;
    expect(Array.from(ring.samples.subarray(end - BLOCK_FRAMES * AUDIO_CHANNELS, end))).toEqual(
      Array.from(makeBlock(BLOCK_FRAMES)),
    );
  });

  it('wraps a block at the capacity', () => {
    const ring = makeRing();
    emptyAt(ring, LAST_FRAME - 1);
    writeAudio(ring, makeBlock(BLOCK_FRAMES), BLOCK_FRAMES);
    const head = ring.samples.subarray((LAST_FRAME - 1) * AUDIO_CHANNELS);
    const written = [...head, ...ring.samples.subarray(0, BLOCK_FRAMES * AUDIO_CHANNELS - head.length)];
    expect(written).toEqual(Array.from(makeBlock(BLOCK_FRAMES)));
  });

  it('writes the frame 2^32 - 1 to the last frame of the ring', () => {
    const ring = makeRing();
    emptyAt(ring, INT32_WRAP - 1);
    writeAudio(ring, makeBlock(1), 1);
    expect(Array.from(ring.samples.subarray(LAST_FRAME * AUDIO_CHANNELS))).toEqual([1, 2]);
  });

  it('moves A_WRITE across 2^32', () => {
    const ring = makeRing();
    emptyAt(ring, INT32_WRAP - 1);
    writeAudio(ring, makeBlock(BLOCK_FRAMES), BLOCK_FRAMES);
    expect(ring.header[A_WRITE]).toBe(BLOCK_FRAMES - 1);
  });

  it('leaves the samples past the count', () => {
    const ring = makeRing();
    writeAudio(ring, makeBlock(BLOCK_FRAMES), 1);
    expect(ring.samples[AUDIO_CHANNELS]).toBe(0);
  });

  it('writes a block that fills the ring', () => {
    const ring = makeRing();
    writeAudio(ring, makeBlock(AUDIO_CAPACITY), AUDIO_CAPACITY);
    expect(audioFill(ring.header)).toBe(AUDIO_CAPACITY);
  });

  it('rejects a count that is not a whole number', () => {
    expect(() => writeAudio(makeRing(), makeBlock(BLOCK_FRAMES), 1.5)).toThrow(RangeError);
  });

  it('rejects a negative count', () => {
    expect(() => writeAudio(makeRing(), makeBlock(BLOCK_FRAMES), -1)).toThrow(RangeError);
  });

  it('rejects more frames than the source holds', () => {
    expect(() => writeAudio(makeRing(), makeBlock(BLOCK_FRAMES), BLOCK_FRAMES + 1)).toThrow(RangeError);
  });

  it('rejects more frames than the ring has room for', () => {
    const ring = makeRing();
    ring.header[A_WRITE] = LAST_FRAME;
    expect(() => writeAudio(ring, makeBlock(BLOCK_FRAMES), 2)).toThrow(RangeError);
  });

  it('writes nothing when it rejects a block', () => {
    const ring = makeRing();
    expect(() => writeAudio(ring, makeBlock(BLOCK_FRAMES), BLOCK_FRAMES + 1)).toThrow(RangeError);
    expect([ring.header[A_WRITE], ring.samples.every((sample) => sample === 0)]).toEqual([0, true]);
  });
});

describe('audio ring silence', () => {
  it('writes 0 to every sample', () => {
    const ring = makeRing();
    writeAudio(ring, makeBlock(AUDIO_CAPACITY), AUDIO_CAPACITY);
    silenceAudio(ring);
    expect(ring.samples.every((sample) => sample === 0)).toBe(true);
  });

  it('leaves A_WRITE and A_READ', () => {
    const ring = makeRing();
    ring.header[A_WRITE] = 300;
    ring.header[A_READ] = 100;
    silenceAudio(ring);
    expect([ring.header[A_WRITE], ring.header[A_READ]]).toEqual([300, 100]);
  });
});

describe('audio target fill', () => {
  it('gives 2,400 frames for the default setting at 48,000 Hz', () => {
    expect(audioTargetFrames(AUDIO_TARGET_DEFAULT_MS, SAMPLE_RATE)).toBe(2400);
  });

  it('rounds 926.1 frames down to 926', () => {
    expect(audioTargetFrames(21, 44100)).toBe(926);
  });

  it('rounds 882.5 frames up to 883', () => {
    expect(audioTargetFrames(20, 44125)).toBe(883);
  });

  it('caps the target at 12,288 frames, the capacity less the headroom', () => {
    expect(audioTargetFrames(AUDIO_TARGET_MAX_MS, 96000)).toBe(12288);
  });

  it('accepts the least setting', () => {
    expect(audioTargetFrames(AUDIO_TARGET_MIN_MS, SAMPLE_RATE)).toBe(960);
  });

  it('accepts the greatest setting', () => {
    expect(audioTargetFrames(AUDIO_TARGET_MAX_MS, SAMPLE_RATE)).toBe(9600);
  });

  it('rejects a setting below the least', () => {
    expect(() => audioTargetFrames(AUDIO_TARGET_MIN_MS - 0.5, SAMPLE_RATE)).toThrow(RangeError);
  });

  it('rejects a setting above the greatest', () => {
    expect(() => audioTargetFrames(AUDIO_TARGET_MAX_MS + 0.5, SAMPLE_RATE)).toThrow(RangeError);
  });

  it('rejects a setting that is not a number', () => {
    expect(() => audioTargetFrames(Number.NaN, SAMPLE_RATE)).toThrow(RangeError);
  });

  it('rejects a sample rate of 0', () => {
    expect(() => audioTargetFrames(AUDIO_TARGET_DEFAULT_MS, 0)).toThrow(RangeError);
  });
});

describe('audio slice', () => {
  it('gives 96 frames at 48,000 Hz', () => {
    expect(sliceFrames(SAMPLE_RATE)).toBe(96);
  });

  it('rounds 88.2 frames down to 88', () => {
    expect(sliceFrames(44100)).toBe(88);
  });

  it('rounds 88.5 frames up to 89', () => {
    expect(sliceFrames(44250)).toBe(89);
  });
});
