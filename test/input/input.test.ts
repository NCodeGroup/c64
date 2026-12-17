// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { NMI_CIA2, NMI_RESTORE } from '../../packages/core/src/clock/lines.ts';
import {
  INPUT_KEYS_LO,
  INPUT_SPECIAL,
  Input,
  POT_PLUGGED,
  potLines,
  SPECIAL_RESTORE,
} from '../../packages/core/src/input/input.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CIA1_FOURCC,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  INP_FOURCC,
  INP_SIZE,
  INP_VERSION,
  INP_WORD_COUNT,
  INP_WORDS,
  SLOT_INPUT_LATCH,
} from '../../packages/core/src/state/layout.ts';

class LatchEvents implements EventHandler {
  input: Input | null = null;

  dispatch(slot: number): void {
    if (slot !== SLOT_INPUT_LATCH) throw new Error(`unexpected event in slot ${slot}`);
    this.input!.latch();
  }
}

function createInput(): { input: Input; clock: Clock } {
  const events = new LatchEvents();
  const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), events);
  const input = new Input(createBlock(INP_FOURCC, INP_VERSION, INP_SIZE), clock);
  events.input = input;
  return { input, clock };
}

function wordsWith(index: number, value: number): Int32Array {
  const words = new Int32Array(INP_WORD_COUNT);
  words[index] = value;
  return words;
}

describe('Input', () => {
  it('rejects a block of another chip', () => {
    const { clock } = createInput();
    expect(() => new Input(createBlock(CIA1_FOURCC, CIA_VERSION, INP_SIZE), clock)).toThrow(/'CIA1', expected 'INP '/);
  });

  it('refuses an input block that is not sixteen words', () => {
    const { input } = createInput();
    expect(() => input.set(new Int32Array(15))).toThrow(RangeError);
    expect(() => input.set(new Int32Array(15))).toThrow(/15 words, expected 16/);
    expect(() => input.set(new Int32Array(17))).toThrow(/17 words, expected 16/);
  });

  it('latches a copy of the words through the slot INPUT_LATCH at the current cycle', () => {
    const { input, clock } = createInput();
    clock.cycle = 9;
    const words = wordsWith(INPUT_KEYS_LO, 0x20);
    input.set(words);
    words[INPUT_KEYS_LO] = 0x40;
    expect(clock.due[SLOT_INPUT_LATCH]).toBe(9);
    expect(input.words[INPUT_KEYS_LO]).toBe(0);
    clock.runDue(9);
    expect(input.words[INPUT_KEYS_LO]).toBe(0x20);
    expect(new Int32Array(input.block)[INP_WORDS / 4 + INPUT_KEYS_LO]).toBe(0x20);
    expect(clock.due[SLOT_INPUT_LATCH]).toBe(Number.POSITIVE_INFINITY);
  });

  it('holds bit 1 of the NMI line while RESTORE is latched, and leaves the other bits alone', () => {
    const { input, clock } = createInput();
    clock.lines.nmiLine = NMI_CIA2;
    input.set(wordsWith(INPUT_SPECIAL, SPECIAL_RESTORE));
    clock.runDue(0);
    expect(clock.lines.nmiLine).toBe(NMI_CIA2 | NMI_RESTORE);
    input.set(new Int32Array(INP_WORD_COUNT));
    clock.runDue(0);
    expect(clock.lines.nmiLine).toBe(NMI_CIA2);
  });

  it('powers on with nothing held and RESTORE off the NMI line', () => {
    const { input, clock } = createInput();
    clock.lines.nmiLine = NMI_CIA2;
    const words = wordsWith(INPUT_SPECIAL, SPECIAL_RESTORE);
    words[INPUT_KEYS_LO] = 0x20;
    input.set(words);
    clock.runDue(0);
    input.powerOn();
    expect([...input.words]).toEqual(new Array(INP_WORD_COUNT).fill(0));
    expect(clock.lines.nmiLine).toBe(NMI_CIA2);
  });
});

// Two I_POT words with something plugged in: port 1's POTX $12 and POTY $34, port 2's POTX $56 and POTY $78.
const PORT1 = POT_PLUGGED | 0x3412;
const PORT2 = POT_PLUGGED | 0x7856;

describe('potLines', () => {
  it("gives control port 1's counts while PA7 is 0 and PA6 is 1", () => {
    expect(potLines(0x7f, PORT1, PORT2)).toBe(0x3412);
  });

  it("gives control port 2's counts while PA6 is 0 and PA7 is 1", () => {
    expect(potLines(0xbf, PORT1, PORT2)).toBe(0x7856);
  });

  it("ANDs both ports' counts while PA7 and PA6 are both 0", () => {
    expect(potLines(0x3f, PORT1, PORT2)).toBe(0x3012);
  });

  it('gives $FF on both lines while PA7 and PA6 are both 1', () => {
    expect(potLines(0xff, PORT1, PORT2)).toBe(0xffff);
  });

  it('gives $FF on both lines of a selected port with nothing plugged in', () => {
    expect(potLines(0x7f, 0x3412, PORT2)).toBe(0xffff);
  });
});
