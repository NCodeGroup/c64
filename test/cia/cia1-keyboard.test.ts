// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { JOYSTICK_BITS, KEY_MATRIX, type MatrixKey } from '../../packages/web/src/lookups/keyboard.ts';
import {
  CR_PBON,
  CR_START,
  CR_TOGGLE,
  REG_CRA,
  REG_DDRA,
  REG_DDRB,
  REG_PRA,
  REG_PRB,
} from '../../packages/core/src/cia/cia.ts';
import { Cia1 } from '../../packages/core/src/cia/cia1.ts';
import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import {
  INPUT_JOY1,
  INPUT_JOY2,
  INPUT_KEYS_HI,
  INPUT_KEYS_LO,
  INPUT_SPECIAL,
  Input,
  SPECIAL_RESTORE,
  SPECIAL_SHIFT_LOCK,
} from '../../packages/core/src/input/input.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CIA1_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  INP_FOURCC,
  INP_SIZE,
  INP_VERSION,
  INP_WORD_COUNT,
} from '../../packages/core/src/state/layout.ts';

const throwingHandler: EventHandler = {
  dispatch(slot: number): void {
    throw new Error(`unexpected event in slot ${slot}`);
  },
};

function createRig(): { cia: Cia1; input: Input } {
  const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), throwingHandler);
  const input = new Input(createBlock(INP_FOURCC, INP_VERSION, INP_SIZE), clock);
  const cia = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock, input);
  return { cia, input };
}

/** The input words with the keys at these positions down, each `[pa, pb]`. */
function keyWords(...positions: ReadonlyArray<readonly [number, number]>): Int32Array {
  const words = new Int32Array(INP_WORD_COUNT);
  for (const [pa, pb] of positions) {
    if (pa < 4) words[INPUT_KEYS_LO]! |= 1 << (pa * 8 + pb);
    else words[INPUT_KEYS_HI]! |= 1 << ((pa - 4) * 8 + pb);
  }
  return words;
}

function keys(...names: MatrixKey[]): Int32Array {
  return keyWords(...names.map((name) => KEY_MATRIX[name]));
}

/** Latches the words at once, as the slot INPUT_LATCH would at the next cycle boundary. */
function hold(input: Input, words: Int32Array): void {
  input.set(words);
  input.latch();
}

/** Port A drives the lines of `select` low and port B is all inputs; returns what port B reads. */
function scanB(cia: Cia1, select: number): number {
  cia.write(REG_DDRA, 0xff);
  cia.write(REG_PRA, ~select & 0xff);
  cia.write(REG_DDRB, 0x00);
  return cia.read(REG_PRB);
}

/** Port B drives the lines of `select` low and port A is all inputs; returns what port A reads. */
function scanA(cia: Cia1, select: number): number {
  cia.write(REG_DDRB, 0xff);
  cia.write(REG_PRB, ~select & 0xff);
  cia.write(REG_DDRA, 0x00);
  return cia.read(REG_PRA);
}

