// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { IRQ_VIC } from '../../packages/core/src/clock/lines.ts';
import {
  BLOCK_VERSION,
  VIC_BA_COUNT,
  VIC_BAD_LINE,
  VIC_DEN_SEEN,
  VIC_DISPLAY_STATE,
  VIC_IMR,
  VIC_IRR,
  VIC_LINE,
  VIC_LINE_CYCLE,
  VIC_RASTER,
  VIC_RASTER_MATCH,
  VIC_RC,
  VIC_SPRITE_MC,
  VIC_SPRITE_MC_BASE,
  VIC_VC,
  VIC_VC_BASE,
  VIC_VERSION,
  VIC_VMLI,
} from '../../packages/core/src/state/layout.ts';
import type { Vic } from '../../packages/core/src/vic/vic.ts';
import { counter, createVic, runTo } from './helpers.ts';

function fields(vic: Vic): number[] {
  return [
    vic.raster,
    vic.line,
    vic.lineCycle,
    vic.irr,
    vic.imr,
    vic.rasterMatch,
    vic.badLine,
    vic.denSeen,
    vic.baCount,
    vic.lastPhi1,
    vic.refresh,
    vic.spriteDma,
    vic.spriteDisplay,
    vic.spriteExp,
    vic.spriteCrunch,
    vic.spriteCollision,
    vic.dataCollision,
    vic.collisionClear,
    vic.busPhi2,
    vic.vc,
    vic.vcBase,
    vic.rc,
    vic.vmli,
    vic.displayState,
  ];
}

