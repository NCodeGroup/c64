// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The host's keyboard as the C64's (docs/designs/emulator-design.md, section 4.3): it holds the C64 keys of each host
// key that is down, by the map in use, sets the input block's keyboard words from them, and holds each key until the
// Worker's status names the block that held it first, which the machine has then run INPUT_HOLD_FRAMES whole frames
// with, so that a tap shorter than a frame still reaches the KERNAL's scan of the matrix, however long the Worker runs
// no slice. It leaves Shift+Tab to the browser, which moves the focus off the screen.

import type { InputBlock } from './input-block.ts';
import { type HeldKeys, type KeyMapName, keyWords, mapKey } from './keymap.ts';

/**
 * How often, by the page's clock, the keyboard reads the status again while a key that is up waits for the machine to
 * have held its block: a key is let go at most this long after the status names its block.
 */
export const KEY_POLL_MS = 4;

/**
 * The host key that the keyboard leaves to the browser while Shift is down, so that Shift+Tab moves the focus off the
 * screen and a user without a pointer can leave it (WCAG 2.1, success criterion 2.1.2, No Keyboard Trap). The C64
 * loses only CTRL with SHIFT, the key both maps give Tab, and the page names the combination beside the screen.
 */
const LEAVE_CODE = 'Tab';

/** The fields of a `KeyboardEvent` that the keyboard reads. */
export interface KeyEvent {
  readonly code: string;
  readonly key: string;
  getModifierState(key: string): boolean;
  preventDefault(): void;
}

/** The page's timer. */
export interface KeyClock {
  /** Runs `run` once, `ms` milliseconds from now; returns the function that cancels it. */
  after(ms: number, run: () => void): () => void;
}

/**
 * Gives the status block's `S_INPUT_HELD`, the sequence number of the newest input block the machine has held, as
 * `MachineClient.inputHeld` does.
 */
export type InputHeld = () => number;

/** A host key that is down, or up and waiting for the machine to have held its block. */
interface Down {
  readonly held: HeldKeys;
  /** The sequence number of the input block that held the key first. */
  seq: number;
  /** True once the host key is up: the key is let go as soon as the machine has held its block. */
  up: boolean;
}

export class Keyboard {
  private readonly block: InputBlock;
  private readonly clock: KeyClock;
  private readonly held: InputHeld;
  private keyMap: KeyMapName;
  private readonly down = new Map<string, Down>();
  private capsLock = false;
  /** Cancels the poll that waits to read the status again, while a key that is up waits. */
  private cancelPoll: (() => void) | undefined;

  constructor(block: InputBlock, clock: KeyClock, held: InputHeld, map: KeyMapName = 'positional') {
    this.block = block;
    this.clock = clock;
    this.held = held;
    this.keyMap = map;
  }

  /** The map that reads the host's keys. */
  get map(): KeyMapName {
    return this.keyMap;
  }

  /** Reads the host's keys by `map` from now on, letting go of every key at once. */
  set map(map: KeyMapName) {
    this.stopPoll();
    this.down.clear();
    this.keyMap = map;
    this.update();
  }

  /**
   * A host key went down: holds the C64 keys the map gives it, and takes the event from the browser. A key that is
   * down already, as a key that repeats is, stays held, also where it was up and waiting to be let go. The map's keys
   * hold nothing for an event it leaves to the browser. Shift+Tab holds nothing either: the keyboard leaves it to the
   * browser, which moves the focus off the screen, and the screen's blur lets go of every key.
   */
  keydown(event: KeyEvent): void {
    if (event.code === LEAVE_CODE && event.getModifierState('Shift')) {
      return;
    }
    this.capsLock = event.getModifierState('CapsLock');
    let pressed: Down | undefined;
    const down = this.down.get(event.code);
    if (down !== undefined) {
      event.preventDefault();
      down.up = false;
    } else {
      const held = mapKey(this.keyMap, event.code, event.key);
      if (held !== undefined) {
        event.preventDefault();
        pressed = { held, seq: 0, up: false };
        this.down.set(event.code, pressed);
      }
    }
    this.update();
    if (pressed !== undefined) {
      pressed.seq = this.block.seq;
    }
  }

  /** A host key went up: lets go of its C64 keys once the machine has held the block that held them first. */
  keyup(event: KeyEvent): void {
    this.capsLock = event.getModifierState('CapsLock');
    const down = this.down.get(event.code);
    if (down !== undefined) {
      event.preventDefault();
      down.up = true;
    }
    this.settle();
  }

  /** The page lost the keyboard, as when the screen loses the focus: lets go of every key, each as `keyup` does. */
  blur(): void {
    for (const down of this.down.values()) {
      down.up = true;
    }
    this.settle();
  }

  /** Stops the poll for the keys that wait, leaving the keys as they are: the page is done with the keyboard. */
  dispose(): void {
    this.stopPoll();
  }

  /**
   * Lets go of each key that is up and whose block the machine has held, sets the block's words, and reads the status
   * again KEY_POLL_MS later while a key that is up still waits. The sequence numbers wrap as 32-bit integers, so the
   * comparison is of their difference.
   */
  private settle(): void {
    const held = this.held();
    let waiting = false;
    for (const [code, down] of this.down) {
      if (!down.up) {
        continue;
      }
      if (((held - down.seq) | 0) >= 0) {
        this.down.delete(code);
      } else {
        waiting = true;
      }
    }
    this.update();
    if (waiting && this.cancelPoll === undefined) {
      this.cancelPoll = this.clock.after(KEY_POLL_MS, () => {
        this.cancelPoll = undefined;
        this.settle();
      });
    }
  }

  private stopPoll(): void {
    this.cancelPoll?.();
    this.cancelPoll = undefined;
  }

  private update(): void {
    const held = Array.from(this.down.values(), (down) => down.held);
    this.block.set(keyWords(held, this.capsLock && this.keyMap === 'positional'));
  }
}
