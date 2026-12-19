// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The worklet's side of the audio on the transfer path (docs/designs/emulator-design.md, section 4.6, ADR-1046 and
// ADR-1049): a private ring of the shared ring's layout, in memory of the worklet's own, takes the frames of each
// `audio` message the Worker posts, for a `RingPlayer` to play, and every STATUS_QUANTA render quanta the feed makes an
// `audioStatus` that gives the emptied buffers back with the counts the Worker paces by and the ratio it shows. It
// touches nothing but its ring, so a test drives it in Node. Only the tests play it so far: the worklet's processor
// takes it up with https://github.com/NCodeGroup/c64/issues/388.

import {
  A_RATIO_PPM,
  A_READ,
  A_STATE,
  A_TARGET,
  A_UNDERRUNS,
  A_WRITE,
  AUDIO_BYTES,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  AUDIO_RUNNING,
  AUDIO_STOPPED,
  type AudioRing,
  type AudioStatusMessage,
  audioFill,
  audioRing,
  initAudio,
  writeAudio,
} from '@ncode-c64/core/protocol';

/** The render quanta between two `audioStatus` messages (section 4.6). */
export const STATUS_QUANTA = 4;

/** The bytes of a stereo frame of `Float32` samples. */
const FRAME_BYTES = AUDIO_CHANNELS * Float32Array.BYTES_PER_ELEMENT;

export class TransferFeed {
  /** The private ring, which a `RingPlayer` plays. */
  readonly ring: AudioRing;
  /** The frames of `audio` messages that found no room in the ring, modulo 2^32, which `consumed` counts. */
  private dropped = 0;
  /** The render quanta since the last `audioStatus`. */
  private quanta = 0;
  /** The buffers of the `audio` messages taken since the last `audioStatus`. */
  private emptied: ArrayBuffer[] = [];

  /** A feed whose ring names `sampleRate`, the AudioContext's rate; throws a RangeError as `initAudio` does. */
  constructor(sampleRate: number) {
    this.ring = audioRing(new ArrayBuffer(AUDIO_BYTES));
    initAudio(this.ring.header, sampleRate);
  }

  /**
   * The page's audio state and target fill in frames, which the page gives the worklet on this path: writes `A_TARGET`
   * and `A_STATE`, and where the audio turns on, lets go of the frames the ring holds by storing its `A_WRITE` to its
   * `A_READ`, so `consumed` counts them (ADR-1049, decision 5).
   */
  control(running: boolean, target: number): void {
    const header = this.ring.header;
    Atomics.store(header, A_TARGET, target);
    if (running && Atomics.load(header, A_STATE) !== AUDIO_RUNNING) {
      Atomics.store(header, A_READ, Atomics.load(header, A_WRITE));
    }
    Atomics.store(header, A_STATE, running ? AUDIO_RUNNING : AUDIO_STOPPED);
  }

  /**
   * Takes a message of the Worker: the frames of an `audio` message go into the ring, those past its room are let go
   * and counted as consumed, and its buffer goes back with the next `audioStatus`. Returns undefined, or why it refused
   * the message, which then changes nothing.
   */
  take(data: unknown): string | undefined {
    const { type, buffer, frames } = (typeof data === 'object' && data !== null ? data : {}) as {
      type?: unknown;
      buffer?: unknown;
      frames?: unknown;
    };
    if (type !== 'audio') {
      return 'a message of the Worker is an audio message';
    }
    if (!(buffer instanceof ArrayBuffer)) {
      return 'audio needs buffer as an ArrayBuffer';
    }
    const held = Math.floor(buffer.byteLength / FRAME_BYTES);
    if (typeof frames !== 'number' || !Number.isInteger(frames) || frames < 0 || frames > held) {
      return `audio needs frames as a whole number from 0 to the ${held} its buffer holds`;
    }
    const kept = Math.min(frames, AUDIO_CAPACITY - audioFill(this.ring.header));
    writeAudio(this.ring, new Float32Array(buffer, 0, frames * AUDIO_CHANNELS), kept);
    this.dropped = (this.dropped + frames - kept) >>> 0;
    this.emptied.push(buffer);
    return undefined;
  }

  /**
   * Counts a render quantum, after the player has played it, and every STATUS_QUANTA quanta returns the `audioStatus`
   * to post to the Worker: `consumed`, the frames the ring has read or let go and those it had no room for, modulo
   * 2^32; its fill; its `A_UNDERRUNS` as a count; its `A_RATIO_PPM`; and the buffers of the messages taken since the
   * last one, which the caller transfers. Returns undefined at the other quanta.
   */
  quantum(): AudioStatusMessage | undefined {
    this.quanta++;
    if (this.quanta < STATUS_QUANTA) {
      return undefined;
    }
    this.quanta = 0;
    const header = this.ring.header;
    const buffers = this.emptied;
    this.emptied = [];
    return {
      type: 'audioStatus',
      consumed: (Atomics.load(header, A_READ) + this.dropped) >>> 0,
      fill: audioFill(header),
      underruns: Atomics.load(header, A_UNDERRUNS) >>> 0,
      ratioPpm: Atomics.load(header, A_RATIO_PPM),
      buffers,
    };
  }
}
