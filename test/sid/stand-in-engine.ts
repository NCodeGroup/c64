// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import {
  SID_LOG_ENTRY_BYTES,
  SID_LOG_REGISTER,
  SID_LOG_SID,
  SID_LOG_STAMP,
  SID_LOG_VALUE,
  type SidEngine,
} from '../../packages/core/src/sid/engine.ts';
import { SIDW_CLOCK, SIDW_SID_SIZE, SIDW_SIDS } from '../../packages/core/src/state/layout.ts';

/** Where the stand-in keeps the module's write log in its memory. */
export const STAND_IN_LOG = 4096;
/** Where the stand-in keeps the module's output frames in its memory. */
export const STAND_IN_OUT = 65536;
/** Where the stand-in keeps the module's state region in its memory. */
export const STAND_IN_STATE = 393216;
/** The bytes of the state region for one SID: its header, then the SID's part. */
export const STAND_IN_ONE_SID = SIDW_SIDS - SIDW_CLOCK + SIDW_SID_SIZE;

const MEMORY_BYTES = 8 * 65536;

/** One `sid_run` the stand-in saw: its cycles, and each log entry as `[stamp, sid, register, value]`. */
export interface StandInRun {
  readonly cycles: number;
  readonly writes: readonly (readonly number[])[];
}

/** Stands in for the SID module in the unit tests: records each call and writes numbered frames. */
export class StandInEngine implements SidEngine {
  readonly memory = { buffer: new ArrayBuffer(MEMORY_BYTES) };
  readonly calls: (string | number)[][] = [];
  readonly runs: StandInRun[] = [];
  readonly reads: number[][] = [];
  initAnswer = 0;
  rateAnswer = 0;
  modelAnswer = 0;
  panAnswer = 0;
  readAnswer = 0x5a;
  saveAnswer = STAND_IN_ONE_SID;
  loadAnswer = 0;
  runAnswer: number | undefined;
  cyclesPerFrame = 16;
  frames = 0;

  sid_init(clockHz: number, sampleRate: number, sidCount: number): number {
    this.calls.push(['sid_init', clockHz, sampleRate, sidCount]);
    return this.initAnswer;
  }

  sid_set_sample_rate(sampleRate: number): number {
    this.calls.push(['sid_set_sample_rate', sampleRate]);
    return this.rateAnswer;
  }

  sid_set_model(index: number, model: number): number {
    this.calls.push(['sid_set_model', index, model]);
    return this.modelAnswer;
  }

  sid_set_pan(index: number, left: number, right: number): number {
    this.calls.push(['sid_set_pan', index, left, right]);
    return this.panAnswer;
  }

  sid_set_paddles(index: number, x: number, y: number): number {
    this.calls.push(['sid_set_paddles', index, x, y]);
    return 0;
  }

  sid_reset(): number {
    this.calls.push(['sid_reset']);
    return 0;
  }

  sid_log_ptr(): number {
    return STAND_IN_LOG;
  }

  sid_out_ptr(): number {
    return STAND_IN_OUT;
  }

  sid_run(cycles: number, entries: number): number {
    const view = new DataView(this.memory.buffer);
    const writes: number[][] = [];
    for (let i = 0; i < entries; i++) {
      const at = STAND_IN_LOG + i * SID_LOG_ENTRY_BYTES;
      writes.push([
        view.getUint32(at + SID_LOG_STAMP, true),
        view.getUint8(at + SID_LOG_SID),
        view.getUint8(at + SID_LOG_REGISTER),
        view.getUint8(at + SID_LOG_VALUE),
      ]);
    }
    this.runs.push({ cycles, writes });
    const produced = Math.floor(cycles / this.cyclesPerFrame);
    const out = new Float32Array(this.memory.buffer, STAND_IN_OUT, produced * 2);
    for (let i = 0; i < produced; i++) {
      this.frames++;
      out[i * 2] = this.frames;
      out[i * 2 + 1] = -this.frames;
    }
    return this.runAnswer ?? produced;
  }

  sid_read(index: number, register: number): number {
    this.reads.push([index, register]);
    return this.readAnswer;
  }

  sid_state_ptr(): number {
    return STAND_IN_STATE;
  }

  /** Records the save and answers `saveAnswer`; the region holds what a test wrote there. */
  sid_state_save(): number {
    this.calls.push(['sid_state_save']);
    return this.saveAnswer;
  }

  sid_state_load(bytes: number): number {
    this.calls.push(['sid_state_load', bytes]);
    return this.loadAnswer;
  }
}
