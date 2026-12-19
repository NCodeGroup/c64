// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page's side of the audio (docs/designs/emulator-design.md, sections 4.6, 5 and 7, and ADR-1049): the audio is on
// while the AudioContext runs and the machine runs, and each change of that goes to the Worker as `audioClock` and to
// the worklet as its state and its target fill, the Worker first where the audio turns on, so the worklet reads the
// ring only once the Worker has cleared it, and the worklet first where it turns off. It also holds the messages the
// page and the worklet's processor exchange, and touches no browser object, so a test drives it in Node;
// packages/web/src/audio/start.ts builds the browser's objects around it.

import {
  A_SAMPLE_RATE,
  A_STATE,
  A_TARGET,
  AUDIO_RUNNING,
  AUDIO_STOPPED,
  AUDIO_TARGET_MAX_MS,
  AUDIO_TARGET_MIN_MS,
  audioTargetFrames,
  MS_PER_SECOND,
  TRANSFER_AUDIO_FRAMES,
} from '@ncode-c64/core/protocol';

/** The name the worklet's processor registers under. */
export const PROCESSOR_NAME = 'c64-audio';

/** The step of the page's latency setting, in milliseconds. */
export const LATENCY_STEP_MS = 10;

/** The `audio` messages whose time the transfer path's latency setting is at least. */
export const TRANSFER_LEAST_MESSAGES = 2;

/** What the page gives the processor: the audio ring's buffer on the shared path, and nothing on the transfer path. */
export interface ProcessorOptions {
  readonly audio?: SharedArrayBuffer;
}

/** The page's message that hands the processor its end of the channel to the Worker, on the transfer path. */
export interface WorkletPort {
  readonly type: 'port';
  readonly port: MessagePort;
}

/** The page's message that gives the processor the audio's state and its target fill, on the transfer path. */
export interface WorkletState {
  readonly type: 'state';
  readonly running: boolean;
  readonly target: number;
}

/** The messages the page sends the processor over the worklet node's port. */
export type WorkletMessage = WorkletPort | WorkletState;

/** What the output asks of the machine's client. */
export interface AudioCommands {
  audioClock(running: boolean, sampleRate: number): Promise<void>;
  audioTarget(ms: number): Promise<void>;
}

/** Gives the worklet its state and its target fill, in frames. */
export type WorkletLink = (running: boolean, target: number) => void;

/** The link of the shared path: the words of the ring's header that the main thread writes (section 4.1). */
export function sharedLink(header: Int32Array, sampleRate: number): WorkletLink {
  return (running, target) => {
    Atomics.store(header, A_SAMPLE_RATE, sampleRate);
    Atomics.store(header, A_TARGET, target);
    Atomics.store(header, A_STATE, running ? AUDIO_RUNNING : AUDIO_STOPPED);
  };
}

/** The link of the transfer path: a `state` message to the worklet's processor. */
export function transferLink(post: (message: WorkletState) => void): WorkletLink {
  return (running, target) => post({ type: 'state', running, target });
}

/**
 * The latency setting the page uses for `ms`: a whole number of milliseconds from AUDIO_TARGET_MIN_MS to
 * AUDIO_TARGET_MAX_MS, and on the transfer path, where `transfer` says so, at least the time of
 * TRANSFER_LEAST_MESSAGES `audio` messages at `sampleRate`, rounded up, since the Worker posts whole messages only. A
 * value that is no number gives the least setting.
 */
export function latencyMs(ms: number, sampleRate: number, transfer: boolean): number {
  const messages = Math.ceil((TRANSFER_LEAST_MESSAGES * TRANSFER_AUDIO_FRAMES * MS_PER_SECOND) / sampleRate);
  const least = transfer ? Math.min(AUDIO_TARGET_MAX_MS, Math.max(AUDIO_TARGET_MIN_MS, messages)) : AUDIO_TARGET_MIN_MS;
  return Number.isFinite(ms) ? Math.min(AUDIO_TARGET_MAX_MS, Math.max(least, Math.round(ms))) : least;
}

export class AudioOutput {
  private readonly commands: AudioCommands;
  private readonly link: WorkletLink;
  private readonly sampleRate: number;
  private readonly transfer: boolean;
  private readonly fail: (error: unknown) => void;
  private ms: number;
  private contextRuns = false;
  private machineRuns = false;
  /** Whether the Worker and the worklet were last told that the audio is on, and the setting they were told. */
  private on = false;
  private told = 0;
  /** A change is on its way to them. */
  private busy = false;

  /**
   * An output at `sampleRate` with the latency setting `ms`, on the transfer path where `transfer` says so; `fail`
   * takes the error of a command the Worker refused.
   */
  constructor(
    commands: AudioCommands,
    link: WorkletLink,
    sampleRate: number,
    transfer: boolean,
    ms: number,
    fail: (error: unknown) => void,
  ) {
    this.commands = commands;
    this.link = link;
    this.sampleRate = sampleRate;
    this.transfer = transfer;
    this.fail = fail;
    this.ms = latencyMs(ms, sampleRate, transfer);
  }

  /** The latency setting in use, in milliseconds. */
  get latency(): number {
    return this.ms;
  }

  /** Whether the AudioContext runs. */
  setContextRunning(running: boolean): void {
    this.contextRuns = running;
    void this.apply();
  }

  /** Whether the machine's run state is running. */
  setMachineRunning(running: boolean): void {
    this.machineRuns = running;
    void this.apply();
  }

  /** Sets the latency setting, which the Worker and the worklet take at once while the audio is on. */
  setLatency(ms: number): void {
    this.ms = latencyMs(ms, this.sampleRate, this.transfer);
    void this.apply();
  }

  /**
   * Tells the Worker and the worklet each change of the audio's state and of the latency setting, one after the other,
   * until none is left; a command the Worker refuses goes to `fail` and ends the telling until the next change.
   */
  private async apply(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    try {
      for (;;) {
        const wanted = this.contextRuns && this.machineRuns;
        const ms = this.ms;
        const target = audioTargetFrames(ms, this.sampleRate);
        if (this.on && !wanted) {
          this.on = false;
          this.link(false, target);
          await this.commands.audioClock(false, this.sampleRate);
        } else if (wanted && (!this.on || this.told !== ms)) {
          await this.commands.audioTarget(ms);
          if (!this.on) {
            await this.commands.audioClock(true, this.sampleRate);
          }
          this.told = ms;
          this.on = true;
          this.link(true, target);
        } else {
          break;
        }
      }
    } catch (error) {
      this.fail(error);
    } finally {
      this.busy = false;
    }
  }
}
