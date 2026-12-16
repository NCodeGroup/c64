// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { BA_VIC } from '../../packages/core/src/clock/lines.ts';
import { VIC_CYCLES_6569 } from '../../packages/core/src/lookups/vic-cycles.ts';
import { REG_SPRITE_ENABLE, REG_SPRITE_Y } from '../../packages/core/src/vic/vic.ts';
import { byteAt, createVic, runTo, type VicRig } from './helpers.ts';

/**
 * Room for the test that steps four VIC-IIs cycle by cycle, through as many as two whole frames each, to see in which
 * line DEN is latched, while a full run loads the machine. A conservative bound, not a measurement: see the
 * test-timeout convention in AGENTS.md.
 */
const DEN_TIMEOUT = 30_000;

interface CycleView {
  ba: boolean;
  holds: boolean;
  bad: number;
  address: number;
  last: number;
}

/**
 * Runs to the end of the line before `line`, then steps its 63 cycles and returns what each one did. `spriteReads` are
 * the cycles whose step begins with a sprite's second-phase read of the cycle before.
 */
function lineOf(rig: VicRig, line: number, spriteReads: readonly number[] = []): CycleView[] {
  const { vic, lines, memory } = rig;
  const before = line === 0 ? 311 : line - 1;
  if (!(vic.line === before && vic.lineCycle === 63)) runTo(vic, before, 63);
  const cycles: CycleView[] = [];
  for (let i = 0; i < 63; i++) {
    memory.addresses.length = 0;
    memory.colorAddresses.length = 0;
    vic.cycle();
    const first = spriteReads.includes(i + 1) ? 1 : 0; // the index of the first-phase read
    expect(memory.addresses.length).toBe(first + 1 + memory.colorAddresses.length);
    cycles.push({
      ba: (lines.baLow & BA_VIC) !== 0,
      holds: vic.holdsBus,
      bad: vic.badLine,
      address: memory.addresses[first]!,
      last: vic.lastPhi1,
    });
  }
  return cycles;
}

/** The cycle numbers (1 to 63) of a line's views that satisfy `pick`. */
function cyclesWhere(view: CycleView[], pick: (c: CycleView) => boolean): number[] {
  const result: number[] = [];
  for (let i = 0; i < view.length; i++) if (pick(view[i]!)) result.push(i + 1);
  return result;
}

function range(from: number, to: number): number[] {
  const result: number[] = [];
  for (let n = from; n <= to; n++) result.push(n);
  return result;
}

describe('Vic first-phase addresses', () => {
  it('reads the pointers, the refresh addresses and the idle address in a line (Bauer 3.6.3, 3.8, 3.13)', () => {
    const rig = createVic();
    rig.vic.write(0x18, 0x10);
    runTo(rig.vic, 311, 63);
    const line0 = lineOf(rig, 0);
    const address = (cycle: number) => line0[cycle - 1]!.address;
    const pointers: [number, number][] = [
      [1, 3],
      [3, 4],
      [5, 5],
      [7, 6],
      [9, 7],
      [58, 0],
      [60, 1],
      [62, 2],
    ];
    for (const [cycle, n] of pointers) expect(address(cycle)).toBe(0x7f8 | n);
    for (const cycle of [2, 4, 6, 8, 10, 59, 61, 63]) expect(address(cycle)).toBe(0x3fff);
    expect(range(11, 15).map(address)).toEqual([0x3fff, 0x3ffe, 0x3ffd, 0x3ffc, 0x3ffb]);
    for (const cycle of range(16, 57)) expect(address(cycle)).toBe(0x3fff);
    for (const c of line0) expect(c.last).toBe(byteAt(c.address));

    const line1 = lineOf(rig, 1);
    expect(range(11, 15).map((cycle) => line1[cycle - 1]!.address)).toEqual([0x3ffa, 0x3ff9, 0x3ff8, 0x3ff7, 0x3ff6]);

    rig.vic.write(0x11, 0x40);
    const line2 = lineOf(rig, 2);
    for (const cycle of range(16, 55)) expect(line2[cycle - 1]!.address).toBe(0x39ff);
    for (const cycle of [56, 57]) expect(line2[cycle - 1]!.address).toBe(0x3fff);
  });
});

