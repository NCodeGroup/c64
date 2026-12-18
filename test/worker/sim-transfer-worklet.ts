// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// A stand-in for the AudioWorklet of the transfer path, for the shell's tests: the shell holds it as the `audioPort` of
// init, which the harness's `deliver` hands over. It takes the frames of each `audio` message into a queue of its own as
// the message arrives, renders a quantum of them each time its sample rate says on the fake clock, through a timer of
// the fake timers, and every STATUS_QUANTA quanta answers with an `audioStatus` that gives the emptied buffers back.

import { AUDIO_CHANNELS, MS_PER_SECOND } from '../../packages/core/src/protocol/layout.ts';
import type { AudioMessage, AudioStatusMessage } from '../../packages/core/src/protocol/messages.ts';
import type { WorkerPort } from '../../packages/core/src/worker/shell.ts';
import type { FakeTimers } from './fake-timers.ts';
import { QUANTUM_FRAMES } from './sim-worklet.ts';

/** The render quanta between two `audioStatus` messages (docs/designs/emulator-design.md, section 4.6). */
export const STATUS_QUANTA = 4;

export class SimTransferWorklet implements WorkerPort {
  /** The shell's handler of the messages this worklet posts to it. */
  onmessage: ((event: { readonly data: unknown }) => void) | null = null;
  /** The left sample of every frame received, oldest first. */
  readonly received: number[] = [];
  /** The left sample of every frame rendered, oldest first. */
  readonly left: number[] = [];
  /** The right sample of every frame rendered, oldest first. */
  readonly right: number[] = [];
  /** While true the device renders no quantum: nothing is consumed and nothing is reported. */
  stalled = false;
  /** While true the worklet keeps the buffers it empties, so the Worker's pool runs dry. */
  keepBuffers = false;
  /** Set once the shell has closed the port. */
  closed = false;
  /** The frames rendered, modulo 2^32, which each `audioStatus` reports as `consumed`. */
  consumed = 0;
  /** The quanta that found fewer frames than a quantum's. */
  underruns = 0;
  private readonly timers: FakeTimers;
  private readonly quantumMs: number;
  private readonly queue: number[] = [];
  private readonly emptied: ArrayBuffer[] = [];
  private quanta = 0;
  /** The time of the next render quantum. */
  private next: number;

  constructor(timers: FakeTimers, sampleRate: number) {
    this.timers = timers;
    this.quantumMs = (QUANTUM_FRAMES * MS_PER_SECOND) / sampleRate;
    this.next = timers.time + this.quantumMs;
    this.arm();
  }

  /** The frames the queue holds. */
  get fill(): number {
    return this.queue.length / AUDIO_CHANNELS;
  }

  /** Takes an `audio` message's frames into the queue, and its buffer as an emptied one. */
  postMessage(message: unknown): void {
    const { buffer, frames } = message as AudioMessage;
    const samples = new Float32Array(buffer, 0, frames * AUDIO_CHANNELS);
    for (let i = 0; i < frames; i++) this.received.push(samples[i * AUDIO_CHANNELS] as number);
    this.queue.push(...samples);
    this.emptied.push(buffer);
  }

  close(): void {
    this.closed = true;
  }

  /** Renders each quantum due by now, as the device did while the time moved on without a timer. */
  catchUp(): void {
    while (this.next <= this.timers.time) {
      this.render();
      this.next += this.quantumMs;
    }
  }

  /** Arms the timer of the next quantum, which renders each one due and arms the next. */
  private arm(): void {
    this.timers.setTimeout(() => {
      this.catchUp();
      this.arm();
    }, this.next - this.timers.time);
  }

  /** One render quantum: consumes up to QUANTUM_FRAMES frames, and every STATUS_QUANTA quanta reports. */
  private render(): void {
    if (this.stalled) {
      return;
    }
    const frames = Math.min(this.fill, QUANTUM_FRAMES);
    const samples = this.queue.splice(0, frames * AUDIO_CHANNELS);
    for (let i = 0; i < frames; i++) {
      this.left.push(samples[i * AUDIO_CHANNELS] as number);
      this.right.push(samples[i * AUDIO_CHANNELS + 1] as number);
    }
    this.consumed = (this.consumed + frames) >>> 0;
    if (frames < QUANTUM_FRAMES) {
      this.underruns++;
    }
    this.quanta++;
    if (this.quanta % STATUS_QUANTA === 0) {
      this.report();
    }
  }

  /** Posts an `audioStatus` to the shell, with the emptied buffers unless it keeps them. */
  report(): void {
    const status: AudioStatusMessage = {
      type: 'audioStatus',
      consumed: this.consumed,
      fill: this.fill,
      underruns: this.underruns,
      buffers: this.keepBuffers ? [] : this.emptied.splice(0),
    };
    this.onmessage?.({ data: status });
  }
}
