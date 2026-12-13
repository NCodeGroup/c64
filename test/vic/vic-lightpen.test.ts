// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The VIC-II's light pen on the 6569: a falling edge of LP latches LPX and LPY once a frame and sets ILP, and LP held
// low into a frame triggers at its start (docs/designs/vic-ii.md, section 16; Bauer 3.11).

import { describe, expect, it } from 'vitest';
import { IRQ_VIC } from '../../packages/core/src/clock/lines.ts';
import { VIC_LP_EDGE, VIC_LP_LINES, VIC_LP_TRIGGERED } from '../../packages/core/src/state/layout.ts';
import {
  IRR_LIGHT_PEN,
  LP_CIA1,
  LP_PEN,
  LPX_FRAME_START,
  REG_IMR,
  REG_IRR,
  REG_LPX,
  REG_LPY,
} from '../../packages/core/src/vic/vic.ts';
import { createVic, runTo, type VicRig } from './helpers.ts';

const CYCLES = 63;
const LINES = 312;

/** A VIC-II stepped to `lineCycle` of `line`, with LP pulled low by CIA 1 after that step, as a write in it does. */
function triggeredAfter(line: number, lineCycle: number): VicRig {
  const rig = createVic();
  runTo(rig.vic, line, lineCycle);
  rig.vic.setLp(LP_CIA1, true);
  return rig;
}

describe('Vic light pen', () => {
  it('latches LPX $1E for an edge in cycle 20, at the end of the step after it (Bauer 3.11)', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    expect(vic.read(REG_LPX)).toBe(0x1e);
  });

  it('latches the low 8 bits of the raster line in LPY', () => {
    const { vic } = triggeredAfter(300, 20);
    vic.cycle();
    expect(vic.read(REG_LPY)).toBe(300 & 0xff);
  });

  it('latches nothing before the step after the edge', () => {
    const { vic } = triggeredAfter(100, 20);
    expect([vic.read(REG_LPX), vic.read(REG_LPY), vic.irr & IRR_LIGHT_PEN]).toEqual([0, 0, 0]);
  });

  it('sets ILP, bit 3 of $D019, on a trigger (Bauer 3.12)', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    expect(vic.read(REG_IRR) & IRR_LIGHT_PEN).toBe(IRR_LIGHT_PEN);
  });

  it('pulls the IRQ line in the step of the trigger when ILP is enabled', () => {
    const { vic, lines } = triggeredAfter(100, 20);
    vic.write(REG_IMR, IRR_LIGHT_PEN);
    vic.cycle();
    expect(lines.irqLine & IRQ_VIC).toBe(IRQ_VIC);
  });

  it('latches only the first edge of a frame', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    vic.setLp(LP_CIA1, false);
    vic.write(REG_IRR, IRR_LIGHT_PEN);
    runTo(vic, 200, 40);
    vic.setLp(LP_CIA1, true);
    vic.cycle();
    expect([vic.read(REG_LPX), vic.read(REG_LPY), vic.irr & IRR_LIGHT_PEN]).toEqual([0x1e, 100, 0]);
  });

  it('latches an edge again in the next frame', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    vic.setLp(LP_CIA1, false);
    runTo(vic, 10, 40);
    vic.setLp(LP_CIA1, true);
    vic.cycle();
    // Cycle 41 starts at X coordinate $0DC (VIC_CYCLES_6569 of packages/core/src/lookups/vic-cycles.ts), so LPX is $6E.
    expect([vic.read(REG_LPX), vic.read(REG_LPY)]).toEqual([0x6e, 10]);
  });

  it('triggers in the second cycle of a frame while LP is held low', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    vic.write(REG_IRR, IRR_LIGHT_PEN);
    runTo(vic, 0, 2);
    expect([vic.read(REG_LPX), vic.read(REG_LPY), vic.irr & IRR_LIGHT_PEN]).toEqual([
      LPX_FRAME_START,
      0,
      IRR_LIGHT_PEN,
    ]);
  });

  it('latches no edge in the last line after its first cycle', () => {
    const { vic } = triggeredAfter(LINES - 1, 30);
    vic.cycle();
    expect([vic.read(REG_LPX), vic.irr & IRR_LIGHT_PEN]).toEqual([0, 0]);
  });

  it('latches an edge in the first cycle of the last line', () => {
    const { vic } = triggeredAfter(LINES - 2, CYCLES);
    vic.cycle();
    expect(vic.read(REG_LPY)).toBe((LINES - 1) & 0xff);
  });

  it('sees no edge while another source holds LP low', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    vic.setLp(LP_PEN, true);
    vic.setLp(LP_CIA1, false);
    expect(vic.lpEdge).toBe(0);
  });

  it('keeps LPX and LPY on a write', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    vic.write(REG_LPX, 0x55);
    vic.write(REG_LPY, 0x55);
    expect([vic.read(REG_LPX), vic.read(REG_LPY)]).toEqual([0x1e, 100]);
  });

  it('counts the cycles from the next step to a step of the frame', () => {
    const { vic } = createVic();
    runTo(vic, 10, 5);
    expect([vic.cyclesUntil(10, 6), vic.cyclesUntil(11, 6), vic.cyclesUntil(10, 5)]).toEqual([
      0,
      CYCLES,
      LINES * CYCLES - 1,
    ]);
  });

  it('adopts a pending edge and latches it in the next step', () => {
    const a = triggeredAfter(100, 20);
    a.vic.flush();
    const b = createVic();
    new Uint8Array(b.vic.block).set(new Uint8Array(a.vic.block));
    b.vic.adopt();
    b.vic.cycle();
    expect([b.vic.read(REG_LPX), b.vic.read(REG_LPY)]).toEqual([0x1e, 100]);
  });

  it('masks the light pen fields it adopts', () => {
    const { vic } = createVic();
    vic.flush();
    const view = new DataView(vic.block);
    view.setUint8(VIC_LP_LINES, 0xff);
    view.setUint8(VIC_LP_EDGE, 0xfe);
    view.setUint8(VIC_LP_TRIGGERED, 0xff);
    vic.adopt();
    expect([vic.lpLines, vic.lpEdge, vic.lpTriggered]).toEqual([LP_CIA1 | LP_PEN, 0, 1]);
  });

  it('clears the light pen at power-on', () => {
    const { vic } = triggeredAfter(100, 20);
    vic.cycle();
    vic.powerOn();
    expect([vic.lpX, vic.lpY, vic.lpLines, vic.lpEdge, vic.lpTriggered]).toEqual([0, 0, 0, 0, 0]);
  });
});
