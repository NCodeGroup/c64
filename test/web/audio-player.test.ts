// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The worklet's ring player on a ring the test fills: what it plays while the page's audio is stopped, while the ring
// fills and while it plays, an underrun, the drift control's ratio and its limits, and the wrap of the ring.

import { beforeEach, describe, expect, it } from 'vitest';
import { type AudioRing, audioFill, audioRing, initAudio, writeAudio } from '../../packages/core/src/protocol/audio.ts';
import {
  A_RATIO_PPM,
  A_READ,
  A_STATE,
  A_TARGET,
  A_UNDERRUNS,
  A_WAKE,
  A_WRITE,
  AUDIO_BYTES,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  AUDIO_RUNNING,
  AUDIO_STOPPED,
} from '../../packages/core/src/protocol/layout.ts';
import {
  hermite,
  PEAK_QUANTA,
  RingPlayer,
  restFrames,
  SHARED_REST_FRAMES,
  TRANSFER_REST_FRAMES,
} from '../../packages/web/src/audio/player.ts';

const SAMPLE_RATE = 48_000;
const QUANTUM = 128;
/** A target fill of 50 ms, the fill it rests at on the shared path, and the fill from which the ring plays. */
const TARGET = 2400;
const REST = 2560;
const PRIMED = 1280;
/** A small target, so that the ring's capacity holds many times it. */
const SMALL_TARGET = 1000;
const SMALL_REST = 1160;
/** The ratio after one quantum whose fill is a target above the rest: 0.01 / 64, in parts per million. */
const ONE_TARGET_PPM = 156;
const LIMIT_PPM = 5000;
/** The quanta after which a fill far from the rest has moved the ratio to its limit. */
const TO_THE_LIMIT = 100;
/** A target whose rest the ring plays within one window of the drift control: its rest, quanta and frames left. */
const LOW_TARGET = 400;
const LOW_REST = 560;
const LOW_QUANTA = 4;
const LOW_LEFT = 48;
const ZEROS = Array.from({ length: QUANTUM }, () => 0);

describe('hermite', () => {
  it('gives the second point at 0', () => {
    expect(hermite(5, 7, 2, 9, 0)).toBe(7);
  });

  it('gives the third point at 1', () => {
    expect(hermite(5, 7, 2, 9, 1)).toBe(2);
  });

  it('keeps a line a line', () => {
    expect(hermite(10, 11, 12, 13, 0.25)).toBe(11.25);
  });

  it('gives the cubic through four points of a parabola', () => {
    expect(hermite(1, 0, 1, 4, 0.5)).toBe(0.25);
  });
});

describe('restFrames', () => {
  it('rests 64 frames above the target and a slice on the shared path', () => {
    expect(restFrames(TARGET, SAMPLE_RATE, SHARED_REST_FRAMES)).toBe(REST);
  });

  it('rests 128 frames below the target and a slice on the transfer path', () => {
    expect(restFrames(TARGET, SAMPLE_RATE, TRANSFER_REST_FRAMES)).toBe(2368);
  });

  it('takes the slice from the sample rate', () => {
    expect(restFrames(TARGET, 44_100, SHARED_REST_FRAMES)).toBe(2552);
  });
});

