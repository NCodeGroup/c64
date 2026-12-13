// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The Worker's logic, apart from the scope it runs in: it takes a port, timers and a machine, so tests drive it on the
// test thread with fakes (docs/designs/emulator-design.md, section 5).

import { CORE_VERSION } from '../index.ts';
import {
  AUDIO_BYTES,
  C_MAGIC,
  C_VERSION,
  CTL_BYTES,
  CTL_LAYOUT_VERSION,
  CTL_MAGIC,
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  PACER_TIMER,
  PATH_SHARED,
  PATH_TRANSFER,
  RUN_OFF,
  S_MODEL,
  S_PACER,
  S_PATH,
  S_RUN_STATE,
  STATUS_INTERVAL_MS,
  VIDEO_BYTES,
} from '../protocol/layout.ts';
import type { ErrorCode, FromWorkerMessage, TransportMode } from '../protocol/messages.ts';
import { PROTOCOL_VERSION } from '../protocol/messages.ts';
import { createC64ShellMachine, type ShellMachine } from './machine.ts';
import { systemTimers, type Timers } from './pacer.ts';
import { StatusBlock } from './status.ts';

/** The side of a message channel the shell talks to: a browser worker scope or a worker thread's parent port. */
export interface WorkerPort {
  postMessage(message: unknown, transfer?: ArrayBuffer[]): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  close?(): void;
}

export interface ShellOptions {
  timers?: Timers;
  createMachine?: () => ShellMachine;
}

/** The command types whose stories are not built: they answer `unsupported` once the Worker is initialised. */
const UNSUPPORTED_TYPES: ReadonlySet<string> = new Set([
  'configure',
  'audioClock',
  'audioTarget',
  'attach',
  'detach',
  'typeText',
  'tape',
  'snapshot',
  'restore',
  'rewind',
  'mediaRead',
]);

/** The command types a later step serves; until then they answer `unsupported` too. */
const PENDING_TYPES: ReadonlySet<string> = new Set([
  'roms',
  'power',
  'reset',
  'run',
  'pause',
  'loadProgram',
  'input',
  'frameReturn',
]);

class ShellError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

type Fields = Record<string, unknown>;

export class WorkerShell {
  private readonly port: WorkerPort;
  private readonly timers: Timers;
  private readonly createMachine: () => ShellMachine;
  private mode: TransportMode | undefined;
  private machine: ShellMachine | undefined;
  private status: StatusBlock | undefined;
  private statusTimer: unknown;
  private disposed = false;

  constructor(port: WorkerPort, options: ShellOptions = {}) {
    this.port = port;
    this.timers = options.timers ?? systemTimers();
    this.createMachine = options.createMachine ?? createC64ShellMachine;
    port.onmessage = (event) => this.handle(event.data);
  }

  dispose(): void {
    this.disposed = true;
    this.stopStatusTimer();
    this.port.onmessage = null;
  }

  private post(message: FromWorkerMessage, transfer?: ArrayBuffer[]): void {
    this.port.postMessage(message, transfer);
  }

  private handle(data: unknown): void {
    let requestId: number | undefined;
    try {
      if (typeof data !== 'object' || data === null || typeof (data as Fields).type !== 'string') {
        throw new ShellError('message', 'a message is an object with a string type');
      }
      const message = data as Fields & { type: string };
      const id = message.requestId;
      if (id !== undefined) {
        if (typeof id !== 'number' || !Number.isSafeInteger(id)) {
          throw new ShellError('message', 'requestId is a safe integer');
        }
        requestId = id;
      }
      this.dispatch(message, requestId);
    } catch (error) {
      const code: ErrorCode = error instanceof ShellError ? error.code : 'message';
      const text = error instanceof Error ? error.message : String(error);
      this.post(
        requestId === undefined
          ? { type: 'error', code, message: text }
          : { type: 'error', requestId, code, message: text },
      );
    }
  }

