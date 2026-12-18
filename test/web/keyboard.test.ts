// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The bits are each key's position in packages/web/src/lookups/keyboard.ts: bit pa * 8 + pb of I_KEYS_LO for PA0 to
// PA3, bit (pa - 4) * 8 + pb of I_KEYS_HI for PA4 to PA7 (docs/designs/emulator-design.md, section 4.3).

import { describe, expect, it } from 'vitest';
import { SPECIAL_SHIFT_LOCK } from '../../packages/core/src/protocol/input.ts';
import {
  CTL_INPUT_FIRST,
  I_KEYS_HI,
  I_KEYS_LO,
  I_SPECIAL,
  INPUT_SEQ_STEP,
} from '../../packages/core/src/protocol/layout.ts';
import { InputBlock } from '../../packages/web/src/input/input-block.ts';
import { KEY_POLL_MS, type KeyClock, Keyboard, type KeyEvent } from '../../packages/web/src/input/keyboard.ts';
import type { KeyMapName } from '../../packages/web/src/input/keymap.ts';

/** A, at PA1 and PB2, in I_KEYS_LO. */
const A = 1 << 10;
/** S, at PA1 and PB5, in I_KEYS_LO. */
const S = 1 << 13;
/** The colon, at PA5 and PB5, in I_KEYS_HI. */
const COLON = 1 << 13;
/** The equals sign, at PA6 and PB5, in I_KEYS_HI, which the host's Equal key types by symbol but not by position. */
const EQUALS = 1 << 21;
/** A time the Worker runs no slice for, far longer than two frames of the 6569, which take about 40 ms. */
const STALL_MS = 1000;
/** The sequence number before the largest even 32-bit one, so the second block sent after it wraps. */
const BEFORE_WRAP = 0x7ffffffc;

/** A clock whose time moves only when a test moves it, running each timer that falls due on the way. */
class TestClock implements KeyClock {
  time = 0;
  private timers: { at: number; run: () => void }[] = [];

  after(ms: number, run: () => void): () => void {
    const timer = { at: this.time + ms, run };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((other) => other !== timer);
    };
  }

  advance(ms: number): void {
    this.time += ms;
    const due = this.timers.filter((timer) => timer.at <= this.time).sort((a, b) => a.at - b.at);
    this.timers = this.timers.filter((timer) => timer.at > this.time);
    for (const timer of due) {
      timer.run();
    }
  }
}

/**
 * A key event of the host key `code`, typing `key`, with the host's Caps Lock on where `capsLock` is true and Shift
 * down where `shift` is, that records whether the keyboard took it from the browser.
 */
function keyEvent(code: string, key = code, capsLock = false, shift = false): KeyEvent & { taken: boolean } {
  return {
    code,
    key,
    taken: false,
    getModifierState: (name: string) => (name === 'CapsLock' && capsLock) || (name === 'Shift' && shift),
    preventDefault() {
      this.taken = true;
    },
  };
}

/** The machine's side of a test: the sequence number its status gives, and how often the keyboard read it. */
interface TestMachine {
  held: number;
  reads: number;
}

interface SetUp {
  keyboard: Keyboard;
  clock: TestClock;
  sent: Int32Array[];
  machine: TestMachine;
  /** The sequence number of the block sent last, counted INPUT_SEQ_STEP from one block to the next after `first`. */
  seq(): number;
}

function setUp(map: KeyMapName = 'positional', first = 0): SetUp {
  const sent: Int32Array[] = [];
  const clock = new TestClock();
  const machine: TestMachine = { held: first, reads: 0 };
  const seq = () => (first + sent.length * INPUT_SEQ_STEP) | 0;
  const block = new InputBlock((words) => {
    sent.push(words);
    return seq();
  });
  const held = () => {
    machine.reads++;
    return machine.held;
  };
  return { keyboard: new Keyboard(block, clock, held, map), clock, sent, machine, seq };
}

/** The value of `word` in the newest block the keyboard sent, or 0 before it sent any. */
function lastWord(sent: Int32Array[], word: number): number {
  return sent.at(-1)?.[word - CTL_INPUT_FIRST] ?? 0;
}

