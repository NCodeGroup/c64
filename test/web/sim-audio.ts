// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Sound devices on the fake clock, for the tests of the worklet's player against the Worker's shell: each renders
// quanta of QUANTUM_FRAMES frames through a `RingPlayer`, `burst` of them at a time, as often as its own rate says,
// which can differ from the rate the AudioContext names, as a sound card's clock does, and keeps what it played. The
// shared device takes the place of the fake timers' wait, as test/worker/sim-worklet.ts does; the transfer device is
// the `audioPort` of init, plays the private ring of a `TransferFeed` and renders on a timer of the fake timers, as
// test/worker/sim-transfer-worklet.ts does.

import { type AudioRing, audioRing } from '../../packages/core/src/protocol/audio.ts';
import { A_RATIO_PPM, A_WAKE, MS_PER_SECOND } from '../../packages/core/src/protocol/layout.ts';
import type { WorkerPort } from '../../packages/core/src/worker/shell.ts';
import { RingPlayer, SHARED_REST_FRAMES, TRANSFER_REST_FRAMES } from '../../packages/web/src/audio/player.ts';
import { TransferFeed } from '../../packages/web/src/audio/transfer-feed.ts';
import type { FakeTimers, WaitResult } from '../worker/fake-timers.ts';

/** The frames of a render quantum. */
export const QUANTUM_FRAMES = 128;

/** What every device keeps of the quanta it rendered. */
export abstract class SimDevice {
  /** The left and the right sample of every frame played, oldest first. */
  readonly left: number[] = [];
  readonly right: number[] = [];
  /** `A_RATIO_PPM` after each quantum, oldest first. */
  readonly ratios: number[] = [];
  protected readonly timers: FakeTimers;
  /** The time of the next burst. */
  protected next: number;
  private readonly burst: number;
  private readonly burstMs: number;
  private readonly outLeft = new Float32Array(QUANTUM_FRAMES);
  private readonly outRight = new Float32Array(QUANTUM_FRAMES);

  /** A device that renders `burst` quanta at a time and `deviceRate` frames a second. */
  constructor(timers: FakeTimers, deviceRate: number, burst: number) {
    this.timers = timers;
    this.burst = burst;
    this.burstMs = (burst * QUANTUM_FRAMES * MS_PER_SECOND) / deviceRate;
    this.next = timers.time + this.burstMs;
  }

  /** The ring the device's player reads. */
  abstract readonly ring: AudioRing;
  protected abstract readonly player: RingPlayer;

  /** Renders each burst due by now, as the device did while the time moved on. */
  catchUp(): void {
    while (this.next <= this.timers.time) {
      for (let i = 0; i < this.burst; i++) {
        this.render();
      }
      this.next += this.burstMs;
    }
  }

  /** One render quantum. */
  protected render(): void {
    this.player.process(this.outLeft, this.outRight);
    this.left.push(...this.outLeft);
    this.right.push(...this.outRight);
    this.ratios.push(Atomics.load(this.ring.header, A_RATIO_PPM));
  }
}

/** The device of the shared path, on the ring of `audio`. */
export class SharedDevice extends SimDevice {
  readonly ring: AudioRing;
  protected readonly player: RingPlayer;

  constructor(audio: SharedArrayBuffer, timers: FakeTimers, deviceRate: number, burst = 1) {
    super(timers, deviceRate, burst);
    this.ring = audioRing(audio);
    this.player = new RingPlayer(this.ring, SHARED_REST_FRAMES);
    timers.onWait = (_header, _index, value, ms) => this.wait(value, ms);
  }

  /**
   * As `Atomics.wait` on `A_WAKE`, with the bursts due moving the time on: returns 'not-equal' at once where the word
   * is not `value`, 'ok' at the next burst that moves it within `ms`, and 'timed-out' after `ms` where none does.
   */
  private wait(value: number, ms: number): WaitResult {
    const { header } = this.ring;
    this.catchUp();
    if (Atomics.load(header, A_WAKE) !== value) return 'not-equal';
    const end = this.timers.time + ms;
    while (this.next <= end) {
      this.timers.time = this.next;
      this.catchUp();
      if (Atomics.load(header, A_WAKE) !== value) return 'ok';
    }
    this.timers.time = end;
    return 'timed-out';
  }
}

/**
 * The device of the transfer path, which the shell holds as the `audioPort` of init: it takes each `audio` message the
 * shell posts into the private ring of its `TransferFeed`, and after each quantum it renders on its timer hands the
 * shell the feed's `audioStatus`, every STATUS_QUANTA quanta.
 */
export class TransferDevice extends SimDevice implements WorkerPort {
  /** The shell's handler of the messages this device posts to it. */
  onmessage: ((event: { readonly data: unknown }) => void) | null = null;
  readonly feed: TransferFeed;
  readonly ring: AudioRing;
  protected readonly player: RingPlayer;

  /** A device that renders `burst` quanta at a time, `deviceRate` frames a second, for a context at `sampleRate`. */
  constructor(timers: FakeTimers, sampleRate: number, deviceRate: number, burst = 1) {
    super(timers, deviceRate, burst);
    this.feed = new TransferFeed(sampleRate);
    this.ring = this.feed.ring;
    this.player = new RingPlayer(this.ring, TRANSFER_REST_FRAMES);
    this.arm();
  }

  /** Takes a message the shell posts into the feed; throws where the feed refuses it, which no test expects. */
  postMessage(message: unknown): void {
    const refused = this.feed.take(message);
    if (refused !== undefined) {
      throw new Error(refused);
    }
  }

  /** One render quantum, then the feed's count of it, which hands the shell its `audioStatus` when it gives one. */
  protected override render(): void {
    super.render();
    const status = this.feed.quantum();
    if (status !== undefined) {
      this.onmessage?.({ data: status });
    }
  }

  /** Arms the timer of the next burst, which renders each burst due and arms the next. */
  private arm(): void {
    this.timers.setTimeout(() => {
      this.catchUp();
      this.arm();
    }, this.next - this.timers.time);
  }
}
