// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { ADDRESS_ECM_MASK, ADDRESS_MIX_HIGH, ADDRESS_MIX_LOW } from '../../packages/core/src/vic/vic.ts';
import { byteAt, colorAt, createVic, OPCODE_NIBBLE, runTo, type VicRig } from './helpers.ts';

interface Access {
  /** The address of the first-phase access. */
  phi1: number;
  /** The address of the c-access's read, or -1 when the cycle made none. */
  phi2: number;
  /** The colour RAM address the c-access read, or -1. */
  color: number;
  /** `lastPhi1` after the step. */
  last: number;
}

/** Runs to the end of the line before `line`, then steps its 63 cycles and returns the accesses of each. */
function stepLine(rig: VicRig, line: number): Access[] {
  const { vic } = rig;
  const before = line === 0 ? 311 : line - 1;
  if (!(vic.line === before && vic.lineCycle === 63)) runTo(vic, before, 63);
  const result: Access[] = [];
  for (let i = 0; i < 63; i++) result.push(stepOne(rig));
  return result;
}

/** Steps one cycle and returns its accesses. */
function stepOne(rig: VicRig): Access {
  const { vic, memory } = rig;
  memory.addresses.length = 0;
  memory.colorAddresses.length = 0;
  vic.cycle();
  expect(memory.addresses.length).toBe(1 + memory.colorAddresses.length);
  return {
    phi1: memory.addresses[0]!,
    phi2: memory.colorAddresses.length > 0 ? memory.addresses[1]! : -1,
    color: memory.colorAddresses.length > 0 ? memory.colorAddresses[0]! : -1,
    last: vic.lastPhi1,
  };
}

/** The cycles `from` to `to` of a line's accesses, picked by `pick`. */
function cycles(view: Access[], from: number, to: number, pick: (a: Access) => number): number[] {
  const result: number[] = [];
  for (let cycle = from; cycle <= to; cycle++) result.push(pick(view[cycle - 1]!));
  return result;
}

function range(from: number, to: number, map: (n: number) => number): number[] {
  const result: number[] = [];
  for (let n = from; n <= to; n++) result.push(map(n));
  return result;
}

const MIX_WRITE_CYCLE = 30; // the cycle of the write to $D011 in the tests of the mixed address
const MIX_VMLI = MIX_WRITE_CYCLE + 1 - 16; // the g-accesses start in cycle 16, so the step after the write reads 15

/**
 * The address of the g-access in the step after a write of `to` to `$D011` in cycle MIX_WRITE_CYCLE of `line`, with
 * `$D018` `memptr` and `$D011` `from` before it. The tests' memory has the character ROM at $1000 to $1FFF.
 */
function gAfterWrite(memptr: number, from: number, to: number, line: number): number {
  const rig = createVic();
  rig.vic.write(0x18, memptr);
  rig.vic.write(0x11, from);
  runTo(rig.vic, line, MIX_WRITE_CYCLE);
  rig.vic.write(0x11, to);
  return stepOne(rig).phi1;
}

