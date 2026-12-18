// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The machine the Worker's shell drives: the part of the `Machine` API it needs, with the frame and the clock that the
// shell publishes and paces by. Tests replace it with a fake.

import { PIXELS_PER_CYCLE } from '../lookups/vic-cycles.ts';
import { C64Machine, type RomSet } from '../machine.ts';
import { MODEL_6569 } from '../protocol/layout.ts';
import type { SidEngine } from '../sid/engine.ts';

/** The nominal phi2 clock of the 6569, in hertz (docs/references/clocks-and-video-standards.md, "phi2"). */
export const PAL_PHI2_HZ = 17_734_475 / 18;

export interface ShellMachine {
  readonly cycle: number;
  readonly frame: Uint8Array;
  readonly frameWidth: number;
  readonly frameHeight: number;
  /** The cycles of one frame. */
  readonly frameCycles: number;
  readonly ram: Uint8Array;
  readonly clockHz: number;
  /** The model id of `S_MODEL`. */
  readonly model: number;
  readonly debugExit: number;
  readonly pc: number;
  setRoms(roms: RomSet): void;
  powerOn(): void;
  reset(): void;
  run(maxCycles: number): number;
  setInput(words: Int32Array): void;
  poke(address: number, bytes: Uint8Array): void;
  /**
   * Gives the machine its SID on `engine` at `clockHz` and `sampleRate`, so a run stops with STOP_AUDIO at each audio
   * block; throws a RangeError where the engine refuses the clock or the rate.
   */
  attachSid(engine: SidEngine, clockHz: number, sampleRate: number): void;
  /** Moves the oldest stereo frames the SID made into `out`, as many as fit, and returns their count. */
  takeAudio(out: Float32Array): number;
  /**
   * Makes the SID give its frames at `sampleRate` Hz from the cycle the machine is at; throws a RangeError where the
   * engine refuses the rate, and the SID then keeps the rate it has. A machine without a SID takes no rate.
   */
  setSampleRate(sampleRate: number): void;
}

/** A `C64Machine` as the shell's machine. */
export class C64ShellMachine implements ShellMachine {
  readonly machine: C64Machine;

  constructor() {
    this.machine = new C64Machine();
  }

  get cycle(): number {
    return this.machine.cycle;
  }

  get frame(): Uint8Array {
    return this.machine.vic.frame;
  }

  get frameWidth(): number {
    return this.machine.vic.frameWidth;
  }

  get frameHeight(): number {
    return this.machine.vic.frameHeight;
  }

  get frameCycles(): number {
    return (this.frameWidth / PIXELS_PER_CYCLE) * this.frameHeight;
  }

  get ram(): Uint8Array {
    return this.machine.bus.ram;
  }

  get clockHz(): number {
    return PAL_PHI2_HZ;
  }

  get model(): number {
    return MODEL_6569;
  }

  get debugExit(): number {
    return this.machine.debugExit;
  }

  get pc(): number {
    return this.machine.cpu.pc;
  }

  setRoms(roms: RomSet): void {
    this.machine.setRoms(roms);
  }

  powerOn(): void {
    this.machine.powerOn();
  }

  reset(): void {
    this.machine.reset();
  }

  run(maxCycles: number): number {
    return this.machine.run(maxCycles);
  }

  setInput(words: Int32Array): void {
    this.machine.setInput(words);
  }

  poke(address: number, bytes: Uint8Array): void {
    this.machine.poke(address, bytes);
  }

  attachSid(engine: SidEngine, clockHz: number, sampleRate: number): void {
    this.machine.attachSid(engine, clockHz, sampleRate);
  }

  takeAudio(out: Float32Array): number {
    return this.machine.takeAudio(out);
  }

  setSampleRate(sampleRate: number): void {
    this.machine.sid?.setSampleRate(sampleRate);
  }
}

export function createC64ShellMachine(): ShellMachine {
  return new C64ShellMachine();
}
