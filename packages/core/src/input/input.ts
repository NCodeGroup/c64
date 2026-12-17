// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The input block of `docs/designs/emulator-design.md`, section 4.3: sixteen Int32 words. `set` keeps the host's words
// and schedules the slot INPUT_LATCH at the current cycle; the latch copies them into the `INP ` block at the next
// cycle boundary and puts RESTORE on bit 1 of the NMI line, which is not in the matrix
// (`docs/references/c64-keyboard-matrix.md`).

import type { Clock } from '../clock/clock.ts';
import { NMI_RESTORE } from '../clock/lines.ts';
import { checkBlock } from '../state/block.ts';
import { INP_FOURCC, INP_SIZE, INP_VERSION, INP_WORD_COUNT, INP_WORDS, SLOT_INPUT_LATCH } from '../state/layout.ts';

// Each word's index in the sixteen; its `ctl` word is 16 more.
export const INPUT_SEQ = 0; // the host's write-sequence word: copied with the rest, and the machine gives it no meaning
export const INPUT_KEYS_LO = 1; // the keys of PA0 to PA3: bit pa * 8 + pb
export const INPUT_KEYS_HI = 2; // the keys of PA4 to PA7: bit (pa - 4) * 8 + pb
export const INPUT_SPECIAL = 3; // SPECIAL_RESTORE and SPECIAL_SHIFT_LOCK
export const INPUT_JOY1 = 4; // control port 1: bit 0 up, 1 down, 2 left, 3 right, 4 fire; 1 = pressed
export const INPUT_JOY2 = 5; // control port 2, the same bits
export const INPUT_POT1 = 6; // port 1's paddles or mouse
export const INPUT_POT2 = 7; // port 2's
export const INPUT_PEN = 8; // the light pen

// I_PEN (docs/designs/emulator-design.md, section 4.3): the frame column and line the light pen sees, and whether it
// is on the screen.
export const PEN_X = 0xffff; // bits 0 to 15: the frame column
export const PEN_Y_SHIFT = 16; // bits 16 to 30: the frame line
export const PEN_Y = 0x7fff;
export const PEN_ACTIVE = 1 << 31; // bit 31: the pen sees the screen

// I_POT1 and I_POT2 (docs/designs/emulator-design.md, section 4.3): a control port's paddles or mouse, the counts its
// two lines give SID 0's POTX and POTY.
export const POT_X = 0xff; // bits 0 to 7: POTX's count
export const POT_Y_SHIFT = 8; // bits 8 to 15: POTY's count
export const POT_Y = 0xff;
export const POT_PLUGGED = 1 << 16; // bit 16: a paddle pair or a mouse is plugged in
/** The count of a line with nothing plugged in (docs/references/resid-fp.md, "What POTX and POTY read"). */
export const POT_OPEN = 0xff;
/** CIA 1's PA7: at 0, it puts control port 1's lines on SID 0's POTX and POTY. */
export const POT_SELECT_PORT1 = 0x80;
/** CIA 1's PA6: at 0, it puts control port 2's lines on them. */
export const POT_SELECT_PORT2 = 0x40;
/** Both counts of potLines at POT_OPEN. */
const POT_LINES_OPEN = POT_OPEN | (POT_OPEN << POT_Y_SHIFT);
/** Both counts of an I_POT word. */
const POT_COUNTS = POT_X | (POT_Y << POT_Y_SHIFT);

export const SPECIAL_RESTORE = 1; // I_SPECIAL bit 0
export const SPECIAL_SHIFT_LOCK = 2; // I_SPECIAL bit 1

/** The five joystick switches of I_JOY1 and I_JOY2, bits 0 to 4 in the CIA's own order on both ports. */
export const JOY_LINES = 0x1f;

/** The latched input block and the words the host set last; the block is the machine's `INP ` state. */
export class Input {
  /** The `INP ` block. */
  readonly block: ArrayBuffer;
  /** The latched words, a view on the block. */
  readonly words: Int32Array;
  private readonly clock: Clock;
  /** The host's words, latched at the next cycle boundary; not state. */
  private readonly pending = new Int32Array(INP_WORD_COUNT);

  constructor(block: ArrayBuffer, clock: Clock) {
    checkBlock(block, INP_FOURCC, INP_VERSION, INP_SIZE);
    this.block = block;
    this.clock = clock;
    this.words = new Int32Array(block, INP_WORDS, INP_WORD_COUNT);
  }

  /** Nothing held and RESTORE off the NMI line; schedules nothing and keeps the host's words. */
  powerOn(): void {
    this.words.fill(0);
    this.clock.lines.nmiLine &= ~NMI_RESTORE;
  }

  /** Keeps a copy of the host's words and schedules their latch at the current cycle. */
  set(words: Int32Array): void {
    if (words.length !== INP_WORD_COUNT) {
      throw new RangeError(`input block of ${words.length} words, expected ${INP_WORD_COUNT}`);
    }
    this.pending.set(words);
    this.clock.schedule(SLOT_INPUT_LATCH, this.clock.cycle);
  }

  /** Copies the host's words into the block and puts RESTORE on the NMI line. */
  latch(): void {
    this.words.set(this.pending);
    const lines = this.clock.lines;
    if (this.words[INPUT_SPECIAL]! & SPECIAL_RESTORE) lines.nmiLine |= NMI_RESTORE;
    else lines.nmiLine &= ~NMI_RESTORE;
  }
}

/**
 * The counts SID 0's POTX and POTY read, POTX in bits 0 to 7 and POTY in bits 8 to 15: POT_OPEN, ANDed with the
 * counts of `pot1`, control port 1's I_POT word, while `pa`, CIA 1's port A, has PA7 at 0, and with those of `pot2`
 * while it has PA6 at 0, as SIDBridge::readPotX and readPotY of VirtualC64 v6.2 select them
 * (docs/references/resid-fp.md, "What POTX and POTY read"). A word without POT_PLUGGED gives POT_OPEN on both lines.
 */
export function potLines(pa: number, pot1: number, pot2: number): number {
  let lines = POT_LINES_OPEN;
  if ((pa & POT_SELECT_PORT1) === 0) lines &= portLines(pot1);
  if ((pa & POT_SELECT_PORT2) === 0) lines &= portLines(pot2);
  return lines;
}

/** A control port's I_POT word as the counts of its two lines. */
function portLines(word: number): number {
  return (word & POT_PLUGGED) === 0 ? POT_LINES_OPEN : word & POT_COUNTS;
}
