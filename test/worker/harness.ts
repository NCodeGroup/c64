// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// A host for the Worker's protocol tests: the page's side of a message channel, with the buffers and a log of every
// message the Worker posts. The loopback transport serves the shell on the test thread over a MessageChannel.

import { MessageChannel, type MessagePort, Worker } from 'node:worker_threads';
import { createSharedBuffers } from '../../packages/core/src/protocol/buffers.ts';
import {
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  SH_FRAME,
  SH_HEIGHT,
  SH_MODEL,
  SH_WIDTH,
  VIDEO_INITIAL_FRONT,
  VIDEO_PIXELS_OFFSET,
} from '../../packages/core/src/protocol/layout.ts';
import type {
  ErrorMessage,
  FromWorkerMessage,
  ReadyMessage,
  SharedBuffers,
  TransportMode,
} from '../../packages/core/src/protocol/messages.ts';
import { PROTOCOL_VERSION } from '../../packages/core/src/protocol/messages.ts';
import { slotHeaderIndex, slotPixelsOffset, takeSlot } from '../../packages/core/src/protocol/video.ts';
import {
  type ShellOptions,
  type SidFactory,
  serveWorker,
  type WorkerPort,
  type WorkerShell,
} from '../../packages/core/src/worker/shell.ts';
import type { FakeMachine } from './fake-machine.ts';
import type { FakeTimers } from './fake-timers.ts';

export const MODES: readonly TransportMode[] = ['shared', 'transfer'];

export type Transport = 'loopback' | 'thread';

export interface FrameCopy {
  frameNumber: number;
  width: number;
  height: number;
  model: number;
  pixels: Uint8Array;
  /** The slot's header words, as the shared path publishes them; empty on the transfer path. */
  header: Int32Array;
}

export interface HostOptions {
  mode: TransportMode;
  transport?: Transport;
  timers?: FakeTimers;
  machine?: FakeMachine;
  /** The shell's hook that makes the SID module's instance; the loopback transport only. */
  createSid?: SidFactory | undefined;
}

const POLL_MS = 2;
const PROBE_FIRST_ID = 0x40000000;
const THREAD_EXIT_MS = 2000;
/**
 * Room for each message a worker thread posts, the first of them after the thread starts and loads the Worker's
 * modules, while a full run loads the machine. A conservative bound, not a measurement: see the test-timeout
 * convention in AGENTS.md.
 */
const THREAD_WAIT_MS = 10_000;
/**
 * Room for each message the shell posts over the loopback transport's MessageChannel, where it serves the Worker's
 * protocol on the test thread, while a full run loads the machine. A conservative bound, not a measurement: see the
 * test-timeout convention in AGENTS.md.
 */
