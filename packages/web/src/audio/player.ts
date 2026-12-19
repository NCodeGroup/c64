// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The worklet's reader of an audio ring (docs/designs/emulator-design.md, sections 4.1 and 7, and ADR-1049): each
// render quantum it reads the ring through a 4-point Hermite resampler whose step its drift control sets, plays
// silence where the ring runs out and counts that quantum, and publishes its ratio and its wake. It reads a ring of
// either path, at the resting fill its offset gives, and touches nothing but the ring, so a test drives it in Node.
// Only the tests play it so far: the shared path's worklet takes it up with
// https://github.com/NCodeGroup/c64/issues/388 and the transfer path's, for its private ring, with
// https://github.com/NCodeGroup/c64/issues/387.

import {
  A_RATIO_PPM,
  A_READ,
  A_SAMPLE_RATE,
  A_STATE,
  A_TARGET,
  A_UNDERRUNS,
  A_WAKE,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  AUDIO_RUNNING,
  type AudioRing,
  audioFill,
  sliceFrames,
} from '@ncode-c64/core/protocol';

/** The drift control's gain: the ratio's offset from 1 for each unit of the smoothed error (section 7). */
export const DRIFT_GAIN = 0.01;
/** The most the ratio moves from 1, either way. */
export const DRIFT_LIMIT = 0.005;
/** The render quanta over which the error is smoothed. */
export const DRIFT_SMOOTHING = 64;
/** The render quanta of a window whose highest fill the drift control reads. */
export const PEAK_QUANTA = 16;
/**
 * Where the highest fill rests against the Worker's gate, the target fill and a slice, in frames: on the shared path
 * the Worker tops the ring up to the gate in blocks of 128 frames, so the fill before a quantum is from the gate to 127
 * frames above it; on the transfer path it holds up to 511 frames back for a whole message, so the fill after a message
 * is from 383 frames below the gate to 128 above it. Each offset is the middle of its range.
 */
export const SHARED_REST_FRAMES = 64;
export const TRANSFER_REST_FRAMES = -128;

/** The frames past the read position that one output frame reads. */
const TAPS_AHEAD = 3;
const FRAME_MASK = AUDIO_CAPACITY - 1;
const PPM = 1_000_000;

/** The fill at which the highest fill rests, for a target fill and a rate: the Worker's gate and `offset`. */
export function restFrames(target: number, sampleRate: number, offset: number): number {
  return target + sliceFrames(sampleRate) + offset;
}

/** The 4-point, third-order Hermite interpolation between `y1` and `y2` at `t`, from 0 to 1 (Catmull-Rom). */
export function hermite(y0: number, y1: number, y2: number, y3: number, t: number): number {
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + y1;
}

export class RingPlayer {
  private readonly header: Int32Array;
  private readonly samples: Float32Array;
  private readonly restOffset: number;
  /** `A_STATE` was running at the last quantum. */
  private started = false;
  /** The ring held enough to play at the last quantum; false while it fills after a start or an underrun. */
  private playing = false;
  /** The ring has played since the start, so a quantum that finds too few frames is an underrun. */
  private primed = false;
  /** The read position's fraction of a frame, from 0 to 1. */
  private phase = 0;
  /** The smoothed error `f`. */
  private error = 0;
  private ratio = 1;
  /** The frame before the read position, left and right. */
  private beforeLeft = 0;
  private beforeRight = 0;
  /** The highest fill of this window so far and of the window before it, and this window's quanta. */
  private high = 0;
  private peak = 0;
  private quanta = 0;

  /** A player of `ring` whose fill rests `restOffset` frames from the Worker's gate. */
  constructor(ring: AudioRing, restOffset: number) {
    this.header = ring.header;
    this.samples = ring.samples;
    this.restOffset = restOffset;
  }

  /** Renders one quantum into `left` and `right`, which have the same length. */
  process(left: Float32Array, right: Float32Array): void {
    const header = this.header;
    const target = Atomics.load(header, A_TARGET);
    if (Atomics.load(header, A_STATE) !== AUDIO_RUNNING || target <= 0) {
      left.fill(0);
      right.fill(0);
      this.started = false;
      Atomics.store(header, A_RATIO_PPM, 0);
      return;
    }
    if (!this.started) {
      this.started = true;
      this.playing = false;
      this.primed = false;
      this.phase = 0;
      this.error = 0;
      this.ratio = 1;
      this.beforeLeft = 0;
      this.beforeRight = 0;
    }
    const rest = restFrames(target, Atomics.load(header, A_SAMPLE_RATE), this.restOffset);
    const fill = audioFill(header);
    const level = fill - this.phase;
    if (!this.playing && 2 * fill >= rest) {
      this.playing = true;
      this.primed = true;
      this.high = level;
      this.peak = level;
      this.quanta = 0;
    }
    let done = 0;
    if (this.playing) {
      this.high = Math.max(this.high, level);
      const measured = Math.max(this.high, this.peak);
      this.quanta++;
      if (this.quanta === PEAK_QUANTA) {
        this.peak = this.high;
        this.high = 0;
        this.quanta = 0;
      }
      this.error += ((measured - rest) / target - this.error) / DRIFT_SMOOTHING;
      this.ratio = 1 + Math.min(DRIFT_LIMIT, Math.max(-DRIFT_LIMIT, DRIFT_GAIN * this.error));
      done = this.read(left, right, fill);
      this.playing = done === left.length;
    }
    if (done < left.length) {
      left.fill(0, done);
      right.fill(0, done);
      if (this.primed) {
        Atomics.add(header, A_UNDERRUNS, 1);
      }
    }
    Atomics.store(header, A_RATIO_PPM, Math.round((this.ratio - 1) * PPM));
    Atomics.add(header, A_WAKE, 1);
    Atomics.notify(header, A_WAKE);
  }

  /** Resamples frames of the ring's `fill` into the outputs while it holds the taps, and returns the frames made. */
  private read(left: Float32Array, right: Float32Array, fill: number): number {
    const samples = this.samples;
    const read = Atomics.load(this.header, A_READ);
    const ratio = this.ratio;
    let phase = this.phase;
    let taken = 0;
    let done = 0;
    while (done < left.length && fill - taken >= TAPS_AHEAD) {
      const a = ((read + taken) & FRAME_MASK) * AUDIO_CHANNELS;
      const b = ((read + taken + 1) & FRAME_MASK) * AUDIO_CHANNELS;
      const c = ((read + taken + 2) & FRAME_MASK) * AUDIO_CHANNELS;
      left[done] = hermite(this.beforeLeft, samples[a] as number, samples[b] as number, samples[c] as number, phase);
      right[done] = hermite(
        this.beforeRight,
        samples[a + 1] as number,
        samples[b + 1] as number,
        samples[c + 1] as number,
        phase,
      );
      done++;
      phase += ratio;
      while (phase >= 1) {
        phase -= 1;
        const before = ((read + taken) & FRAME_MASK) * AUDIO_CHANNELS;
        this.beforeLeft = samples[before] as number;
        this.beforeRight = samples[before + 1] as number;
        taken++;
      }
    }
    this.phase = phase;
    Atomics.store(this.header, A_READ, (read + taken) | 0);
    return done;
  }
}