describe('CIA 1 and the keyboard', () => {
  it('reads each matrix position on port B with its port A line low, and nothing on the other lines', () => {
    const { cia, input } = createRig();
    for (let pa = 0; pa < 8; pa++) {
      for (let pb = 0; pb < 8; pb++) {
        hold(input, keyWords([pa, pb]));
        expect(scanB(cia, 1 << pa), `pa ${pa} pb ${pb}`).toBe(~(1 << pb) & 0xff);
        expect(scanB(cia, ~(1 << pa) & 0xff), `pa ${pa} pb ${pb}, other lines`).toBe(0xff);
      }
    }
  });

  it('reads each matrix position on port A with its port B line low', () => {
    const { cia, input } = createRig();
    for (let pa = 0; pa < 8; pa++) {
      for (let pb = 0; pb < 8; pb++) {
        hold(input, keyWords([pa, pb]));
        expect(scanA(cia, 1 << pb), `pa ${pa} pb ${pb}`).toBe(~(1 << pa) & 0xff);
      }
    }
  });

  it('reads the fourth key of a rectangle of three as down', () => {
    const { cia, input } = createRig();
    const [paS, pbS] = KEY_MATRIX.S;
    const [paD, pbD] = KEY_MATRIX.D;
    const [paF, pbF] = KEY_MATRIX.F;
    expect([paF, pbF]).toEqual([paD, pbS]);
    hold(input, keys('A', 'S'));
    expect(scanB(cia, 1 << paF)).toBe(0xff);
    hold(input, keys('A', 'S', 'D'));
    expect(scanB(cia, 1 << paF)).toBe(~((1 << pbD) | (1 << pbF)) & 0xff);
    expect(scanB(cia, 1 << paS)).toBe(~((1 << pbD) | (1 << pbS)) & 0xff);
  });

  it('closes LEFT SHIFT with SHIFT LOCK, and leaves RESTORE out of the matrix', () => {
    const { cia, input } = createRig();
    const [paShift, pbShift] = KEY_MATRIX.LEFT_SHIFT;
    const words = new Int32Array(INP_WORD_COUNT);
    words[INPUT_SPECIAL] = SPECIAL_SHIFT_LOCK;
    hold(input, words);
    expect(scanB(cia, 1 << paShift)).toBe(~(1 << pbShift) & 0xff);
    expect(scanB(cia, ~(1 << paShift) & 0xff)).toBe(0xff);
    words[INPUT_SPECIAL] = SPECIAL_RESTORE;
    hold(input, words);
    expect(scanB(cia, 0xff)).toBe(0xff);
    expect(scanA(cia, 0xff)).toBe(0xff);
  });

  it('pulls port A low with control port 2 and port B with control port 1, through the matrix too', () => {
    const { cia, input } = createRig();
    const joy2 = new Int32Array(INP_WORD_COUNT);
    joy2[INPUT_JOY2] = 1 << JOYSTICK_BITS.fire;
    hold(input, joy2);
    expect(scanB(cia, 0)).toBe(0xff);
    expect(cia.read(REG_PRA)).toBe(~(1 << JOYSTICK_BITS.fire) & 0xff);
    const withM = keys('M');
    withM[INPUT_JOY2] = 1 << JOYSTICK_BITS.fire;
    hold(input, withM);
    expect(scanB(cia, 0)).toBe(~(1 << KEY_MATRIX.M[1]) & 0xff);

    const with3 = keys('DIGIT_3');
    with3[INPUT_JOY1] = 1 << JOYSTICK_BITS.up;
    hold(input, with3);
    expect(scanA(cia, 0)).toBe(~(1 << KEY_MATRIX.DIGIT_3[0]) & 0xff);
    expect(cia.read(REG_PRB)).toBe(~(1 << JOYSTICK_BITS.up) & 0xff);
  });

  it('gives PB6 to timer A over the keys', () => {
    const { cia, input } = createRig();
    const [paF5, pbF5] = KEY_MATRIX.F5;
    hold(input, keys('F5'));
    expect(scanB(cia, 1 << paF5)).toBe(~(1 << pbF5) & 0xff);
    cia.write(REG_CRA, CR_START | CR_PBON | CR_TOGGLE);
    expect(cia.read(REG_PRB)).toBe(0xff);
  });

  it('reads an input block of its own with nothing held when it is given none', () => {
    const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), throwingHandler);
    const cia = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock);
    expect(cia.input).toBeInstanceOf(Input);
    expect([...cia.input.words]).toEqual(new Array(INP_WORD_COUNT).fill(0));
    expect(scanB(cia, 0xff)).toBe(0xff);
  });
});

/** The port setups of VICE's `CIA/ciaports`, each `[DDRA, PRA, DDRB, PRB]` (c64-keyboard-matrix.md, "Both ports"). */
const CIAPORTS_SETUPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0xff, 0x00, 0x00, 0x00],
  [0x00, 0x00, 0xff, 0x00],
  [0x00, 0x00, 0x00, 0x00],
  [0xff, 0x00, 0xff, 0x00],
  [0xff, 0x00, 0xff, 0xff],
  [0xff, 0xff, 0xff, 0x00],
  [0xff, 0xff, 0xff, 0xff],
];

