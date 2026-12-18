// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The input block of docs/designs/emulator-design.md, section 4.3, as the page collects it: each input device sets its
// own words, and the block hands all sixteen to the machine whenever one of them changes, on either path.

import { CTL_INPUT_FIRST, CTL_INPUT_WORDS, I_SEQ } from '@ncode-c64/core/protocol';

/** A word of the input block, by its `ctl` word of section 4.3, such as I_KEYS_LO, and its value. */
export type InputWord = readonly [word: number, value: number];

/** Hands the sixteen words to the machine and returns the block's sequence number, as `MachineClient.setInput` does. */
export type SendInput = (words: Int32Array) => number;

export class InputBlock {
  private readonly words = new Int32Array(CTL_INPUT_WORDS);
  private readonly send: SendInput;
  private sent = 0;

  constructor(send: SendInput) {
    this.send = send;
  }

  /** The sequence number of the block sent last, which holds every word as the devices set it; 0 before the first. */
  get seq(): number {
    return this.sent;
  }

  /**
   * Sets each word of `changes` and sends a copy of the sixteen words when any of them changed. Throws a RangeError,
   * and sets nothing, for a word that is not one a device sets: I_SEQ belongs to the block's sequence lock.
   */
  set(changes: readonly InputWord[]): void {
    for (const [word] of changes) {
      if (!Number.isInteger(word) || word <= I_SEQ || word >= CTL_INPUT_FIRST + CTL_INPUT_WORDS) {
        throw new RangeError(`word ${word} is not a word of the input block that a device sets`);
      }
    }
    let changed = false;
    for (const [word, value] of changes) {
      const index = word - CTL_INPUT_FIRST;
      if (this.words[index] !== (value | 0)) {
        this.words[index] = value;
        changed = true;
      }
    }
    if (changed) {
      this.sent = this.send(this.words.slice());
    }
  }
}
