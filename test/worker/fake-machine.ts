// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// A machine that stops at a frame boundary every frame's worth of cycles, for the shell's tests.

import { type RomSet, STOP_BUDGET, STOP_DEBUG_CART, STOP_FRAME, STOP_JAM } from '../../packages/core/src/machine.ts';
import { MODEL_6569 } from '../../packages/core/src/protocol/layout.ts';
import { PAL_PHI2_HZ, type ShellMachine } from '../../packages/core/src/worker/machine.ts';

const ROM_BASIC_BYTES = 8192;
const ROM_KERNAL_BYTES = 8192;
const ROM_CHARGEN_BYTES = 4096;
const FAKE_WIDTH = 504;
const FAKE_HEIGHT = 312;
const FAKE_FRAME_CYCLES = 19656;
const FAKE_JAM_PC = 0x1234;
const FRAME_FILL_MASK = 15;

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
    let stop: number;
    if (this.jamNext) {
      this.cycle++;
      this.jamNext = false;
      this.pc = FAKE_JAM_PC;
      stop = STOP_JAM;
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
}
