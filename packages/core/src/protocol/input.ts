// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { CTL_INPUT_FIRST, CTL_INPUT_WORDS, I_SEQ, INPUT_SEQ_STEP } from './layout.ts';

// The keyboard's bits in the input block, which the page sets: the matrix's rows in I_KEYS_LO and I_KEYS_HI, and
// I_SPECIAL's RESTORE and SHIFT LOCK, as the core's input defines them.
export { ROW_BITS, ROWS_PER_WORD } from '../input/matrix.ts';
export { SPECIAL_RESTORE, SPECIAL_SHIFT_LOCK } from '../input/input.ts';

/** How many times `readInput` retries a block that is being written or changed under it. */
export const INPUT_READ_ATTEMPTS = 8;

/**
 * Writes the input block under its sequence lock (the main thread) and returns the block's sequence number, the even
 * value it leaves in word 0; `words[0]` is ignored, the lock owns word 0.
 */
export function writeInput(ctl: Int32Array, words: Int32Array): number {
  if (words.length !== CTL_INPUT_WORDS) {
    throw new RangeError(`the input block has ${CTL_INPUT_WORDS} words, not ${words.length}`);
  }
  const s = Atomics.load(ctl, I_SEQ) & ~1;
  Atomics.store(ctl, I_SEQ, (s + 1) | 0);
  for (let i = 1; i < CTL_INPUT_WORDS; i++) {
    Atomics.store(ctl, CTL_INPUT_FIRST + i, words[i] as number);
  }
  const seq = (s + INPUT_SEQ_STEP) | 0;
  Atomics.store(ctl, I_SEQ, seq);
  return seq;
}

/** Copies a consistent input block into `out` (the Worker); false when none was read in `INPUT_READ_ATTEMPTS` tries. */
export function readInput(ctl: Int32Array, out: Int32Array): boolean {
  if (out.length !== CTL_INPUT_WORDS) {
    throw new RangeError(`the input block has ${CTL_INPUT_WORDS} words, not ${out.length}`);
  }
  for (let attempt = 0; attempt < INPUT_READ_ATTEMPTS; attempt++) {
    const s1 = Atomics.load(ctl, I_SEQ);
    if ((s1 & 1) !== 0) {
      continue;
    }
    for (let i = 0; i < CTL_INPUT_WORDS; i++) {
      out[i] = Atomics.load(ctl, CTL_INPUT_FIRST + i);
    }
    if (Atomics.load(ctl, I_SEQ) === s1) {
      return true;
    }
  }
  return false;
}
