// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's side of the Worker protocol (docs/designs/emulator-design.md, sections 4 and 5): it sends each command
// with a request id and settles its promise on the answer, hands frames to the presenter's source, hands the input
// block to the Worker and keeps the status block, on either path.

import {
  CTL_INPUT_WORDS,
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  createSharedBuffers,
  type ErrorCode,
  type FromWorkerMessage,
  INPUT_SEQ_STEP,
  type LogMessage,
  PROTOCOL_VERSION,
  S_INPUT_HELD,
  type SharedBuffers,
  type StateMessage,
  type ToWorkerMessage,
  type TransportMode,
  writeInput,
} from '@ncode-c64/core/protocol';
import { type FrameSource, SharedFrames, TransferFrames } from '../presenter/frames.ts';

/** The sample rate the shared audio ring is made with until the page starts its audio (section 4). */
export const DEFAULT_SAMPLE_RATE = 48_000;

/** Posts a message to the Worker, transferring the buffers and the port listed. */
export type PostToWorker = (message: ToWorkerMessage, transfer: Transfer[]) => void;

/** What a message to the Worker transfers: a buffer, or the `audioPort` of `init`. */
export type Transfer = ArrayBuffer | MessagePort;

/** What the client reports that answers no request of its own. */
export interface ClientEvents {
  /** A `state` message: the run state changed. */
  onState?(message: StateMessage): void;
  /** An `error` message without a request of this client, such as an `internal` error while the machine runs. */
  onError?(error: WorkerError): void;
  /** A `log` message. */
  onLog?(message: LogMessage): void;
}

/** The ROM images a `roms` command installs. */
export interface RomImages {
  readonly kernal: ArrayBuffer;
  readonly basic: ArrayBuffer;
  readonly chargen: ArrayBuffer;
}

/** An `error` message, as an exception with its code. */
export class WorkerError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'WorkerError';
    this.code = code;
  }
}

interface Pending {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
}

export class MachineClient {
  readonly mode: TransportMode;
  /** The frames the Worker publishes, for the presenter. */
  readonly frames: FrameSource;
  private readonly post: PostToWorker;
  private readonly events: ClientEvents;
  private readonly buffers: SharedBuffers | undefined;
  /** The shared control buffer's words on the shared path, whose input block `setInput` writes. */
  private readonly ctlWords: Int32Array | undefined;
  private readonly statusWords: Int32Array;
  private readonly transferFrames: TransferFrames | undefined;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  /** The sequence number of the `input` message posted last on the transfer path; 0 before the first. */
  private inputSeq = 0;

  constructor(mode: TransportMode, post: PostToWorker, events: ClientEvents = {}) {
    this.mode = mode;
    this.post = post;
    this.events = events;
    if (mode === 'shared') {
      const buffers = createSharedBuffers(DEFAULT_SAMPLE_RATE);
      this.buffers = buffers;
      this.ctlWords = new Int32Array(buffers.ctl);
      this.statusWords = new Int32Array(buffers.ctl, CTL_STATUS_FIRST * Int32Array.BYTES_PER_ELEMENT, CTL_STATUS_WORDS);
      this.frames = new SharedFrames(buffers.video);
    } else {
      this.statusWords = new Int32Array(CTL_STATUS_WORDS);
      const frames = new TransferFrames((buffer) => this.post({ type: 'frameReturn', buffer }, [buffer]));
      this.transferFrames = frames;
      this.frames = frames;
    }
  }

  /** Handles a message from the Worker; throws for a frame the transfer path's source refuses. */
  receive(data: unknown): void {
    const message = data as FromWorkerMessage;
    switch (message.type) {
      case 'ready':
      case 'ok':
        this.settle(message.requestId, null);
        break;
      case 'error': {
        const error = new WorkerError(message.code, message.message);
        if (message.requestId !== undefined && this.pending.has(message.requestId)) {
          this.settle(message.requestId, error);
        } else {
          this.events.onError?.(error);
        }
        break;
      }
      case 'frame':
        this.transferFrames?.receive(message);
        break;
      case 'status':
        this.statusWords.set(message.words);
        break;
      case 'state':
        this.events.onState?.(message);
        break;
      case 'log':
        this.events.onLog?.(message);
        break;
      default:
        break;
    }
  }

  /** The audio ring's buffer on the shared path, for the worklet, and undefined on the transfer path. */
  get audio(): SharedArrayBuffer | undefined {
    return this.buffers?.audio;
  }

