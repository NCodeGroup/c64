// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { AUDIO_CHANNELS, TRANSFER_AUDIO_FRAMES, TRANSFER_AUDIO_POOL } from '../protocol/layout.ts';
import type { AudioMessage } from '../protocol/messages.ts';
import { SID_HELD_FRAMES } from '../sid/sid.ts';

/** The bytes of an `audio` message's buffer: TRANSFER_AUDIO_FRAMES stereo frames of `Float32` samples. */
export const TRANSFER_AUDIO_BYTES = TRANSFER_AUDIO_FRAMES * AUDIO_CHANNELS * Float32Array.BYTES_PER_ELEMENT;

/** The counts of an `audioStatus` are whole numbers below 2^32. */
const COUNT_LIMIT = 2 ** 32;

function isCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < COUNT_LIMIT;
}

/** Whether `value` is a whole number that an Int32 holds, as `A_RATIO_PPM` is. */
function isInt32(value: unknown): boolean {
  return typeof value === 'number' && (value | 0) === value;
}

/**
 * The Worker's side of the audio on the transfer path (docs/designs/emulator-design.md, section 4.6, and ADR-1046): it
 * holds the frames it is given and posts them in `audio` messages of TRANSFER_AUDIO_FRAMES frames, each in a buffer of
 * a pool of TRANSFER_AUDIO_POOL, and takes the worklet's `audioStatus`, which gives the buffers back.
 */
export class TransferAudio {
  /** The frames posted, modulo 2^32. */
  sent = 0;
  /** The `consumed` of the last `audioStatus`. */
  consumed = 0;
  /** The `underruns` of the last `audioStatus`. */
  underruns = 0;
  /** The `ratioPpm` of the last `audioStatus` that gave one, and 0 before any did. */
  ratioPpm = 0;
  /** The frames given and not posted yet. */
  held = 0;
  /** The `audioStatus` messages taken: one whose buffer it refused counts, one it refused as a whole does not. */
  reports = 0;
  private readonly post: (message: AudioMessage, transfer: ArrayBuffer[]) => void;
  private readonly pool: ArrayBuffer[] = [];
  private readonly store = new Float32Array((TRANSFER_AUDIO_FRAMES + SID_HELD_FRAMES) * AUDIO_CHANNELS);

  constructor(post: (message: AudioMessage, transfer: ArrayBuffer[]) => void) {
    this.post = post;
    for (let i = 0; i < TRANSFER_AUDIO_POOL; i++) {
      this.pool.push(new ArrayBuffer(TRANSFER_AUDIO_BYTES));
    }
  }

  /** The buffers of the pool that no message holds. */
  get free(): number {
    return this.pool.length;
  }

  /** The frames the worklet has not given up, by the last `audioStatus` and the posts since, and the frames held. */
  get fill(): number {
    return ((this.sent - this.consumed) >>> 0) + this.held;
  }

  /**
   * Holds the first `frames` frames of `source` after those it holds, then posts each whole message a free buffer
   * takes. Throws a RangeError, and holds nothing, for a count that is not a whole number from 0 to the frames `source`
   * holds, or that is more than the frames it has room for.
   */
  write(source: Float32Array, frames: number): void {
    const held = Math.floor(source.length / AUDIO_CHANNELS);
    const room = this.store.length / AUDIO_CHANNELS - this.held;
    if (!Number.isInteger(frames) || frames < 0 || frames > held || frames > room) {
      throw new RangeError(`the count ${frames} is not a whole number of frames from 0 to ${Math.min(held, room)}`);
    }
    this.store.set(source.subarray(0, frames * AUDIO_CHANNELS), this.held * AUDIO_CHANNELS);
    this.held += frames;
    this.flush();
  }

  /** Drops the frames it holds, which no message has carried yet. */
  clear(): void {
    this.held = 0;
  }

  /**
   * Takes a message of the worklet: an `audioStatus` counts in `reports`, sets `consumed`, `underruns` and, where it
   * gives one, `ratioPpm`, and gives each buffer back, and the frames held then go out in the buffers that are free.
   * Returns undefined, or why it refused the message, which then changes nothing, or one of its buffers, which stays
   * out of the pool while the message still counts.
   */
  take(data: unknown): string | undefined {
    const { type, consumed, underruns, ratioPpm, buffers } = (
      typeof data === 'object' && data !== null ? data : {}
    ) as {
      type?: unknown;
      consumed?: unknown;
      underruns?: unknown;
      ratioPpm?: unknown;
      buffers?: unknown;
    };
    if (type !== 'audioStatus') {
      return 'a message of the worklet is an audioStatus';
    }
    if (!isCount(consumed) || !isCount(underruns)) {
      return 'audioStatus needs consumed and underruns as whole numbers from 0 to 2^32 - 1';
    }
    if (ratioPpm !== undefined && !isInt32(ratioPpm)) {
      return 'audioStatus needs ratioPpm, where it gives one, as a whole number that an Int32 holds';
    }
    if (!Array.isArray(buffers)) {
      return 'audioStatus needs buffers as an array';
    }
    this.reports++;
    this.consumed = consumed as number;
    this.underruns = underruns as number;
    if (ratioPpm !== undefined) {
      this.ratioPpm = ratioPpm as number;
    }
    let refused: string | undefined;
    for (const buffer of buffers) {
      if (this.fits(buffer)) {
        this.pool.push(buffer as ArrayBuffer);
      } else {
        refused = 'audioStatus gave back a buffer that the pool cannot take';
      }
    }
    this.flush();
    return refused;
  }

  /** Whether the pool takes a buffer of TRANSFER_AUDIO_BYTES bytes that it lacks, while it has room. */
  private fits(buffer: unknown): boolean {
    return (
      buffer instanceof ArrayBuffer &&
      buffer.byteLength === TRANSFER_AUDIO_BYTES &&
      this.pool.length < TRANSFER_AUDIO_POOL &&
      !this.pool.includes(buffer)
    );
  }

  /** Posts the frames held in whole messages, oldest first, while the pool has a buffer. */
  private flush(): void {
    const samples = TRANSFER_AUDIO_FRAMES * AUDIO_CHANNELS;
    while (this.held >= TRANSFER_AUDIO_FRAMES && this.pool.length > 0) {
      const buffer = this.pool.pop() as ArrayBuffer;
      new Float32Array(buffer).set(this.store.subarray(0, samples));
      this.store.copyWithin(0, samples, this.held * AUDIO_CHANNELS);
      this.held -= TRANSFER_AUDIO_FRAMES;
      this.sent = (this.sent + TRANSFER_AUDIO_FRAMES) >>> 0;
      this.post({ type: 'audio', buffer, frames: TRANSFER_AUDIO_FRAMES }, [buffer]);
    }
  }
}
