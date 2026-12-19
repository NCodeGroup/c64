// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// A stand-in for the AudioWorklet of the shared path, for the shell's tests: it consumes the audio ring one render
// quantum at a time on the fake clock, as often as its sample rate says, and keeps the samples it read. It takes the
// place of the fake timers' wait, so the time moves on, and the quanta with it, while the shell waits for a quantum. It
// renders only inside that wait and in `catchUp`, and the shell waits only in an iteration that ends with the fill at
// its gate (`audioTick` in packages/core/src/worker/shell.ts): time a test moves on while the shell runs its slices,
// such as from the machine's run hook, `FakeMachine.onRun`, for a machine slower than real time, renders no quantum
// until the next wait, which then renders at once every quantum that fell due. A test that needs the device to play
// while the machine runs calls `catchUp` from that hook too.

import { type AudioRing, audioFill, audioRing } from '../../packages/core/src/protocol/audio.ts';
import {
  A_READ,
  A_UNDERRUNS,
  A_WAKE,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  MS_PER_SECOND,
} from '../../packages/core/src/protocol/layout.ts';
import type { FakeTimers, WaitResult } from './fake-timers.ts';

/** The frames of a render quantum. */
export const QUANTUM_FRAMES = 128;

const FRAME_MASK = AUDIO_CAPACITY - 1;

export class SimWorklet {
  /** The left sample of every frame consumed, oldest first. */
  readonly left: number[] = [];
  /** The right sample of every frame consumed, oldest first. */
  readonly right: number[] = [];
  /** The fill each wait found when it began, oldest first. */
  readonly fills: number[] = [];
  /** While true the device renders no quantum: nothing is consumed and `A_WAKE` stays. */
  stalled = false;
  private readonly ring: AudioRing;
  private readonly timers: FakeTimers;
  private readonly quantumMs: number;
  /** The time of the next render quantum. */
  private next: number;

  constructor(audio: SharedArrayBuffer, timers: FakeTimers, sampleRate: number) {
    this.ring = audioRing(audio);
    this.timers = timers;
    this.quantumMs = (QUANTUM_FRAMES * MS_PER_SECOND) / sampleRate;
    this.next = timers.time + this.quantumMs;
    timers.onWait = (_header, _index, value, ms) => this.wait(value, ms);
  }

  /** The quanta that found fewer frames than a quantum's. */
  get underruns(): number {
    return Atomics.load(this.ring.header, A_UNDERRUNS);
  }

  /** Renders each quantum due by now, as the device did while the time moved on without a wait. */
  catchUp(): void {
    while (this.next <= this.timers.time) {
      this.render();
      this.next += this.quantumMs;
    }
  }

  /**
   * As `Atomics.wait` on `A_WAKE`: returns 'not-equal' at once where the word is not `value`, 'ok' at the next quantum
   * that moves it within `ms`, and 'timed-out' after `ms` where none does.
   */
  private wait(value: number, ms: number): WaitResult {
    const { header } = this.ring;
    this.fills.push(audioFill(header));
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

  /**
   * One render quantum: consumes up to QUANTUM_FRAMES frames, the samples first and then `A_READ`, and wakes the
   * waiter.
   */
  private render(): void {
    if (this.stalled) {
      return;
    }
    const { header, samples } = this.ring;
    const read = Atomics.load(header, A_READ);
    const frames = Math.min(audioFill(header), QUANTUM_FRAMES);
    for (let i = 0; i < frames; i++) {
      const at = ((read + i) & FRAME_MASK) * AUDIO_CHANNELS;
      this.left.push(samples[at] as number);
      this.right.push(samples[at + 1] as number);
    }
    if (frames < QUANTUM_FRAMES) {
      Atomics.add(header, A_UNDERRUNS, 1);
    }
    Atomics.store(header, A_READ, (read + frames) | 0);
    Atomics.add(header, A_WAKE, 1);
  }
}
