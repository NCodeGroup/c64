// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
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
const FIRST_G_CYCLE = 16; // the 6569's first and last g-accesses (packages/core/src/lookups/vic-cycles.ts)
const LAST_G_CYCLE = 55;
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
    // Line $34, the second of row 0 (RC 1), VC 15: the written text address, $1000 | byteAt($040F) << 3 | 1 =
    // $1000 | $0B << 3 | 1 = $1059, is in the character ROM, and the bitmap address, 15 << 3 | 1 = $0079, is not.
    // Bits 8 to 13 of the first and the low eight bits of the second: $1000 | $79.
    expect(gAfterWrite(0x14, 0x3b, 0x1b, 0x34)).toBe(0x1079);
  });

  it('mixes the addresses in the step after a write that sets BMM onto the character ROM (Q11)', () => {
    // Line $9C, the second of row 13 (RC 1), VC 520 + 15 = $217: the written bitmap address, $217 << 3 | 1 = $10B9,
    // is in the character ROM, and the text address, $0800 | byteAt($0617) << 3 | 1 = $0800 | $11 << 3 | 1 = $0889,
    // is not. Bits 8 to 13 of the first and the low eight bits of the second: $1000 | $89.
    expect(gAfterWrite(0x12, 0x1b, 0x3b, 0x9c)).toBe(0x1089);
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
    // Line $44, the second of row 2 (RC 1), VC 80 + 15 = $5F: the written text address, $1000 | byteAt($045F) << 3 | 1
    // = $1000 | $5B << 3 | 1 = $12D9, is in the character ROM, and the bitmap address, $5F << 3 | 1 = $02F9, is not.
    // Bits 8 to 13 of the first and the low eight bits of the second: $1200 | $F9 = $12F9, whose line 9 the
    // character's bit 6 sets; ECM's mask, $39FF, holds lines 9 and 10 low: $10F9.
    expect(gAfterWrite(0x14, 0x7b, 0x5b, 0x44)).toBe(0x10f9);
  });

  it('holds address lines 9 and 10 low in the step after a write that clears ECM (Q13)', () => {
    // Line $44, the second of row 2 (RC 1), VC 80 + 15 = $5F, in bitmap mode with $D018 $18: the bitmap address,
    // $2000 | $5F << 3 | 1 = $22F9, with ECM's mask, $39FF, since the delayed $D011 has ECM: $20F9.
    expect(gAfterWrite(0x18, 0x7b, 0x3b, 0x44)).toBe(0x20f9);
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
      0x38ff,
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

  it('reads $38FF in the g-access of the step that finds a bad line condition in idle state (Q17)', () => {
    // Line $31 has no bad line with YSCROLL 3. YSCROLL 1, written in cycle 20, makes one: the step of cycle 21 finds
    // the condition in idle state, the cycle that triggers a DMA delay, and enters display state at its end.
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x1b);
    runTo(rig.vic, 0x31, 20);
    rig.vic.write(0x11, 0x19);
    expect(stepOne(rig).phi1).toBe(0x38ff);
  });

  it('reads $38FF in that step with ECM set, whose mask leaves the address as it is (Q17)', () => {
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x5b);
    runTo(rig.vic, 0x31, 20);
    rig.vic.write(0x11, 0x59);
    expect(stepOne(rig).phi1).toBe(0x38ff);
  });

  it('reads $38FF in the g-access of cycle 16, the first of the cycles 16 to 55 (Q17)', () => {
    // YSCROLL 1, written in cycle 15 of line $31, makes a bad line: the step of cycle 16, the table's first g-access,
    // finds the condition in idle state.
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x1b);
    runTo(rig.vic, 0x31, FIRST_G_CYCLE - 1);
    rig.vic.write(0x11, 0x19);
    const access = stepOne(rig);
    expect([rig.vic.lineCycle, access.phi1]).toEqual([FIRST_G_CYCLE, 0x38ff]);
  });

  it('reads $38FF in the g-access of cycle 55, the last of the cycles 16 to 55 (Q17)', () => {
    // YSCROLL 1, written in cycle 54 of line $31, makes a bad line: the step of cycle 55, the table's last g-access and
    // the first after the cycles in which a bad line pulls BA low, finds the condition in idle state.
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x1b);
    runTo(rig.vic, 0x31, LAST_G_CYCLE - 1);
    rig.vic.write(0x11, 0x19);
    const access = stepOne(rig);
    expect([rig.vic.lineCycle, access.phi1]).toEqual([LAST_G_CYCLE, 0x38ff]);
  });

  it('keeps the byte it read at $38FF in that step as the last VIC byte (Q17)', () => {
    const rig = createVic();
    rig.vic.write(0x18, 0x14);
    rig.vic.write(0x11, 0x1b);
    runTo(rig.vic, 0x31, 20);
    rig.vic.write(0x11, 0x19);
    expect(stepOne(rig).last).toBe(byteAt(0x38ff));
  });
});
