// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { CTL_INPUT_FIRST, CTL_INPUT_WORDS, I_JOY1, I_KEYS_LO, I_SEQ } from '../../packages/core/src/protocol/layout.ts';
import { InputBlock } from '../../packages/web/src/input/input-block.ts';

const KEYS = 0x400;
const JOYSTICK = 0x10;
/** The last word of the input block, the highest `ctl` word a device sets. */
const LAST_WORD = CTL_INPUT_FIRST + CTL_INPUT_WORDS - 1;
/** A word between I_KEYS_LO and I_KEYS_HI, which is no whole number. */
const FRACTIONAL_WORD = I_KEYS_LO + 0.5;

function setUp(): { block: InputBlock; sent: Int32Array[] } {
  const sent: Int32Array[] = [];
  return { block: new InputBlock((words) => sent.push(words)), sent };
}

describe('InputBlock', () => {
  it('sends the sixteen words with the word a device set', () => {
    const { block, sent } = setUp();
    block.set([[I_KEYS_LO, KEYS]]);
    const words = new Int32Array(CTL_INPUT_WORDS);
    words[I_KEYS_LO - CTL_INPUT_FIRST] = KEYS;
    expect(sent).toEqual([words]);
  });

  it('keeps the words another device set', () => {
    const { block, sent } = setUp();
    block.set([[I_JOY1, JOYSTICK]]);
    block.set([[I_KEYS_LO, KEYS]]);
    expect(sent[1]?.[I_JOY1 - CTL_INPUT_FIRST]).toBe(JOYSTICK);
  });

  it('sends nothing when no word changes', () => {
    const { block, sent } = setUp();
    block.set([[I_KEYS_LO, KEYS]]);
    block.set([[I_KEYS_LO, KEYS]]);
    expect(sent).toHaveLength(1);
  });

  it('sends a copy of its words', () => {
    const { block, sent } = setUp();
    block.set([[I_KEYS_LO, KEYS]]);
    (sent[0] as Int32Array)[I_KEYS_LO - CTL_INPUT_FIRST] = 0;
    block.set([[I_JOY1, JOYSTICK]]);
    expect(sent[1]?.[I_KEYS_LO - CTL_INPUT_FIRST]).toBe(KEYS);
  });

  it('refuses the sequence word', () => {
    const { block } = setUp();
    expect(() => block.set([[I_SEQ, 1]])).toThrow(RangeError);
  });

  it('refuses a word past the block', () => {
    const { block } = setUp();
    expect(() => block.set([[CTL_INPUT_FIRST + CTL_INPUT_WORDS, 1]])).toThrow(RangeError);
  });

  it('sends the last word of the block', () => {
    const { block, sent } = setUp();
    block.set([[LAST_WORD, KEYS]]);
    expect(sent[0]?.[LAST_WORD - CTL_INPUT_FIRST]).toBe(KEYS);
  });

  it('refuses a word that is not a whole number, sending nothing', () => {
    const { block, sent } = setUp();
    expect(() => block.set([[FRACTIONAL_WORD, KEYS]])).toThrow(RangeError);
    expect(sent).toEqual([]);
  });

  it('sets no word of changes that hold a word it refuses', () => {
    const { block, sent } = setUp();
    expect(() =>
      block.set([
        [I_KEYS_LO, KEYS],
        [I_SEQ, 1],
      ]),
    ).toThrow(RangeError);
    block.set([[I_KEYS_LO, 0]]);
    expect(sent).toEqual([]);
  });
});