describe('Vic raster counter, compare and interrupt', () => {
  it('powers on with the counter at 312 and the last cycle of the last line', () => {
    const { vic } = createVic();
    expect(vic.raster).toBe(312);
    expect(vic.line).toBe(311);
    expect(vic.lineCycle).toBe(63);
    expect(vic.read(0x12)).toBe(0x38);
    expect(vic.read(0x11)).toBe(0x80);
    expect(vic.read(0x19)).toBe(0x70);
    expect(vic.read(0x1a)).toBe(0xf0);
  });

  it("steps a frame's raster values as Bauer 3.4 gives them", () => {
    const { vic } = createVic();
    const mismatches: string[] = [];
    for (let i = 0; i < 2 * 312 * 63; i++) {
      vic.cycle();
      const line = Math.floor(i / 63) % 312;
      const lineCycle = (i % 63) + 1;
      const expected = line === 0 && lineCycle === 1 ? (i < 312 * 63 ? 312 : 311) : line;
      if (vic.lineCycle !== lineCycle || vic.line !== line || counter(vic) !== expected) {
        mismatches.push(`step ${i}: line ${vic.line} cycle ${vic.lineCycle} counter ${counter(vic)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('raises the raster interrupt in cycle 1 of its line', () => {
    const { vic, lines } = createVic();
    vic.write(0x12, 100);
    vic.write(0x1a, 1);
    let before = 0;
    let steps = 0;
    while ((vic.irr & 1) === 0) {
      before = lines.irqLine & IRQ_VIC;
      vic.cycle();
      steps++;
      expect(steps).toBeLessThan(2 * 312 * 63);
    }
    expect(vic.line).toBe(100);
    expect(vic.lineCycle).toBe(1);
    expect(before).toBe(0);
    expect(lines.irqLine & IRQ_VIC).toBe(IRQ_VIC);
    expect(vic.read(0x19)).toBe(0xf1);
  });

  it('raises the interrupt of line 0 in cycle 2', () => {
    const { vic, lines } = createVic();
    vic.write(0x12, 0);
    vic.write(0x1a, 1);
    vic.cycle();
    expect(vic.line).toBe(0);
    expect(vic.lineCycle).toBe(1);
    expect(vic.irr).toBe(0);
    expect(lines.irqLine & IRQ_VIC).toBe(0);
    vic.cycle();
    expect(vic.irr).toBe(1);
    expect(lines.irqLine & IRQ_VIC).toBe(IRQ_VIC);
    vic.write(0x19, 1);
    runTo(vic, 0, 1);
    expect(vic.irr).toBe(0);
    expect(counter(vic)).toBe(311);
    vic.cycle();
    expect(vic.irr).toBe(1);
  });

  it('acknowledges at once and raises once per line', () => {
    const { vic, lines } = createVic();
    vic.write(0x12, 100);
    vic.write(0x1a, 1);
    runTo(vic, 100, 1);
    expect(vic.irr).toBe(1);
    vic.write(0x19, 1);
    expect(vic.irr).toBe(0);
    expect(vic.read(0x19)).toBe(0x70);
    expect(lines.irqLine & IRQ_VIC).toBe(IRQ_VIC);
    vic.cycle();
    expect(lines.irqLine & IRQ_VIC).toBe(0);
    while (vic.lineCycle < 63) {
      vic.cycle();
      expect(vic.irr).toBe(0);
    }
    runTo(vic, 100, 1);
    expect(vic.irr).toBe(1);
  });

  it('triggers at once on a write to the compare value', () => {
    const { vic, lines } = createVic();
    vic.write(0x1a, 1);
    vic.write(0x12, 200);
    runTo(vic, 50, 10);
    vic.write(0x12, 50);
    expect(vic.irr).toBe(1);
    expect(lines.irqLine & IRQ_VIC).toBe(0);
    vic.cycle();
    expect(lines.irqLine & IRQ_VIC).toBe(IRQ_VIC);
  });

  it('triggers at once on a write to bit 8 of the compare value', () => {
    const { vic } = createVic();
    vic.write(0x12, 200);
    runTo(vic, 300, 10);
    vic.write(0x19, 1);
    vic.write(0x12, 0x2c);
    expect(vic.irr).toBe(0);
    vic.write(0x11, 0x80);
    expect(vic.irr).toBe(1);
    expect(vic.read(0x11) & 0x80).toBe(0x80);
  });

  it('compares a write in the last cycle of a line with the next line', () => {
    const a = createVic().vic;
    a.write(0x12, 200);
    runTo(a, 50, 63);
    a.write(0x12, 50);
    expect(a.irr).toBe(0);
    while (a.line < 52) {
      a.cycle();
      if (a.line < 52) expect(a.irr).toBe(0);
    }

    const b = createVic().vic;
    b.write(0x12, 200);
    runTo(b, 50, 63);
    b.write(0x12, 51);
    expect(b.irr).toBe(1);
    b.write(0x19, 1);
    while (b.line < 52) {
      b.cycle();
      if (b.line < 52) expect(b.irr).toBe(0);
    }

    const c = createVic().vic;
    c.write(0x12, 200);
    runTo(c, 311, 63);
    c.write(0x19, 1);
    c.write(0x11, 0x80);
    expect(c.irr).toBe(0);
    c.write(0x12, 0x38);
    expect(c.irr).toBe(1);
    c.cycle();
    expect(c.line).toBe(0);
    expect(c.lineCycle).toBe(1);
    expect(c.irr).toBe(1);
  });

  it('reads and writes the registers as Bauer 3.2 gives them', () => {
    const { vic } = createVic();
    vic.write(0x16, 0);
    expect(vic.read(0x16)).toBe(0xc0);
    vic.write(0x18, 0);
    expect(vic.read(0x18)).toBe(0x01);
    vic.write(0x20, 0x05);
    expect(vic.read(0x20)).toBe(0xf5);
    vic.write(0x3f, 0x12);
    expect(vic.read(0x3f)).toBe(0xff);
    expect(vic.read(0x2f)).toBe(0xff);
    vic.write(0x1e, 0xff);
    expect(vic.read(0x1e)).toBe(0);
    expect(vic.read(0x13)).toBe(0);
    vic.write(0x1a, 0xff);
    expect(vic.read(0x1a)).toBe(0xff);
    expect(vic.imr).toBe(0x0f);
    vic.write(0x00, 0xab);
    expect(vic.read(0x00)).toBe(0xab);
    vic.write(0x51, 0x1b);
    expect(vic.read(0x11) & 0x7f).toBe(0x1b);
    vic.irr = 0x05;
    vic.write(0x19, 0x04);
    expect(vic.irr).toBe(0x01);
    vic.write(0x19, 0x0f);
    expect(vic.irr).toBe(0);
  });

  it('flushes and adopts its fields', () => {
    const a = createVic();
    a.vic.write(0x12, 100);
    a.vic.write(0x1a, 1);
    runTo(a.vic, 100, 5);
    a.vic.flush();
    const b = createVic();
    new Uint8Array(b.vic.block).set(new Uint8Array(a.vic.block));
    b.vic.adopt();
    expect(fields(b.vic)).toEqual(fields(a.vic));
    for (let i = 0; i < 1000; i++) {
      a.vic.cycle();
      b.vic.cycle();
      expect([counter(b.vic), b.vic.irr, b.vic.lineCycle, b.vic.lastPhi1]).toEqual([
        counter(a.vic),
        a.vic.irr,
        a.vic.lineCycle,
        a.vic.lastPhi1,
      ]);
    }
  });

  it('masks the interrupt registers and the one-bit fields it adopts', () => {
    const { vic } = createVic();
    vic.flush();
    const bytes = new Uint8Array(vic.block);
    bytes[VIC_IRR] = 0xf5;
    bytes[VIC_IMR] = 0xf0;
    bytes[VIC_RASTER_MATCH] = 0xfe;
    bytes[VIC_BAD_LINE] = 0xff;
    bytes[VIC_DEN_SEEN] = 0xfe;
    vic.adopt();
    expect([vic.irr, vic.imr, vic.rasterMatch, vic.badLine, vic.denSeen]).toEqual([0x05, 0, 0, 1, 0]);
    expect(vic.read(0x19)).toBe(0x75);
    expect(vic.read(0x1a)).toBe(0xf0);
  });

  it("masks the display unit's counters it adopts", () => {
    const { vic } = createVic();
    vic.flush();
    const view = new DataView(vic.block);
    view.setUint16(VIC_VC, 0xffff, true);
    view.setUint16(VIC_VC_BASE, 0xfc01, true);
    view.setUint8(VIC_RC, 0xfe);
    view.setUint8(VIC_DISPLAY_STATE, 0xfe);
    view.setUint8(VIC_VMLI, 40);
    vic.adopt();
    expect([vic.vc, vic.vcBase, vic.rc, vic.displayState, vic.vmli]).toEqual([0x3ff, 0x001, 6, 0, 40]);
  });

  it('adopts a block at the edge values of the counter, the line, the line cycle and the BA count', () => {
    const { vic } = createVic();
    vic.flush();
    new DataView(vic.block).setUint8(VIC_BA_COUNT, 4);
    vic.adopt();
    expect([vic.raster, vic.line, vic.lineCycle, vic.baCount]).toEqual([312, 311, 63, 4]);
  });

  it('refuses a bad block and changes no field', () => {
    const cases: Array<[string, (view: DataView) => void]> = [
      ['line cycle 0', (v) => v.setUint8(VIC_LINE_CYCLE, 0)],
      ['line cycle 64', (v) => v.setUint8(VIC_LINE_CYCLE, 64)],
      ['line 312', (v) => v.setUint16(VIC_LINE, 312, true)],
      ['raster 313', (v) => v.setUint16(VIC_RASTER, 313, true)],
      ['BA count 5', (v) => v.setUint8(VIC_BA_COUNT, 5)],
      ['VMLI 41', (v) => v.setUint8(VIC_VMLI, 41)],
      ['MC 64 of sprite 3', (v) => v.setUint8(VIC_SPRITE_MC + 3, 64)],
      ['MCBASE 64 of sprite 5', (v) => v.setUint8(VIC_SPRITE_MC_BASE + 5, 64)],
      [`version ${VIC_VERSION + 1}`, (v) => v.setUint16(BLOCK_VERSION, VIC_VERSION + 1, true)],
    ];
    for (const [name, mutate] of cases) {
      const { vic } = createVic();
      runTo(vic, 20, 7);
      vic.flush();
      const before = fields(vic);
      mutate(new DataView(vic.block));
      expect(() => vic.adopt(), name).toThrow(name);
      expect(fields(vic), name).toEqual(before);
    }
  });

  it('counts the cycles from the next step to the first cycle of the next raster line', () => {
    const { vic } = createVic();
    expect(vic.cyclesToNextLine()).toBe(63);
    vic.cycle();
    expect(vic.lineCycle).toBe(1);
    expect(vic.cyclesToNextLine()).toBe(62);
    for (let i = 0; i < 61; i++) vic.cycle();
    expect(vic.lineCycle).toBe(62);
    expect(vic.cyclesToNextLine()).toBe(1);
    vic.cycle();
    expect(vic.lineCycle).toBe(63);
    expect(vic.cyclesToNextLine()).toBe(63);
  });
});