describe('Vic display unit', () => {
  it('counts VC and RC over the 25 rows of a text screen (Bauer 3.7)', () => {
    const { vic } = createVic();
    vic.write(0x18, 0x14);
    vic.write(0x11, 0x1b);
    runTo(vic, 311, 63);
    for (let row = 0; row < 25; row++) {
      const first = 0x33 + 8 * row;
      runTo(vic, first, 14);
      expect([vic.vc, vic.vmli, vic.rc, vic.displayState], `row ${row}`).toEqual([40 * row, 0, 0, 1]);
      runTo(vic, first, 58);
      expect([vic.vc, vic.vcBase, vic.vmli, vic.rc], `row ${row}`).toEqual([40 * row + 40, 40 * row, 40, 1]);
      for (let k = 1; k < 7; k++) {
        runTo(vic, first + k, 14);
        expect(vic.vc, `row ${row} line ${k}`).toBe(40 * row);
        runTo(vic, first + k, 58);
        expect([vic.rc, vic.displayState], `row ${row} line ${k}`).toEqual([k + 1, 1]);
      }
      runTo(vic, first + 7, 58);
      expect([vic.rc, vic.displayState, vic.vcBase], `row ${row}`).toEqual([7, 0, 40 * row + 40]);
    }
    expect(vic.vcBase).toBe(1000);
    runTo(vic, 0, 1);
    expect(vic.vcBase).toBe(0);
  });

  it('reads the idle address in the g-accesses outside the display (Bauer 3.7)', () => {
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x1b);
    for (const line of [0x20, 0x32, 0xfb, 0x10f]) {
      const view = stepLine(rig, line);
      expect(
        cycles(view, 16, 55, (a) => a.phi1),
        `line ${line}`,
      ).toEqual(range(16, 55, () => 0x3fff));
      expect(
        cycles(view, 1, 63, (a) => a.phi2),
        `line ${line}`,
      ).toEqual(range(1, 63, () => -1));
    }
  });

  it('reads the c-accesses and g-accesses of a bad line and the line after it in text mode', () => {
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x1b);
    const bad = stepLine(rig, 0x33);
    expect(cycles(bad, 1, 14, (a) => a.phi2)).toEqual(range(1, 14, () => -1));
    expect(cycles(bad, 15, 54, (a) => a.phi2)).toEqual(range(15, 54, (k) => 0x0400 + k - 15));
    expect(cycles(bad, 15, 54, (a) => a.color)).toEqual(range(15, 54, (k) => k - 15));
    expect(cycles(bad, 55, 63, (a) => a.phi2)).toEqual(range(55, 63, () => -1));
    expect(cycles(bad, 16, 55, (a) => a.phi1)).toEqual(range(16, 55, (k) => 0x1000 | (byteAt(0x0400 + k - 16) << 3)));
    for (const a of bad) expect(a.last).toBe(byteAt(a.phi1));
    expect([...rig.vic.videoMatrix]).toEqual(range(0, 39, (i) => byteAt(0x0400 + i)));
    expect([...rig.vic.colorLine]).toEqual(range(0, 39, (i) => colorAt(i)));

    const after = stepLine(rig, 0x34);
    expect(cycles(after, 1, 63, (a) => a.phi2)).toEqual(range(1, 63, () => -1));
    expect(cycles(after, 16, 55, (a) => a.phi1)).toEqual(
      range(16, 55, (k) => 0x1000 | (byteAt(0x0400 + k - 16) << 3) | 1),
    );
  });

  it('holds address lines 9 and 10 low in the g-accesses of ECM text mode', () => {
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x5b);
    stepLine(rig, 0x33);
    const after = stepLine(rig, 0x34);
    expect(cycles(after, 16, 55, (a) => a.phi1)).toEqual(
      range(16, 55, (k) => (0x1000 | (byteAt(0x0400 + k - 16) << 3) | 1) & 0x39ff),
    );
  });

  it('reads the c-accesses and g-accesses of a bad line and the line after it in bitmap mode', () => {
    const rig = createVic();
    rig.vic.write(0x18, 0x18);
    rig.vic.write(0x11, 0x3b);
    const bad = stepLine(rig, 0x3b);
    expect(cycles(bad, 15, 54, (a) => a.phi2)).toEqual(range(15, 54, (k) => 0x0400 + 40 + k - 15));
    expect(cycles(bad, 15, 54, (a) => a.color)).toEqual(range(15, 54, (k) => 40 + k - 15));
    expect(cycles(bad, 16, 55, (a) => a.phi1)).toEqual(range(16, 55, (k) => 0x2000 | ((40 + k - 16) << 3)));
    for (const a of bad) expect(a.last).toBe(byteAt(a.phi1));

    const after = stepLine(rig, 0x3c);
    expect(cycles(after, 1, 63, (a) => a.phi2)).toEqual(range(1, 63, () => -1));
    expect(cycles(after, 16, 55, (a) => a.phi1)).toEqual(range(16, 55, (k) => 0x2000 | ((40 + k - 16) << 3) | 1));
  });

  it('mixes the addresses in the step after a write that clears BMM onto the character ROM (Q11)', () => {
    // Line $34, the second of row 0: the text address $1000 is in the character ROM, the bitmap address $0000 is not.
    const text = 0x1000 | (byteAt(0x0400 + MIX_VMLI) << 3) | 1;
    const bitmap = (MIX_VMLI << 3) | 1;
    expect(gAfterWrite(0x14, 0x3b, 0x1b, 0x34)).toBe((text & ADDRESS_MIX_HIGH) | (bitmap & ADDRESS_MIX_LOW));
  });

  it('mixes the addresses in the step after a write that sets BMM onto the character ROM (Q11)', () => {
    // Line $9C, the second of row 13: VC from 520 puts the bitmap address at $1000 and up, the text address is $0800.
    const vc = 520 + MIX_VMLI;
    const bitmap = (vc << 3) | 1;
    const text = 0x0800 | (byteAt(0x0400 + vc) << 3) | 1;
    expect(gAfterWrite(0x12, 0x1b, 0x3b, 0x9c)).toBe((bitmap & ADDRESS_MIX_HIGH) | (text & ADDRESS_MIX_LOW));
  });

  it('reads the bitmap address in the step after a write that changes BMM off the character ROM (Q11)', () => {
    // The written text address $0800 is not in the character ROM, the bitmap address from $1000 is.
    expect(gAfterWrite(0x12, 0x3b, 0x1b, 0x9c)).toBe(((520 + MIX_VMLI) << 3) | 1);
  });

  it('reads the bitmap address in the step after a write that changes BMM within the character ROM (Q11)', () => {
    // Both the text address $1000 and the bitmap address from $1000 are in the character ROM.
    expect(gAfterWrite(0x14, 0x1b, 0x3b, 0x9c)).toBe(((520 + MIX_VMLI) << 3) | 1);
  });

  it('holds address lines 9 and 10 low in the mixed address with ECM set (Q11)', () => {
    // Line $44, the second of row 2: the character's bits 6 and 7 set address lines 9 and 10 of the text address.
    const vc = 80 + MIX_VMLI;
    const text = 0x1000 | (byteAt(0x0400 + vc) << 3) | 1;
    const bitmap = (vc << 3) | 1;
    const mixed = (text & ADDRESS_MIX_HIGH) | (bitmap & ADDRESS_MIX_LOW);
    expect([mixed, gAfterWrite(0x14, 0x7b, 0x5b, 0x44)]).toEqual([0x12f9, mixed & ADDRESS_ECM_MASK]);
  });

  it('makes a bad line in the middle of a line with a write to $D011 (Bauer 3.7, Q7)', () => {
    const rig = createVic();
    const { vic, memory } = rig;
    vic.write(0x18, 0x14);
    vic.write(0x11, 0x1b);
    runTo(vic, 0x31, 20);
    expect([vic.displayState, vic.badLine, vic.vc, vic.vmli]).toEqual([0, 0, 0, 0]);
    vic.write(0x11, 0x19);
    const rest: Access[] = [];
    for (let cycle = 21; cycle <= 63; cycle++) {
      rest.push(stepOne(rig));
      if (cycle === 21) expect(vic.displayState).toBe(1);
    }
    const at = (cycle: number) => rest[cycle - 21]!;
    expect(range(21, 55, (k) => at(k).phi1)).toEqual([
      0x3fff,
      0x17f8,
      0x17f8,
      0x17f8,
      ...range(25, 55, (k) => 0x1000 | (byteAt(0x0400 + k - 22) << 3)),
    ]);
    expect(range(21, 63, (k) => at(k).phi2)).toEqual([
      -1,
      -1,
      -1,
      ...range(24, 54, (k) => 0x0400 + k - 21),
      ...range(55, 63, () => -1),
    ]);
    expect(memory.opcodeReads).toBe(3);
    expect([...vic.videoMatrix.subarray(0, 4)]).toEqual([0xff, 0xff, 0xff, byteAt(0x0403)]);
    expect([...vic.colorLine.subarray(0, 34)]).toEqual([
      OPCODE_NIBBLE,
      OPCODE_NIBBLE,
      OPCODE_NIBBLE,
      ...range(3, 33, (i) => colorAt(i)),
    ]);
    expect([vic.vc, vic.vmli, vic.rc]).toEqual([34, 34, 1]);
  });
});