  /**
   * Sends `init` with the compiled SID module, the shared buffers on the shared path and, where one is given,
   * `audioPort`, the Worker's end of the channel to the worklet on the transfer path, which it transfers
   * (docs/designs/emulator-design.md, section 4.6); settles on `ready`.
   */
  init(sidModule: unknown, audioPort?: MessagePort): Promise<void> {
    return this.request(
      {
        type: 'init',
        protocol: PROTOCOL_VERSION,
        mode: this.mode,
        ...(this.buffers === undefined ? {} : { buffers: this.buffers }),
        ...(audioPort === undefined ? {} : { audioPort }),
        sidModule,
        sampleRate: DEFAULT_SAMPLE_RATE,
        config: {},
      },
      audioPort === undefined ? [] : [audioPort],
    );
  }

  /** Tells the Worker whether the page's audio is on, and the AudioContext's rate (section 5). */
  audioClock(running: boolean, sampleRate: number): Promise<void> {
    return this.request({ type: 'audioClock', running, sampleRate });
  }

  /** Sets the latency setting, in milliseconds (section 5). */
  audioTarget(ms: number): Promise<void> {
    return this.request({ type: 'audioTarget', ms });
  }

  /** Installs the ROM set, transferring its three buffers. */
  setRoms(roms: RomImages): Promise<void> {
    return this.request({ type: 'roms', ...roms }, [roms.kernal, roms.basic, roms.chargen]);
  }

  power(on: boolean): Promise<void> {
    return this.request({ type: 'power', on });
  }

  run(): Promise<void> {
    return this.request({ type: 'run' });
  }

  pause(): Promise<void> {
    return this.request({ type: 'pause' });
  }

  /** Loads a `.prg` and starts it once the screen shows `READY.`, transferring its buffer. */
  loadProgram(data: ArrayBuffer, name: string): Promise<void> {
    return this.request({ type: 'loadProgram', data, name, run: true }, [data]);
  }

  /**
   * Hands the input block's sixteen words to the Worker, which latches them at the start of its next run slice: into
   * the block of the shared control buffer, under its sequence lock, on the shared path, and as an `input` message on
   * the transfer path, whose word 0 holds the sequence number the client counts, INPUT_SEQ_STEP from one message to the
   * next (docs/designs/emulator-design.md, sections 4.3 and 4.6). Returns the block's sequence number, which
   * `inputHeld` reaches once the machine has held the block. Throws a RangeError for another number of words.
   */
  setInput(words: Int32Array): number {
    if (words.length !== CTL_INPUT_WORDS) {
      throw new RangeError(`the input block has ${CTL_INPUT_WORDS} words, not ${words.length}`);
    }
    if (this.ctlWords !== undefined) {
      return writeInput(this.ctlWords, words);
    }
    this.inputSeq = (this.inputSeq + INPUT_SEQ_STEP) | 0;
    const block = words.slice();
    block[0] = this.inputSeq;
    this.post({ type: 'input', words: block }, []);
    return this.inputSeq;
  }

  /**
   * The status block's `S_INPUT_HELD`: the sequence number of the newest input block the Worker had latched before the
   * machine ran its last INPUT_HOLD_FRAMES whole frames, read from the shared control buffer on the shared path and
   * from the newest `status` message on the transfer path; 0 before the machine has held a block.
   */
  inputHeld(): number {
    const index = S_INPUT_HELD - CTL_STATUS_FIRST;
    return this.buffers === undefined ? (this.statusWords[index] as number) : Atomics.load(this.statusWords, index);
  }

  /** A copy of the status block's 64 words, word `CTL_STATUS_FIRST` first. */
  status(): Int32Array {
    const copy = new Int32Array(CTL_STATUS_WORDS);
    for (let i = 0; i < CTL_STATUS_WORDS; i++) {
      copy[i] = this.buffers === undefined ? (this.statusWords[i] as number) : Atomics.load(this.statusWords, i);
    }
    return copy;
  }

  private request(message: ToWorkerMessage, transfer: Transfer[] = []): Promise<void> {
    const requestId = this.nextId++;
    return new Promise<void>((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.post({ ...message, requestId }, transfer);
    });
  }

  private settle(requestId: number | undefined, error: Error | null): void {
    if (requestId === undefined) {
      return;
    }
    const pending = this.pending.get(requestId);
    if (pending === undefined) {
      return;
    }
    this.pending.delete(requestId);
    if (error === null) {
      pending.resolve();
    } else {
      pending.reject(error);
    }
  }
}