  private dispatch(message: Fields & { type: string }, requestId: number | undefined): void {
    const type = message.type;
    if (this.mode === undefined) {
      if (type !== 'init') {
        throw new ShellError('state', 'send init first');
      }
      this.init(message, requestId);
      return;
    }
    if (type === 'init') {
      throw new ShellError('state', 'the Worker is initialised already');
    }
    if (type === 'shutdown') {
      this.stopStatusTimer();
      this.ok(requestId);
      this.port.close?.();
      this.dispose();
      return;
    }
    if (UNSUPPORTED_TYPES.has(type) || PENDING_TYPES.has(type)) {
      throw new ShellError('unsupported', `${type} is not served yet`);
    }
    throw new ShellError('message', `unknown message type ${type}`);
  }

  private ok(requestId: number | undefined): void {
    if (requestId !== undefined) {
      this.post({ type: 'ok', requestId });
    }
  }

  private init(message: Fields, requestId: number | undefined): void {
    if (message.protocol !== PROTOCOL_VERSION) {
      throw new ShellError(
        'protocol',
        `the Worker speaks protocol ${PROTOCOL_VERSION}, the page sent ${String(message.protocol)}`,
      );
    }
    const mode = message.mode;
    if (mode !== 'shared' && mode !== 'transfer') {
      throw new ShellError('message', 'mode is shared or transfer');
    }
    const config = message.config as { model?: unknown } | undefined;
    if (config?.model !== undefined && config.model !== '6569') {
      throw new ShellError('unsupported', `the machine builds the 6569 only, not ${String(config.model)}`);
    }
    let ctl: SharedArrayBuffer | undefined;
    if (mode === 'shared') {
      const buffers = message.buffers as Fields | undefined;
      const need: [string, number][] = [
        ['ctl', CTL_BYTES],
        ['audio', AUDIO_BYTES],
        ['video', VIDEO_BYTES],
      ];
      for (const [name, bytes] of need) {
        const buffer = buffers?.[name];
        if (!(buffer instanceof SharedArrayBuffer) || buffer.byteLength < bytes) {
          throw new ShellError('init', `buffers.${name} must be a SharedArrayBuffer of at least ${bytes} bytes`);
        }
      }
      ctl = buffers?.ctl as SharedArrayBuffer;
    }
    const machine = this.createMachine();
    this.machine = machine;
    let status: StatusBlock;
    if (ctl !== undefined) {
      const words = new Int32Array(ctl);
      Atomics.store(words, C_MAGIC, CTL_MAGIC);
      Atomics.store(words, C_VERSION, CTL_LAYOUT_VERSION);
      status = new StatusBlock(new Int32Array(ctl, CTL_STATUS_FIRST * 4, CTL_STATUS_WORDS));
    } else {
      status = new StatusBlock(new Int32Array(CTL_STATUS_WORDS));
    }
    this.status = status;
    this.mode = mode;
    status.set(S_PATH, mode === 'shared' ? PATH_SHARED : PATH_TRANSFER);
    status.set(S_PACER, PACER_TIMER);
    status.set(S_MODEL, this.machine.model);
    status.set(S_RUN_STATE, RUN_OFF);
    this.armStatusTimer();
    this.post(
      requestId === undefined
        ? { type: 'ready', protocol: PROTOCOL_VERSION, coreVersion: CORE_VERSION, mode }
        : { type: 'ready', requestId, protocol: PROTOCOL_VERSION, coreVersion: CORE_VERSION, mode },
    );
  }

  private armStatusTimer(): void {
    this.statusTimer = this.timers.setTimeout(() => {
      this.statusTimer = undefined;
      if (this.disposed) {
        return;
      }
      this.statusTick();
      this.armStatusTimer();
    }, STATUS_INTERVAL_MS);
  }

  private stopStatusTimer(): void {
    if (this.statusTimer !== undefined) {
      this.timers.clearTimeout(this.statusTimer);
      this.statusTimer = undefined;
    }
  }

  private statusTick(): void {
    if (this.mode === 'transfer' && this.status !== undefined) {
      this.post({ type: 'status', words: this.status.snapshot() });
    }
  }
}

/** Starts a shell on a port. */
export function serveWorker(port: WorkerPort, options?: ShellOptions): WorkerShell {
  return new WorkerShell(port, options);
}
