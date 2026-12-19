// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

/** The protocol's version, sent in `init` and echoed in `ready` (docs/designs/emulator-design.md, section 5). */
export const PROTOCOL_VERSION = 1;

/** The `code` of an `error` message; a new code is a new `PROTOCOL_VERSION`. */
export const ERROR_CODES = [
  'protocol',
  'init',
  'state',
  'message',
  'rom',
  'program',
  'unsupported',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type TransportMode = 'shared' | 'transfer';

/** The three buffers of the shared path (section 4). */
export interface SharedBuffers {
  readonly ctl: SharedArrayBuffer;
  readonly audio: SharedArrayBuffer;
  readonly video: SharedArrayBuffer;
}

/** The machine's configuration; the machine builds the 6569 only so far. */
export interface MachineConfig {
  readonly model?: '6569';
}

interface Command {
  readonly requestId?: number;
}

export interface InitMessage extends Command {
  readonly type: 'init';
  readonly protocol: number;
  readonly mode: TransportMode;
  readonly buffers?: SharedBuffers;
  readonly audioPort?: unknown;
  readonly sidModule?: unknown;
  readonly sampleRate?: number;
  readonly config?: MachineConfig;
}
export interface ConfigureMessage extends Command {
  readonly type: 'configure';
  readonly config: MachineConfig;
}
/** `profile` is for the page; the Worker does not read it. */
export interface RomsMessage extends Command {
  readonly type: 'roms';
  readonly kernal: ArrayBuffer;
  readonly basic: ArrayBuffer;
  readonly chargen: ArrayBuffer;
  readonly dos1541?: ArrayBuffer;
  readonly profile?: string;
}
export interface PowerMessage extends Command {
  readonly type: 'power';
  readonly on: boolean;
}
export interface LoadProgramMessage extends Command {
  readonly type: 'loadProgram';
  readonly data: ArrayBuffer | Uint8Array;
  readonly name: string;
  readonly run: boolean;
}
export interface InputMessage extends Command {
  readonly type: 'input';
  readonly words: Int32Array;
}
export interface FrameReturnMessage extends Command {
  readonly type: 'frameReturn';
  readonly buffer: ArrayBuffer;
}
/**
 * Whether the page's audio is on, which the page says while its AudioContext runs and the machine's run state is
 * running (ADR-1049), and the AudioContext's rate in hertz, a positive whole number, which both states carry.
 */
export interface AudioClockMessage extends Command {
  readonly type: 'audioClock';
  readonly running: boolean;
  readonly sampleRate: number;
}
/** The latency setting in milliseconds, from `AUDIO_TARGET_MIN_MS` to `AUDIO_TARGET_MAX_MS`. */
export interface AudioTargetMessage extends Command {
  readonly type: 'audioTarget';
  readonly ms: number;
}
/** The commands with no field this story reads: `reset`, `run`, `pause`, `shutdown` and the ones that answer `unsupported`. */
export interface OtherMessage extends Command {
  readonly type:
    | 'reset'
    | 'run'
    | 'pause'
    | 'shutdown'
    | 'detach'
    | 'snapshot'
    | 'rewind'
    | 'mediaRead'
    | 'tape'
    | 'restore'
    | 'attach'
    | 'typeText';
  readonly [field: string]: unknown;
}
export type ToWorkerMessage =
  | InitMessage
  | ConfigureMessage
  | RomsMessage
  | PowerMessage
  | LoadProgramMessage
  | InputMessage
  | FrameReturnMessage
  | AudioClockMessage
  | AudioTargetMessage
  | OtherMessage;

export interface ReadyMessage {
  readonly type: 'ready';
  readonly requestId?: number;
  readonly protocol: number;
  readonly coreVersion: string;
  readonly mode: TransportMode;
}
export interface OkMessage {
  readonly type: 'ok';
  readonly requestId?: number;
}
export interface ErrorMessage {
  readonly type: 'error';
  readonly requestId?: number;
  readonly code: ErrorCode;
  readonly message: string;
}
export interface StateMessage {
  readonly type: 'state';
  readonly runState: number;
  readonly reason?: string;
  readonly pc?: number;
}
export interface FrameMessage {
  readonly type: 'frame';
  readonly buffer: ArrayBuffer;
  readonly width: number;
  readonly height: number;
  readonly frameNumber: number;
  readonly model: number;
}
export interface StatusMessage {
  readonly type: 'status';
  readonly words: Int32Array;
}
export interface DebugExitMessage {
  readonly type: 'debugExit';
  readonly code: number;
  readonly cycle: number;
}
export interface LogMessage {
  readonly type: 'log';
  readonly level: 'debug' | 'info' | 'warn' | 'error';
  readonly message: string;
}
export type FromWorkerMessage =
  | ReadyMessage
  | OkMessage
  | ErrorMessage
  | StateMessage
  | FrameMessage
  | StatusMessage
  | DebugExitMessage
  | LogMessage;

/** Worker to AudioWorklet on the transfer path: `frames` stereo frames of interleaved `Float32` samples in `buffer`. */
export interface AudioMessage {
  readonly type: 'audio';
  readonly buffer: ArrayBuffer;
  readonly frames: number;
}
/**
 * AudioWorklet to Worker on the transfer path, every fourth render quantum: `consumed`, the frames of `audio` messages
 * the worklet has taken in and no longer holds, modulo 2^32; `fill`, the frames it holds; `underruns`, the render
 * quanta that found too few frames; `ratioPpm`, where the worklet gives it, its resampling ratio's offset from 1 in
 * parts per million, its `A_RATIO_PPM`; and `buffers`, the emptied buffers of `audio` messages, transferred back.
 */
export interface AudioStatusMessage {
  readonly type: 'audioStatus';
  readonly consumed: number;
  readonly fill: number;
  readonly underruns: number;
  readonly ratioPpm?: number;
  readonly buffers: readonly ArrayBuffer[];
}