describe('the ring player', () => {
  let ring: AudioRing;
  let player: RingPlayer;
  let left: Float32Array;
  let right: Float32Array;
  /** The number of the last frame written. */
  let written: number;

  const at = (word: number): number => Atomics.load(ring.header, word);

  /** Writes `frames` frames numbered on from the last, n on the left and -n on the right. */
  const write = (frames: number): void => {
    const source = new Float32Array(frames * AUDIO_CHANNELS);
    for (let i = 0; i < frames; i++) {
      written++;
      source[i * AUDIO_CHANNELS] = written;
      source[i * AUDIO_CHANNELS + 1] = -written;
    }
    writeAudio(ring, source, frames);
  };

  /** Tops the ring up to `fill` frames where it holds fewer. */
  const fillTo = (fill: number): void => write(Math.max(0, fill - audioFill(ring.header)));

  const quantum = (): void => player.process(left, right);

  /** Renders `count` quanta with the ring topped up to `fill` before each. */
  const quantaAt = (fill: number, count: number): void => {
    for (let i = 0; i < count; i++) {
      fillTo(fill);
      quantum();
    }
  };

  const numbered = (first: number, count: number, sign = 1): number[] =>
    Array.from({ length: count }, (_, i) => sign * (first + i));

  const start = (target = TARGET): void => {
    Atomics.store(ring.header, A_TARGET, target);
    Atomics.store(ring.header, A_STATE, AUDIO_RUNNING);
  };

  beforeEach(() => {
    ring = audioRing(new SharedArrayBuffer(AUDIO_BYTES));
    initAudio(ring.header, SAMPLE_RATE);
    player = new RingPlayer(ring, SHARED_REST_FRAMES);
    left = new Float32Array(QUANTUM).fill(9);
    right = new Float32Array(QUANTUM).fill(9);
    written = 0;
  });

  describe('while the audio is stopped', () => {
    beforeEach(() => {
      Atomics.store(ring.header, A_TARGET, TARGET);
      write(REST);
      quantum();
    });

    it('plays silence on the left', () => {
      expect([...left]).toEqual(ZEROS);
    });

    it('plays silence on the right', () => {
      expect([...right]).toEqual(ZEROS);
    });

    it('leaves the frames in the ring', () => {
      expect(at(A_READ)).toBe(0);
    });

    it('leaves A_WAKE', () => {
      expect(at(A_WAKE)).toBe(0);
    });
  });

  describe('while A_TARGET is 0', () => {
    beforeEach(() => {
      Atomics.store(ring.header, A_STATE, AUDIO_RUNNING);
      write(REST);
      quantum();
    });

    it('plays silence', () => {
      expect([...left]).toEqual(ZEROS);
    });

    it('leaves the frames in the ring', () => {
      expect(at(A_READ)).toBe(0);
    });
  });

  describe('while the ring fills after a start', () => {
    beforeEach(() => {
      start();
      write(PRIMED - 1);
      quantum();
    });

    it('plays silence', () => {
      expect([...left]).toEqual(ZEROS);
    });

    it('leaves the frames in the ring', () => {
      expect(at(A_READ)).toBe(0);
    });

    it('counts no underrun', () => {
      expect(at(A_UNDERRUNS)).toBe(0);
    });

    it('moves A_WAKE on', () => {
      expect(at(A_WAKE)).toBe(1);
    });
  });

  describe('with the fill at its rest', () => {
    beforeEach(() => {
      start();
      write(REST);
      quantum();
    });

    it('plays the frames as they are on the left', () => {
      expect([...left]).toEqual(numbered(1, QUANTUM));
    });

    it('plays the frames as they are on the right', () => {
      expect([...right]).toEqual(numbered(1, QUANTUM, -1));
    });

    it('moves A_READ on by the frames played', () => {
      expect(at(A_READ)).toBe(QUANTUM);
    });

    it('holds the ratio at 1', () => {
      expect(at(A_RATIO_PPM)).toBe(0);
    });

    it('moves A_WAKE on', () => {
      expect(at(A_WAKE)).toBe(1);
    });

    it('plays on from the frame it stopped at', () => {
      quantum();
      expect([...left]).toEqual(numbered(QUANTUM + 1, QUANTUM));
    });
  });

  it('plays from half the rest', () => {
    start();
    write(PRIMED);
    quantum();
    expect(left[0]).toBe(1);
  });

  it('plays faster with the fill above its rest', () => {
    start();
    write(REST + TARGET);
    quantum();
    expect(at(A_RATIO_PPM)).toBe(ONE_TARGET_PPM);
  });

  it('plays slower with the fill below its rest', () => {
    start();
    write(REST - TARGET / 2);
    quantum();
    expect(at(A_RATIO_PPM)).toBe(-ONE_TARGET_PPM / 2);
  });

  it('reads between the frames once the ratio is not 1', () => {
    start();
    write(REST + TARGET);
    quantum();
    expect(left[1]).toBeCloseTo(1 + 1 + ONE_TARGET_PPM / 1e6, 5);
  });

  it('holds the ratio at 0.5% above 1 however full the ring is', () => {
    start(SMALL_TARGET);
    quantaAt(AUDIO_CAPACITY - QUANTUM, TO_THE_LIMIT);
    expect(at(A_RATIO_PPM)).toBe(LIMIT_PPM);
  });

  it('holds the ratio at 0.5% below 1 however empty the ring is', () => {
    start(SMALL_TARGET);
    quantaAt(SMALL_REST / 2, 1);
    quantaAt(2 * QUANTUM, 4 * TO_THE_LIMIT);
    expect(at(A_RATIO_PPM)).toBe(-LIMIT_PPM);
  });

  it('reads the highest fill of the quanta of a burst', () => {
    start();
    write(REST);
    for (let i = 0; i < PEAK_QUANTA - 1; i++) {
      quantum();
    }
    expect(at(A_RATIO_PPM)).toBe(0);
  });

  it('reads the highest fill of the window before', () => {
    start();
    write(REST);
    quantum();
    quantaAt(REST - 4 * QUANTUM, 2 * PEAK_QUANTA - 2);
    expect(at(A_RATIO_PPM)).toBe(0);
  });

  it('forgets a fill two windows old', () => {
    start();
    write(REST);
    quantum();
    quantaAt(REST - 4 * QUANTUM, 2 * PEAK_QUANTA);
    expect(at(A_RATIO_PPM)).toBeLessThan(0);
  });

  describe('where the ring runs out', () => {
    beforeEach(() => {
      start(LOW_TARGET);
      write(LOW_REST);
      for (let i = 0; i < LOW_QUANTA; i++) {
        quantum();
      }
      quantum();
    });

    it('plays the frames it has, less the two the resampler reads ahead', () => {
      expect([...left.subarray(0, LOW_LEFT - 2)]).toEqual(numbered(LOW_QUANTA * QUANTUM + 1, LOW_LEFT - 2));
    });

    it('plays silence for the frames it lacks', () => {
      expect([...left.subarray(LOW_LEFT - 2)]).toEqual(ZEROS.slice(LOW_LEFT - 2));
    });

    it('counts the quantum in A_UNDERRUNS', () => {
      expect(at(A_UNDERRUNS)).toBe(1);
    });

    it('counts each quantum of silence while the ring fills again', () => {
      quantum();
      expect(at(A_UNDERRUNS)).toBe(2);
    });

    it('plays silence until the ring holds half its rest again', () => {
      write(LOW_REST / 2 - 3);
      quantum();
      expect([...left]).toEqual(ZEROS);
    });

    it('plays on from the frame it stopped at once the ring holds half its rest', () => {
      write(LOW_REST / 2 - 2);
      quantum();
      expect(left[0]).toBe(LOW_REST - 1);
    });
  });

  describe('after a stop and a start', () => {
    beforeEach(() => {
      start();
      write(REST + TARGET);
      quantum();
      Atomics.store(ring.header, A_STATE, AUDIO_STOPPED);
      quantum();
    });

    /** Starts the audio with the ring holding its rest, as after the Worker has topped it up. */
    const restart = (): void => {
      Atomics.store(ring.header, A_READ, (at(A_WRITE) - REST) | 0);
      Atomics.store(ring.header, A_STATE, AUDIO_RUNNING);
    };

    it('shows a ratio of 1 while stopped', () => {
      expect(at(A_RATIO_PPM)).toBe(0);
    });

    it('starts with no error', () => {
      restart();
      quantum();
      expect(at(A_RATIO_PPM)).toBe(0);
    });

    it('starts on a whole frame', () => {
      restart();
      quantum();
      expect(Number.isInteger(left[0])).toBe(true);
    });
  });

  it('reads across the end of the ring', () => {
    Atomics.store(ring.header, A_WRITE, AUDIO_CAPACITY - QUANTUM / 2);
    Atomics.store(ring.header, A_READ, AUDIO_CAPACITY - QUANTUM / 2);
    start();
    write(REST);
    quantum();
    expect([...left]).toEqual(numbered(1, QUANTUM));
  });

  it("rests at the transfer path's fill with its offset", () => {
    player = new RingPlayer(ring, TRANSFER_REST_FRAMES);
    start();
    write(restFrames(TARGET, SAMPLE_RATE, TRANSFER_REST_FRAMES));
    quantum();
    expect(at(A_RATIO_PPM)).toBe(0);
  });
});
