// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The host's keyboard as the C64's (docs/designs/emulator-design.md, section 4.3): it holds the C64 keys of each host
// key that is down, by the map in use, sets the input block's keyboard words from them, and holds each key at least
// KEY_HOLD_MS, so that a tap shorter than a frame still reaches the KERNAL's scan of the matrix. It leaves Shift+Tab
// to the browser, which moves the focus off the screen.

import type { InputBlock } from './input-block.ts';
import { type HeldKeys, type KeyMapName, keyWords, mapKey } from './keymap.ts';

/**
 * How long a key is held at least, by the page's clock: two frames of the 6569, 2 × 312 lines × 63 cycles at its
 * nominal clock of 17,734,475 / 18 Hz, 39.9 ms, rounded up, so that the Worker's latch at the start of a run slice
 * reads the key while the Worker runs a slice at least that often. A Worker that runs no slice for longer still misses
 * a tap: #365 is the open issue to hold a key until the Worker has latched it.
 */
export const KEY_HOLD_MS = 40;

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

/** The page's clock and timer. */
export interface KeyClock {
  /** Milliseconds, as `performance.now()` counts them. */
  now(): number;
  /** Runs `run` once, `ms` milliseconds from now; returns the function that cancels it. */
  after(ms: number, run: () => void): () => void;
}

/** A host key that is down, or let go and waiting for KEY_HOLD_MS to pass. */
interface Down {
  readonly held: HeldKeys;
  /** When it went down, by the clock. */
  readonly since: number;
  /** Cancels the release that waits for KEY_HOLD_MS to pass, while one waits. */
  cancel: (() => void) | undefined;
}

export class Keyboard {
  private readonly block: InputBlock;
  private readonly clock: KeyClock;
  private keyMap: KeyMapName;
  private readonly down = new Map<string, Down>();
  private capsLock = false;

  constructor(block: InputBlock, clock: KeyClock, map: KeyMapName = 'positional') {
    this.block = block;
    this.clock = clock;
    this.keyMap = map;
  }

  /** The map that reads the host's keys. */
  get map(): KeyMapName {
    return this.keyMap;
  }

  /** Reads the host's keys by `map` from now on, letting go of every key at once. */
  set map(map: KeyMapName) {
    this.cancelReleases();
    this.down.clear();
    this.keyMap = map;
    this.update();
  }

  /**
   * A host key went down: holds the C64 keys the map gives it, and takes the event from the browser. A key that is
   * down already, as a key that repeats is, stays held, its release cancelled where one waits. The map's keys hold
   * nothing for an event it leaves to the browser. Shift+Tab holds nothing either: the keyboard leaves it to the
   * browser, which moves the focus off the screen, and the screen's blur lets go of every key.
   */
  keydown(event: KeyEvent): void {
    if (event.code === LEAVE_CODE && event.getModifierState('Shift')) {
      return;
    }
    this.capsLock = event.getModifierState('CapsLock');
    const down = this.down.get(event.code);
    if (down !== undefined) {
      event.preventDefault();
      down.cancel?.();
      down.cancel = undefined;
    } else {
      const held = mapKey(this.keyMap, event.code, event.key);
      if (held !== undefined) {
        event.preventDefault();
        this.down.set(event.code, { held, since: this.clock.now(), cancel: undefined });
      }
    }
    this.update();
  }

  /** A host key went up: lets go of its C64 keys once they have been held KEY_HOLD_MS, and takes the event. */
  keyup(event: KeyEvent): void {
    this.capsLock = event.getModifierState('CapsLock');
    const down = this.down.get(event.code);
    if (down !== undefined) {
      event.preventDefault();
      this.release(event.code, down);
    }
    this.update();
  }

  /** The page lost the keyboard, as when the screen loses the focus: lets go of every key, each as `keyup` does. */
  blur(): void {
    for (const [code, down] of this.down) {
      this.release(code, down);
    }
    this.update();
  }

  /** Cancels every release that waits, leaving the keys as they are: the page is done with the keyboard. */
  dispose(): void {
    this.cancelReleases();
  }

  private release(code: string, down: Down): void {
    if (down.cancel !== undefined) {
      return;
    }
    const left = down.since + KEY_HOLD_MS - this.clock.now();
    if (left <= 0) {
      this.down.delete(code);
      return;
    }
    down.cancel = this.clock.after(left, () => {
      this.down.delete(code);
      this.update();
    });
  }

  private cancelReleases(): void {
    for (const down of this.down.values()) {
      down.cancel?.();
      down.cancel = undefined;
    }
  }

  private update(): void {
    const held = Array.from(this.down.values(), (down) => down.held);
    this.block.set(keyWords(held, this.capsLock && this.keyMap === 'positional'));
  }
}