describe('Keyboard', () => {
  it('holds the C64 key of a host key while it is down', () => {
    const { keyboard, sent } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    expect(lastWord(sent, I_KEYS_LO)).toBe(A);
  });

  it('lets go of a key at once as it goes up where the machine has held its block', () => {
    const { keyboard, sent, machine, seq } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    machine.held = seq();
    keyboard.keyup(keyEvent('KeyA', 'a'));
    expect(lastWord(sent, I_KEYS_LO)).toBe(0);
  });

  it('holds a key that went up while the machine has not held its block, however long', () => {
    const { keyboard, clock, sent } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keyup(keyEvent('KeyA', 'a'));
    clock.advance(STALL_MS);
    expect(lastWord(sent, I_KEYS_LO)).toBe(A);
  });

  it('lets go of a key that went up once the machine has held its block', () => {
    const { keyboard, clock, sent, machine, seq } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keyup(keyEvent('KeyA', 'a'));
    clock.advance(STALL_MS);
    machine.held = seq();
    clock.advance(KEY_POLL_MS);
    expect(lastWord(sent, I_KEYS_LO)).toBe(0);
  });

  it('lets go of each key that went up by the block that held it first', () => {
    const { keyboard, clock, sent, machine, seq } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    const first = seq();
    keyboard.keydown(keyEvent('KeyS', 's'));
    keyboard.keyup(keyEvent('KeyA', 'a'));
    keyboard.keyup(keyEvent('KeyS', 's'));
    machine.held = first;
    clock.advance(KEY_POLL_MS);
    expect(lastWord(sent, I_KEYS_LO)).toBe(S);
  });

  it('lets go of a key whose block the machine has held where the sequence number wrapped since', () => {
    const { keyboard, sent, machine, seq } = setUp('positional', BEFORE_WRAP);
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keydown(keyEvent('KeyS', 's'));
    machine.held = seq();
    keyboard.keyup(keyEvent('KeyA', 'a'));
    expect(lastWord(sent, I_KEYS_LO)).toBe(S);
  });

  it('keeps a key held that goes down again while it waits', () => {
    const { keyboard, clock, sent, machine, seq } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keyup(keyEvent('KeyA', 'a'));
    keyboard.keydown(keyEvent('KeyA', 'a'));
    machine.held = seq();
    clock.advance(KEY_POLL_MS);
    expect(lastWord(sent, I_KEYS_LO)).toBe(A);
  });

  it('reads the status once each KEY_POLL_MS while keys wait', () => {
    const { keyboard, clock, machine } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keydown(keyEvent('KeyS', 's'));
    keyboard.keyup(keyEvent('KeyA', 'a'));
    keyboard.keyup(keyEvent('KeyS', 's'));
    const before = machine.reads;
    clock.advance(KEY_POLL_MS);
    expect(machine.reads - before).toBe(1);
  });

  it('holds the keys of every host key that is down', () => {
    const { keyboard, sent } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keydown(keyEvent('KeyS', 's'));
    expect(lastWord(sent, I_KEYS_LO)).toBe(A | S);
  });

  it('takes the event of a key the map holds from the browser', () => {
    const { keyboard } = setUp();
    const event = keyEvent('KeyA', 'a');
    keyboard.keydown(event);
    expect(event.taken).toBe(true);
  });

  it('takes the event of a key that repeats from the browser', () => {
    const { keyboard } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    const repeat = keyEvent('KeyA', 'a');
    keyboard.keydown(repeat);
    expect(repeat.taken).toBe(true);
  });

  it('takes the event of a key going up that it holds from the browser', () => {
    const { keyboard } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    const up = keyEvent('KeyA', 'a');
    keyboard.keyup(up);
    expect(up.taken).toBe(true);
  });

  it('leaves the event of a key the map lacks to the browser', () => {
    const { keyboard } = setUp();
    const event = keyEvent('NumLock');
    keyboard.keydown(event);
    expect(event.taken).toBe(false);
  });

  it('leaves the event of a key going up that it does not hold to the browser', () => {
    const { keyboard } = setUp();
    const up = keyEvent('NumLock');
    keyboard.keyup(up);
    expect(up.taken).toBe(false);
  });

  it('leaves Shift+Tab to the browser, which moves the focus off the screen with it', () => {
    const { keyboard } = setUp();
    const event = keyEvent('Tab', 'Tab', false, true);
    keyboard.keydown(event);
    expect(event.taken).toBe(false);
  });

  it('holds no C64 key for Shift+Tab', () => {
    const { keyboard, sent } = setUp();
    keyboard.keydown(keyEvent('ShiftLeft', 'Shift', false, true));
    keyboard.keydown(keyEvent('Tab', 'Tab', false, true));
    expect(lastWord(sent, I_KEYS_HI)).toBe(0);
  });

  it('takes the event of Tab without Shift from the browser', () => {
    const { keyboard } = setUp();
    const event = keyEvent('Tab');
    keyboard.keydown(event);
    expect(event.taken).toBe(true);
  });

  it("holds SHIFT LOCK while the host's Caps Lock is on, in the positional map", () => {
    const { keyboard, sent } = setUp();
    keyboard.keydown(keyEvent('CapsLock', 'CapsLock', true));
    expect(lastWord(sent, I_SPECIAL)).toBe(SPECIAL_SHIFT_LOCK);
  });

  it("lets go of SHIFT LOCK once the host's Caps Lock is off", () => {
    const { keyboard, sent } = setUp();
    keyboard.keydown(keyEvent('CapsLock', 'CapsLock', true));
    keyboard.keyup(keyEvent('CapsLock', 'CapsLock', true));
    keyboard.keydown(keyEvent('CapsLock', 'CapsLock', false));
    expect(lastWord(sent, I_SPECIAL)).toBe(0);
  });

  it("holds no SHIFT LOCK for the host's Caps Lock in the symbolic map", () => {
    const { keyboard, sent } = setUp('symbolic');
    keyboard.keydown(keyEvent('KeyA', 'A', true));
    expect(lastWord(sent, I_SPECIAL)).toBe(0);
  });

  it("types a character by the symbolic map's SHIFT, whatever the host's SHIFT holds", () => {
    const { keyboard, sent } = setUp('symbolic');
    keyboard.keydown(keyEvent('ShiftLeft', 'Shift'));
    keyboard.keydown(keyEvent('Semicolon', ':'));
    expect([lastWord(sent, I_KEYS_LO), lastWord(sent, I_KEYS_HI)]).toEqual([0, COLON]);
  });

  it('lets go of a key the machine has held at once as the screen loses the focus', () => {
    const { keyboard, sent, machine, seq } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    machine.held = seq();
    keyboard.blur();
    expect(lastWord(sent, I_KEYS_LO)).toBe(0);
  });

  it('lets go of a key held as the screen lost the focus once the machine has held its block', () => {
    const { keyboard, clock, sent, machine, seq } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.blur();
    machine.held = seq();
    clock.advance(KEY_POLL_MS);
    expect(lastWord(sent, I_KEYS_LO)).toBe(0);
  });

  it('lets go of every key at once as the map changes', () => {
    const { keyboard, sent } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.map = 'symbolic';
    expect(lastWord(sent, I_KEYS_LO)).toBe(0);
  });

  it('stops reading the status for a key that waits as the map changes', () => {
    const { keyboard, clock, machine } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keyup(keyEvent('KeyA', 'a'));
    keyboard.map = 'symbolic';
    const before = machine.reads;
    clock.advance(KEY_POLL_MS);
    expect(machine.reads).toBe(before);
  });

  it('reads a key that goes down after the map changes by the new map', () => {
    const { keyboard, sent } = setUp();
    keyboard.map = 'symbolic';
    keyboard.keydown(keyEvent('Equal', '='));
    expect(lastWord(sent, I_KEYS_HI)).toBe(EQUALS);
  });

  it('reads the host keys by the map it was given', () => {
    const { keyboard } = setUp('symbolic');
    expect(keyboard.map).toBe('symbolic');
  });

  it('sends nothing for a key that waits once disposed', () => {
    const { keyboard, clock, sent, machine, seq } = setUp();
    keyboard.keydown(keyEvent('KeyA', 'a'));
    keyboard.keyup(keyEvent('KeyA', 'a'));
    keyboard.dispose();
    machine.held = seq();
    clock.advance(KEY_POLL_MS);
    expect(lastWord(sent, I_KEYS_LO)).toBe(A);
  });
});