/** Sets the ports as each setup of `CIA/ciaports` does and reads `$DC00` and `$DC01` after it. */
function ciaports(cia: Cia1): number[] {
  const read: number[] = [];
  for (const [ddra, pra, ddrb, prb] of CIAPORTS_SETUPS) {
    cia.write(REG_DDRA, ddra);
    cia.write(REG_DDRB, ddrb);
    cia.write(REG_PRA, pra);
    cia.write(REG_PRB, prb);
    read.push(cia.read(REG_PRA), cia.read(REG_PRB));
  }
  return read;
}

describe('CIA 1 with port B outputs at 1 on the matrix, as VICE models it', () => {
  it("reads what VICE's CIA/ciaports expects for each key it holds", () => {
    const lock = new Int32Array(INP_WORD_COUNT);
    lock[INPUT_SPECIAL] = SPECIAL_SHIFT_LOCK;
    const rightAndLock = keys('RIGHT_SHIFT');
    rightAndLock[INPUT_SPECIAL] = SPECIAL_SHIFT_LOCK;
    const cases: ReadonlyArray<readonly [string, Int32Array, number[]]> = [
      ['SPACE', keys('SPACE'), [0x00, 0xef, 0x7f, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0xff, 0x7f, 0x00, 0xff, 0xff]],
      ['SHIFT LOCK', lock, [0x00, 0x7f, 0xfd, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0x7f, 0xfd, 0x00, 0xff, 0xff]],
      [
        'LEFT SHIFT',
        keys('LEFT_SHIFT'),
        [0x00, 0x7f, 0xfd, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0xff, 0xfd, 0x00, 0xff, 0xff],
      ],
      [
        'RIGHT SHIFT',
        keys('RIGHT_SHIFT'),
        [0x00, 0xef, 0xbf, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0xff, 0xbf, 0x00, 0xff, 0xff],
      ],
      [
        'both SHIFTs',
        keys('LEFT_SHIFT', 'RIGHT_SHIFT'),
        [0x00, 0x6f, 0xbd, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0xff, 0xbd, 0x00, 0xff, 0xff],
      ],
      [
        'RIGHT SHIFT and SHIFT LOCK',
        rightAndLock,
        [0x00, 0x6f, 0xbd, 0x00, 0xff, 0xff, 0x00, 0x00, 0x00, 0x7f, 0xbd, 0x00, 0xff, 0xff],
      ],
    ];
    const { cia, input } = createRig();
    for (const [name, words, expected] of cases) {
      hold(input, words);
      expect(ciaports(cia), name).toEqual(expected);
    }
  });

  it('pulls a port B output at 1 low only when its line joins two port A outputs at 0', () => {
    const { cia, input } = createRig();
    const [paSpace, pbSpace] = KEY_MATRIX.SPACE;
    const [paShift, pbShift] = KEY_MATRIX.RIGHT_SHIFT;
    expect(pbShift).toBe(pbSpace);
    hold(input, keys('SPACE', 'RIGHT_SHIFT'));
    cia.write(REG_DDRA, 0xff);
    cia.write(REG_DDRB, 0xff);
    cia.write(REG_PRB, 0xff);
    cia.write(REG_PRA, 0x00);
    expect(cia.read(REG_PRB)).toBe(~(1 << pbSpace) & 0xff);
    cia.write(REG_PRA, ~(1 << paSpace) & 0xff);
    expect(cia.read(REG_PRA)).toBe(~((1 << paSpace) | (1 << paShift)) & 0xff);
    expect(cia.read(REG_PRB)).toBe(0xff);
  });

  it('drops the ghosts on port A of a port B line that reaches a port B output at 1', () => {
    const { cia, input } = createRig();
    const [paS, pbS] = KEY_MATRIX.S;
    const [paD] = KEY_MATRIX.D;
    hold(input, keys('A', 'S', 'D'));
    expect(scanA(cia, 1 << pbS)).toBe(~(1 << paS) & 0xff);
    cia.write(REG_DDRB, 1 << pbS);
    expect(cia.read(REG_PRA)).toBe(~((1 << paS) | (1 << paD)) & 0xff);
  });
});