describe('Vic bad lines and BA', () => {
  it('pulls BA low on the 25 bad lines of a frame (Bauer 3.5)', () => {
    const rig = createVic();
    rig.vic.write(0x11, 0x1b);
    runTo(rig.vic, 311, 63);
    const bad = new Set<number>();
    for (let i = 0; i < 25; i++) bad.add(0x33 + 8 * i);
    for (let line = 0; line < 312; line++) {
      const view = lineOf(rig, line);
      if (bad.has(line)) {
        expect(cyclesWhere(view, (c) => c.ba)).toEqual(range(12, 54));
        expect(cyclesWhere(view, (c) => c.holds)).toEqual(range(15, 54));
        expect(cyclesWhere(view, (c) => c.bad === 1)).toEqual(range(1, 63));
      } else {
        expect(cyclesWhere(view, (c) => c.ba)).toEqual([]);
        expect(cyclesWhere(view, (c) => c.holds)).toEqual([]);
        expect(cyclesWhere(view, (c) => c.bad === 1)).toEqual([]);
      }
    }
  });

  it('ends the range at lines 0x37 and 0xf7 with YSCROLL 7', () => {
    const rig = createVic();
    rig.vic.write(0x11, 0x1f);
    runTo(rig.vic, 311, 63);
    const ba = (line: number) => cyclesWhere(lineOf(rig, line), (c) => c.ba);
    expect(ba(0x2f)).toEqual([]);
    expect(ba(0x37)).toEqual(range(12, 54));
    for (let line = 0x38; line < 0xf7; line++) ba(line);
    expect(ba(0xf7)).toEqual(range(12, 54));
    expect(ba(0xff)).toEqual([]);
  });

  it('latches DEN in line 0x30 (Bauer 3.5)', { timeout: DEN_TIMEOUT }, () => {
    const quiet = createVic();
    quiet.vic.write(0x11, 0x0b);
    runTo(quiet.vic, 311, 63);
    for (let line = 0; line < 312; line++) {
      expect(cyclesWhere(lineOf(quiet, line), (c) => c.ba)).toEqual([]);
    }

    const late = createVic();
    late.vic.write(0x11, 0x0b);
    runTo(late.vic, 0x30, 63);
    late.vic.write(0x11, 0x1b);
    expect(cyclesWhere(lineOf(late, 0x33), (c) => c.ba)).toEqual(range(12, 54));

    const missed = createVic();
    missed.vic.write(0x11, 0x0b);
    runTo(missed.vic, 0x31, 1);
    missed.vic.write(0x11, 0x1b);
    let lowCycles = 0;
    while (!(missed.vic.line === 311 && missed.vic.lineCycle === 63)) {
      missed.vic.cycle();
      if ((missed.lines.baLow & BA_VIC) !== 0) lowCycles++;
    }
    expect(lowCycles).toBe(0);

    const kept = createVic();
    kept.vic.write(0x11, 0x1b);
    runTo(kept.vic, 0x30, 5);
    kept.vic.write(0x11, 0x0b);
    expect(cyclesWhere(lineOf(kept, 0x33), (c) => c.ba)).toEqual(range(12, 54));
  });

  it('makes a bad line in the middle of a line', () => {
    const rig = createVic();
    rig.vic.write(0x11, 0x1b);
    runTo(rig.vic, 0x34, 20);
    expect(rig.lines.baLow & BA_VIC).toBe(0);
    rig.vic.write(0x11, 0x1c);
    expect(rig.lines.baLow & BA_VIC).toBe(0);
    const rest: CycleView[] = [];
    for (let cycle = 21; cycle <= 63; cycle++) {
      rig.vic.cycle();
      rest.push({
        ba: (rig.lines.baLow & BA_VIC) !== 0,
        holds: rig.vic.holdsBus,
        bad: rig.vic.badLine,
        address: 0,
        last: 0,
      });
    }
    const cyclesOf = (pick: (c: CycleView) => boolean) => cyclesWhere(rest, pick).map((i) => i + 20);
    expect(cyclesOf((c) => c.ba)).toEqual(range(21, 54));
    expect(cyclesOf((c) => c.holds)).toEqual(range(24, 54));
    expect(cyclesOf((c) => c.bad === 1)).toEqual(range(21, 63));

    const late = createVic();
    late.vic.write(0x11, 0x1b);
    runTo(late.vic, 0x34, 53);
    late.vic.write(0x11, 0x1c);
    const tail: CycleView[] = [];
    for (let cycle = 54; cycle <= 63; cycle++) {
      late.vic.cycle();
      tail.push({
        ba: (late.lines.baLow & BA_VIC) !== 0,
        holds: late.vic.holdsBus,
        bad: late.vic.badLine,
        address: 0,
        last: 0,
      });
    }
    expect(cyclesWhere(tail, (c) => c.ba).map((i) => i + 53)).toEqual([54]);
    expect(cyclesWhere(tail, (c) => c.holds)).toEqual([]);

    const last = createVic();
    last.vic.write(0x11, 0x1b);
    runTo(last.vic, 0x34, 60);
    last.vic.write(0x11, 0x1c);
    const end: CycleView[] = [];
    for (let cycle = 61; cycle <= 63; cycle++) {
      last.vic.cycle();
      end.push({
        ba: (last.lines.baLow & BA_VIC) !== 0,
        holds: last.vic.holdsBus,
        bad: last.vic.badLine,
        address: 0,
        last: 0,
      });
    }
    expect(end.map((c) => c.bad)).toEqual([1, 1, 1]);
    expect(end.some((c) => c.ba)).toBe(false);
  });

  it('cancels a bad line', () => {
    const rig = createVic();
    rig.vic.write(0x11, 0x1b);
    runTo(rig.vic, 0x33, 30);
    expect((rig.lines.baLow & BA_VIC) !== 0).toBe(true);
    expect(rig.vic.holdsBus).toBe(true);
    rig.vic.write(0x11, 0x1c);
    for (let cycle = 31; cycle <= 63; cycle++) {
      rig.vic.cycle();
      expect(rig.lines.baLow & BA_VIC).toBe(0);
      expect(rig.vic.baCount).toBe(0);
      expect(rig.vic.holdsBus).toBe(false);
    }
  });

  it("pulls BA low in a sprite's cycles when its DMA is on", () => {
    const rig = createVic();
    rig.vic.write(REG_SPRITE_ENABLE, 0x01);
    rig.vic.write(REG_SPRITE_Y, 11);
    const view = lineOf(rig, 11, [59, 60]);
    const expected = VIC_CYCLES_6569.filter((row) => row.baSprites.includes(0)).map((row) => row.cycle);
    expect(expected).toEqual(range(55, 59));
    expect(cyclesWhere(view, (c) => c.ba)).toEqual(expected);
    expect(cyclesWhere(view, (c) => c.holds)).toEqual(range(58, 59));
  });

  it('keeps the bad line, DEN and BA count through flush() and adopt()', () => {
    const a = createVic();
    a.vic.write(0x11, 0x1b);
    runTo(a.vic, 0x33, 20);
    a.vic.flush();
    const b = createVic();
    new Uint8Array(b.vic.block).set(new Uint8Array(a.vic.block));
    b.vic.write(0x11, 0x1b);
    b.vic.adopt();
    for (let i = 0; i < 100; i++) {
      a.vic.cycle();
      b.vic.cycle();
      expect((b.lines.baLow & BA_VIC) !== 0).toBe((a.lines.baLow & BA_VIC) !== 0);
      expect(b.vic.holdsBus).toBe(a.vic.holdsBus);
    }
  });
});