const LOOPBACK_WAIT_MS = 2000;
const SAMPLE_RATE = 48000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class Host {
  readonly mode: TransportMode;
  readonly transport: Transport;
  readonly buffers: SharedBuffers | undefined;
  readonly messages: FromWorkerMessage[] = [];
  readonly shell: WorkerShell | undefined;
  closed = false;
  private readonly port: MessagePort | undefined;
  private readonly worker: Worker | undefined;
  private readonly otherPort: MessagePort | undefined;
  private readonly consumed = new Set<number>();
  private probeId = PROBE_FIRST_ID;
  private readonly consumedFrames = new Set<number>();
  private front = VIDEO_INITIAL_FRONT;

  private constructor(options: HostOptions) {
    this.mode = options.mode;
    this.transport = options.transport ?? 'loopback';
    this.buffers = this.mode === 'shared' ? createSharedBuffers(SAMPLE_RATE) : undefined;
    if (this.transport === 'thread') {
      const worker = new Worker(new URL('../../packages/web/src/worker.ts', import.meta.url));
      worker.on('message', (message: FromWorkerMessage) => {
        this.messages.push(message);
      });
      worker.on('exit', () => {
        this.closed = true;
      });
      this.worker = worker;
      return;
    }
    const channel = new MessageChannel();
    const { port1, port2 } = channel;
    port1.on('message', (message: FromWorkerMessage) => {
      this.messages.push(message);
    });
    port1.on('close', () => {
      this.closed = true;
    });
    const machine = options.machine;
    const shellOptions: ShellOptions = {};
    if (options.timers !== undefined) shellOptions.timers = options.timers;
    if (machine !== undefined) shellOptions.createMachine = () => machine;
    if (options.createSid !== undefined) shellOptions.createSid = options.createSid;
    this.shell = serveWorker(port2 as unknown as WorkerPort, shellOptions);
    this.port = port1;
    this.otherPort = port2;
  }

  static async start(options: HostOptions): Promise<Host> {
    return new Host(options);
  }

  post(message: object, transfer?: ArrayBuffer[]): void {
    if (this.worker !== undefined) {
      this.worker.postMessage(message, transfer ?? []);
      return;
    }
    this.port?.postMessage(message, transfer ?? []);
  }

  /**
   * Returns the oldest message of `type` that `where` accepts and that no earlier wait took, polling until one arrives
   * and failing at the deadline. That message can be one the Worker posted before the command a test just sent: the
   * power-on posts a `state` message with `RUN_PAUSED`, which stays unread while a test waits only for `RUN_RUNNING`
   * after its `run`, so a wait for `RUN_PAUSED` after a later `pause` returns the power-on's message at once, before
   * the Worker has handled the `pause`. To wait until the Worker has handled every message posted so far, use `settle`.
   */
  async waitFor<T extends FromWorkerMessage>(
    type: T['type'],
    where?: (message: T) => boolean,
    timeoutMs = this.transport === 'thread' ? THREAD_WAIT_MS : LOOPBACK_WAIT_MS,
  ): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      for (let i = 0; i < this.messages.length; i++) {
        const message = this.messages[i] as FromWorkerMessage;
        if (this.consumed.has(i) || message.type !== type || (where !== undefined && !where(message as T))) {
          continue;
        }
        this.consumed.add(i);
        return message as T;
      }
      if (Date.now() >= deadline) {
        throw new Error(`no ${type} message arrived within ${timeoutMs} ms`);
      }
      await sleep(POLL_MS);
    }
  }

  async init(overrides: object = {}): Promise<ReadyMessage> {
    this.post({
      type: 'init',
      protocol: PROTOCOL_VERSION,
      mode: this.mode,
      buffers: this.buffers,
      sampleRate: SAMPLE_RATE,
      config: {},
      ...overrides,
    });
    return this.waitFor<ReadyMessage>('ready');
  }

  /** Waits until the Worker has handled every message posted before this call: it answers a probe in order. */
  async settle(): Promise<void> {
    const requestId = this.probeId++;
    this.post({ type: 'settle-probe', requestId });
    await this.waitFor<ErrorMessage>('error', (message) => message.requestId === requestId);
  }

  /**
   * Hands `message` to the shell of the loopback transport at once, with no structured clone, for a message that holds
   * what a clone cannot carry, such as the simulated worklet as the `audioPort` of `init`. It reaches the shell before
   * any message posted earlier that the shell has not handled yet.
   */
  deliver(message: object): void {
    const port = this.otherPort as unknown as WorkerPort | undefined;
    if (port === undefined) {
      throw new Error('deliver needs the loopback transport');
    }
    port.onmessage?.({ data: message });
  }

  /** Waits until the port has closed, failing at the deadline. */
  async waitClosed(timeoutMs = 5000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!this.closed) {
      if (Date.now() >= deadline) {
        throw new Error(`the port did not close within ${timeoutMs} ms`);
      }
      await sleep(POLL_MS);
    }
  }

  status(): Int32Array {
    if (this.buffers !== undefined) {
      return new Int32Array(
        this.buffers.ctl,
        CTL_STATUS_FIRST * Int32Array.BYTES_PER_ELEMENT,
        CTL_STATUS_WORDS,
      ).slice();
    }
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const message = this.messages[i] as FromWorkerMessage;
      if (message.type === 'status') {
        return message.words;
      }
    }
    return new Int32Array(CTL_STATUS_WORDS);
  }

  /** The newest frame published since the last call, or undefined; the transfer path takes the next one and returns it. */
  takeFrame(): FrameCopy | undefined {
    if (this.buffers !== undefined) {
      const header = new Int32Array(this.buffers.video, 0, VIDEO_PIXELS_OFFSET / Int32Array.BYTES_PER_ELEMENT);
      const slot = takeSlot(header, this.front);
      if (slot === this.front) {
        return undefined;
      }
      this.front = slot;
      const words = (word: number) => header[slotHeaderIndex(slot, word)] as number;
      return {
        frameNumber: words(SH_FRAME),
        width: words(SH_WIDTH),
        height: words(SH_HEIGHT),
        model: words(SH_MODEL),
        pixels: new Uint8Array(this.buffers.video, slotPixelsOffset(slot), words(SH_WIDTH) * words(SH_HEIGHT)).slice(),
        header: header.slice(),
      };
    }
    for (let i = 0; i < this.messages.length; i++) {
      const message = this.messages[i] as FromWorkerMessage;
      if (message.type !== 'frame' || this.consumedFrames.has(i)) {
        continue;
      }
      this.consumedFrames.add(i);
      const copy: FrameCopy = {
        frameNumber: message.frameNumber,
        width: message.width,
        height: message.height,
        model: message.model,
        pixels: new Uint8Array(message.buffer, 0, message.width * message.height).slice(),
        header: new Int32Array(0),
      };
      this.post({ type: 'frameReturn', buffer: message.buffer }, [message.buffer]);
      return copy;
    }
    return undefined;
  }

  /** Polls until a frame arrives; for a worker thread, whose frames come on their own time. */
  async waitFrame(timeoutMs = 10000): Promise<FrameCopy> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      await this.settle();
      const frame = this.takeFrame();
      if (frame !== undefined) {
        return frame;
      }
      if (Date.now() >= deadline) {
        throw new Error(`no frame arrived within ${timeoutMs} ms`);
      }
    }
  }

  async close(): Promise<void> {
    if (this.worker !== undefined) {
      if (!this.closed) {
        this.post({ type: 'shutdown' });
        const deadline = Date.now() + THREAD_EXIT_MS;
        while (!this.closed && Date.now() < deadline) {
          await sleep(POLL_MS);
        }
        await this.worker.terminate();
      }
      return;
    }
    this.port?.close();
    this.otherPort?.close();
    this.shell?.dispose();
  }
}
