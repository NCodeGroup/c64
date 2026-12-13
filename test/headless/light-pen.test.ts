// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The light pen on the whole machine: the I_PEN word pulls LP low for one cycle a frame at the pixel it names, and a
// write that pulls CIA 1's PB4 low latches LPX and LPY in the step after it (docs/designs/emulator-design.md, section
// 4.3; docs/designs/vic-ii.md, section 16).

import { describe, expect, it } from 'vitest';
import { KIND_WRITE } from '../../packages/core/src/cpu/cpu-states.ts';
import { type C64Machine, INP_WORD_COUNT, type RomSet, VIC_CYCLES_6569 } from '../../packages/core/src/index.ts';
import { INPUT_PEN, PEN_ACTIVE, PEN_Y_SHIFT } from '../../packages/core/src/input/input.ts';
import { IRR_LIGHT_PEN, LP_PEN, REG_IRR, REG_LPX, REG_LPY } from '../../packages/core/src/vic/vic.ts';
import { CYCLES_PER_FRAME, machineOn, runFrames } from '../machine-helpers.ts';

// The pixel the tests aim the pen at: frame column 200 is drawn by the step of cycle 26, line 100.
const X = 200;
const Y = 100;
const CYCLE = 26;
const PB4_WRITE = 0xdc01; // CIA 1's port B, whose PB4 drives LP
const FRAME_WIDTH = 504; // the frame's columns, 63 cycles of 8 pixels: the first column outside it

/**
 * A KERNAL that makes PB4 an output at 1, writes it low, then jumps to itself: LDA #$10; STA $DC01; STA $DC03;
 * LDA #$00; STA $DC01; JMP $E00D, at the reset vector's address $E000.
 */
function penRoms(): RomSet {
  const kernal = new Uint8Array(0x2000);
  const code = [0xa9, 0x10, 0x8d, 0x01, 0xdc, 0x8d, 0x03, 0xdc, 0xa9, 0x00, 0x8d, 0x01, 0xdc, 0x4c, 0x0d, 0xe0];
  kernal.set(code, 0);
  kernal.set([0x00, 0xe0], 0x1ffc); // the reset vector, $FFFC
  return { basic: new Uint8Array(0x2000), kernal, chargen: new Uint8Array(0x1000) };
}

/** A KERNAL that is one jump to itself at the reset vector's address. */
function idleRoms(): RomSet {
  const kernal = new Uint8Array(0x2000);
  kernal.set([0x4c, 0x00, 0xe0], 0); // $E000: JMP $E000
  kernal.set([0x00, 0xe0], 0x1ffc);
  return { basic: new Uint8Array(0x2000), kernal, chargen: new Uint8Array(0x1000) };
}

/** The input words with the pen on the screen at frame column `x` and line `y`, or off it when `x` is null. */
function pen(x: number | null, y = 0): Int32Array {
  const words = new Int32Array(INP_WORD_COUNT);
  if (x !== null) words[INPUT_PEN] = PEN_ACTIVE | (y << PEN_Y_SHIFT) | x;
  return words;
}

/** A machine with the idle ROMs and the pen at `x` and `y`, after two frames. */
function penAt(x: number, y: number): C64Machine {
  const m = machineOn(idleRoms());
  m.setInput(pen(x, y));
  runFrames(m, 2);
  return m;
}

/** LPX of a trigger in the step of `cycle`: its X coordinate divided by 2 (Bauer 3.11). */
function lpxOf(cycle: number): number {
  return VIC_CYCLES_6569[cycle - 1]!.x >> 1;
}

/** Runs `cycles` cycles one at a time; returns each step, as `[line, cycle]`, after which the pen held LP low. */
function lowSteps(m: C64Machine, cycles: number): Array<[number, number]> {
  const steps: Array<[number, number]> = [];
  for (let i = 0; i < cycles; i++) {
    m.run(1);
    if ((m.vic.lpLines & LP_PEN) !== 0) steps.push([m.vic.line, m.vic.lineCycle]);
  }
  return steps;
}

describe('the light pen', () => {
  it('latches the X coordinate and raster line of the pixel the pen sees', () => {
    const m = penAt(X, Y);
    expect([m.vic.read(REG_LPX), m.vic.read(REG_LPY)]).toEqual([lpxOf(CYCLE), Y]);
  });

  it("sets ILP on the pen's trigger", () => {
    const m = penAt(X, Y);
    expect(m.vic.read(REG_IRR) & IRR_LIGHT_PEN).toBe(IRR_LIGHT_PEN);
  });

  it('holds LP low for the one step that draws that pixel, once a frame', () => {
    const m = machineOn(idleRoms());
    m.setInput(pen(X, Y));
    expect(lowSteps(m, 3 * CYCLES_PER_FRAME)).toEqual([
      [Y, CYCLE],
      [Y, CYCLE],
      [Y, CYCLE],
    ]);
  });

  it('latches the new position in the frame after the pen moves', () => {
    const m = penAt(X, Y);
    m.setInput(pen(320, 150));
    runFrames(m, 2);
    expect([m.vic.read(REG_LPX), m.vic.read(REG_LPY)]).toEqual([lpxOf(41), 150]);
  });

  it('triggers nothing while the pen is off the screen', () => {
    const m = machineOn(idleRoms());
    m.setInput(pen(null));
    runFrames(m, 2);
    expect(m.vic.read(REG_IRR) & IRR_LIGHT_PEN).toBe(0);
  });

  it('triggers nothing for a position outside the frame', () => {
    const m = penAt(FRAME_WIDTH, Y);
    expect(m.vic.read(REG_IRR) & IRR_LIGHT_PEN).toBe(0);
  });

  it('stops pulsing when the pen leaves the screen', () => {
    const m = penAt(X, Y);
    m.setInput(pen(null));
    runFrames(m, 1);
    expect(lowSteps(m, 2 * CYCLES_PER_FRAME)).toEqual([]);
  });

  it("latches LPX and LPY in the step after a write that pulls CIA 1's PB4 low", () => {
    const m = machineOn(penRoms());
    while (!(m.cpu.kind === KIND_WRITE && m.cpu.addr === PB4_WRITE && m.cpu.data === 0)) m.run(1);
    const before = [m.vic.read(REG_LPX), m.vic.irr & IRR_LIGHT_PEN];
    m.run(1);
    expect([...before, m.vic.read(REG_LPX), m.vic.read(REG_LPY)]).toEqual([
      0,
      0,
      lpxOf(m.vic.lineCycle),
      m.vic.raster & 0xff,
    ]);
  });
});
