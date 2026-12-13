// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// A host for the Worker's protocol tests: the page's side of a message channel, with the buffers and a log of every
// message the Worker posts. The loopback transport serves the shell on the test thread over a MessageChannel.

import { MessageChannel, type MessagePort } from 'node:worker_threads';
import {
  AUDIO_BYTES,
  CTL_BYTES,
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  SH_FRAME,
  SH_HEIGHT,
  SH_MODEL,
  SH_WIDTH,
  VIDEO_BYTES,
  VIDEO_INITIAL_FRONT,
  VIDEO_PIXELS_OFFSET,
} from '../../packages/core/src/protocol/layout.ts';
import type {
  FromWorkerMessage,
  ReadyMessage,
  SharedBuffers,
  TransportMode,
} from '../../packages/core/src/protocol/messages.ts';
import { PROTOCOL_VERSION } from '../../packages/core/src/protocol/messages.ts';
import { slotHeaderIndex, slotPixelsOffset, takeSlot } from '../../packages/core/src/protocol/video.ts';
import { serveWorker, type WorkerPort, type WorkerShell } from '../../packages/core/src/worker/shell.ts';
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
}

const POLL_MS = 2;
const SETTLE_MS = 20;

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
  private readonly port: MessagePort;
  private readonly otherPort: MessagePort | undefined;
  private readonly consumed = new Set<number>();
  private readonly consumedFrames = new Set<number>();
  private front = VIDEO_INITIAL_FRONT;

  private constructor(options: HostOptions) {
    this.mode = options.mode;
    this.transport = options.transport ?? 'loopback';
    if (this.transport === 'thread') {
      throw new Error('thread transport: step 17');
    }
    this.buffers =
      this.mode === 'shared'
        ? {
            ctl: new SharedArrayBuffer(CTL_BYTES),
            audio: new SharedArrayBuffer(AUDIO_BYTES),
            video: new SharedArrayBuffer(VIDEO_BYTES),
          }
        : undefined;
    const channel = new MessageChannel();
    const { port1, port2 } = channel;
    port1.on('message', (message: FromWorkerMessage) => {
      this.messages.push(message);
    });
    port1.on('close', () => {
      this.closed = true;
    });
    const machine = options.machine;
    this.shell = serveWorker(
      port2 as unknown as WorkerPort,
      options.timers === undefined && machine === undefined
        ? {}
        : {
            ...(options.timers === undefined ? {} : { timers: options.timers }),
            ...(machine === undefined ? {} : { createMachine: () => machine }),
          },
    );
    this.port = port1;
    this.otherPort = port2;
  }

  static async start(options: HostOptions): Promise<Host> {
    return new Host(options);
  }

  post(message: object, transfer?: ArrayBuffer[]): void {
    this.port.postMessage(message, transfer ?? []);
  }

  async waitFor<T extends FromWorkerMessage>(
    type: T['type'],
    where?: (message: T) => boolean,
    timeoutMs = 2000,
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
      sampleRate: 48000,
      config: {},
      ...overrides,
    });
    return this.waitFor<ReadyMessage>('ready');
  }

  settle(): Promise<void> {
    return sleep(SETTLE_MS);
  }

  status(): Int32Array {
    if (this.buffers !== undefined) {
      return new Int32Array(this.buffers.ctl, CTL_STATUS_FIRST * 4, CTL_STATUS_WORDS).slice();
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
      const header = new Int32Array(this.buffers.video, 0, VIDEO_PIXELS_OFFSET / 4);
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

  async close(): Promise<void> {
    this.port.close();
    this.otherPort?.close();
    this.shell?.dispose();
  }
}
