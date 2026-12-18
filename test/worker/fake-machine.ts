// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// A machine that stops at a frame boundary every frame's worth of cycles, for the shell's tests. Once `attachSid` has
// run and `audioBlockCycles` is set, it also stops with STOP_AUDIO at each multiple of `audioBlockCycles` and holds
// `audioBlockFrames` more frames for `takeAudio`.

import {
  type RomSet,
  STOP_AUDIO,
  STOP_BUDGET,
  STOP_DEBUG_CART,
  STOP_FRAME,
  STOP_JAM,
} from '../../packages/core/src/machine.ts';
import { MODEL_6569 } from '../../packages/core/src/protocol/layout.ts';
import type { SidEngine } from '../../packages/core/src/sid/engine.ts';
import { PAL_PHI2_HZ, type ShellMachine } from '../../packages/core/src/worker/machine.ts';

const ROM_BASIC_BYTES = 8192;
const ROM_KERNAL_BYTES = 8192;
const ROM_CHARGEN_BYTES = 4096;
const FAKE_WIDTH = 504;
const FAKE_HEIGHT = 312;
const FAKE_FRAME_CYCLES = 19656;
const FAKE_JAM_PC = 0x1234;
const FRAME_FILL_MASK = 15;
const SID_BLOCK_FRAMES = 128;

/** One `attachSid` call the fake saw. */
export interface SidAttach {
  readonly engine: SidEngine;
  readonly clockHz: number;
  readonly sampleRate: number;
}

export class FakeMachine implements ShellMachine {
  cycle = 0;
  frame = new Uint8Array(FAKE_WIDTH * FAKE_HEIGHT);
  frameWidth = FAKE_WIDTH;
  frameHeight = FAKE_HEIGHT;
  frameCycles = FAKE_FRAME_CYCLES;
  ram = new Uint8Array(65536);
  clockHz = PAL_PHI2_HZ;
  model = MODEL_6569;
  debugExit = -1;
  pc = 0;
  powerOns = 0;
  resets = 0;
  roms: RomSet | undefined;
  inputs: Int32Array[] = [];
  pokes: { address: number; bytes: Uint8Array }[] = [];
  boundaries = 0;
  onRun: ((cycles: number) => void) | undefined;
  jamNext = false;
  debugExitNext: number | undefined;
  throwNext: Error | undefined;
  /** Each `attachSid` call, oldest first. */
  sids: SidAttach[] = [];
  /** What the next `attachSid` throws instead of attaching, as the engine's refusal of a rate does. */
  refuseSid: Error | undefined;
  /** The cycles of an audio block; 0 stops no run with STOP_AUDIO. */
  audioBlockCycles = 0;
  /** The frames each audio block adds to those held. */
  audioBlockFrames = SID_BLOCK_FRAMES;
  /** While set, the next run's stop also holds STOP_AUDIO and the frames of one more audio block, then it clears. */
  audioWithNext = false;
  /** The frames held for `takeAudio`. */
  audioHeld = 0;
  /** The frames `takeAudio` has moved out. */
  audioTaken = 0;
  /** Each rate `setSampleRate` took, oldest first. */
  sampleRates: number[] = [];
  /** What `setSampleRate` throws instead of taking the rate, as the engine's refusal of a rate or a trap does. */
  refuseRate: Error | undefined;

  setRoms(roms: RomSet): void {
    if (
      roms.basic.length !== ROM_BASIC_BYTES ||
      roms.kernal.length !== ROM_KERNAL_BYTES ||
      roms.chargen.length !== ROM_CHARGEN_BYTES
    ) {
      throw new RangeError('a ROM image has the wrong size');
    }
    this.roms = roms;
  }

  powerOn(): void {
    this.cycle = 0;
    this.boundaries = 0;
    this.powerOns++;
  }

  reset(): void {
    this.resets++;
  }

  run(maxCycles: number): number {
    if (this.throwNext !== undefined) {
      const error = this.throwNext;
      this.throwNext = undefined;
      throw error;
    }
    const start = this.cycle;
    let boundary = this.cycle - (this.cycle % this.frameCycles) + 1;
    if (boundary <= this.cycle) boundary += this.frameCycles;
    const audio = this.nextAudioBlock();
    let stop: number;
    if (this.jamNext) {
      this.cycle++;
      this.jamNext = false;
      this.pc = FAKE_JAM_PC;
      stop = STOP_JAM;
    } else if (audio < boundary && audio <= this.cycle + maxCycles) {
      this.cycle = audio;
      this.audioHeld += this.audioBlockFrames;
      stop = STOP_AUDIO;
      if (this.cycle - start === maxCycles) stop |= STOP_BUDGET;
    } else if (this.cycle + maxCycles < boundary) {
      this.cycle += maxCycles;
      stop = STOP_BUDGET;
    } else {
      this.cycle = boundary;
      this.boundaries++;
      this.frame.fill(this.boundaries & FRAME_FILL_MASK);
      stop = STOP_FRAME;
      if (this.debugExitNext !== undefined) {
        stop |= STOP_DEBUG_CART;
        this.debugExit = this.debugExitNext;
        this.debugExitNext = undefined;
      }
      if (this.cycle - start === maxCycles) stop |= STOP_BUDGET;
    }
    if (this.audioWithNext) {
      this.audioWithNext = false;
      this.audioHeld += this.audioBlockFrames;
      stop |= STOP_AUDIO;
    }
    this.onRun?.(this.cycle - start);
    return stop;
  }

  setInput(words: Int32Array): void {
    this.inputs.push(words.slice());
  }

  poke(address: number, bytes: Uint8Array): void {
    this.pokes.push({ address, bytes: bytes.slice() });
    this.ram.set(bytes, address);
  }

  attachSid(engine: SidEngine, clockHz: number, sampleRate: number): void {
    if (this.refuseSid !== undefined) throw this.refuseSid;
    this.sids.push({ engine, clockHz, sampleRate });
  }

  /** Moves out the oldest held frames: the n-th frame the fake ever moved out is n on the left and -n on the right. */
  takeAudio(out: Float32Array): number {
    const frames = Math.min(this.audioHeld, out.length >>> 1);
    for (let i = 0; i < frames; i++) {
      out[i * 2] = this.audioTaken + i + 1;
      out[i * 2 + 1] = -(this.audioTaken + i + 1);
    }
    this.audioHeld -= frames;
    this.audioTaken += frames;
    return frames;
  }

  setSampleRate(sampleRate: number): void {
    if (this.refuseRate !== undefined) throw this.refuseRate;
    this.sampleRates.push(sampleRate);
  }

  /** The cycle at which the next audio block ends, after the counter; never without a SID or a block's length. */
  private nextAudioBlock(): number {
    if (this.sids.length === 0 || this.audioBlockCycles === 0) return Number.POSITIVE_INFINITY;
    return this.cycle - (this.cycle % this.audioBlockCycles) + this.audioBlockCycles;
  }
}
