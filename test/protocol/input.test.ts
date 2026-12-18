// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { readInput, writeInput } from '../../packages/core/src/protocol/input.ts';
import {
  CTL_BYTES,
  CTL_INPUT_FIRST,
  CTL_INPUT_WORDS,
  I_KEYS_LO,
  I_SEQ,
} from '../../packages/core/src/protocol/layout.ts';

const THREAD_TIMEOUT = 30_000;
const INPUT_URL = new URL('../../packages/core/src/protocol/input.ts', import.meta.url).href;
const READ_MS = 200;
const FLAG_STARTED = 999;
const FLAG_STOP = 1000;
/** The largest even 32-bit sequence number, and the one a write after it leaves, which wraps. */
const LAST_SEQ = 0x7ffffffe;
const WRAPPED_SEQ = -0x80000000;

function block(fill: number): Int32Array {
  return new Int32Array(CTL_INPUT_WORDS).fill(fill);
}

describe('input block', () => {
  it('reads back a written word', () => {
    const ctl = new Int32Array(CTL_BYTES / 4);
    const words = block(0);
    words[I_KEYS_LO - CTL_INPUT_FIRST] = 0x1234;
    writeInput(ctl, words);
    const out = new Int32Array(CTL_INPUT_WORDS);
    expect(readInput(ctl, out)).toBe(true);
    expect(out[I_KEYS_LO - CTL_INPUT_FIRST]).toBe(0x1234);
  });

  it('ignores the caller word 0 and leaves the sequence even', () => {
    const ctl = new Int32Array(CTL_BYTES / 4);
    const words = block(7);
    writeInput(ctl, words);
    const out = new Int32Array(CTL_INPUT_WORDS);
    readInput(ctl, out);
    const seq = out[0] as number;
    expect(seq).toBe(2);
    expect(seq & 1).toBe(0);
  });

  it('advances the sequence by 2 for each write', () => {
    const ctl = new Int32Array(CTL_BYTES / 4);
    writeInput(ctl, block(1));
    const first = ctl[I_SEQ] as number;
    writeInput(ctl, block(2));
    expect((ctl[I_SEQ] as number) - first).toBe(2);
  });

  it('returns the sequence number it leaves in word 0', () => {
    const ctl = new Int32Array(CTL_BYTES / 4);
    writeInput(ctl, block(1));
    expect(writeInput(ctl, block(2))).toBe(ctl[I_SEQ]);
  });

  it('wraps the sequence number as a 32-bit integer', () => {
    const ctl = new Int32Array(CTL_BYTES / 4);
    ctl[I_SEQ] = LAST_SEQ;
    expect(writeInput(ctl, block(1))).toBe(WRAPPED_SEQ);
  });

  it('returns false and leaves out untouched while the sequence is odd', () => {
    const ctl = new Int32Array(CTL_BYTES / 4);
    ctl[I_SEQ] = 1;
    const out = block(9);
    expect(readInput(ctl, out)).toBe(false);
    expect(Array.from(out)).toEqual(Array.from(block(9)));
  });

  it('throws RangeError when writeInput gets 15 words', () => {
    expect(() => writeInput(new Int32Array(CTL_BYTES / 4), new Int32Array(15))).toThrow(RangeError);
  });

  it('throws RangeError when readInput gets 15 words', () => {
    expect(() => readInput(new Int32Array(CTL_BYTES / 4), new Int32Array(15))).toThrow(RangeError);
  });

  it(
    'a read never returns a block written half way',
    async () => {
      const sab = new SharedArrayBuffer(4096);
      const view = new Int32Array(sab);
      const code = `
        const { workerData } = require('node:worker_threads');
        const view = new Int32Array(workerData.sab);
        import(workerData.url).then(({ writeInput }) => {
          const words = new Int32Array(${CTL_INPUT_WORDS});
          let n = 0;
          Atomics.store(view, ${FLAG_STARTED}, 1);
          while (Atomics.load(view, ${FLAG_STOP}) === 0) {
            words.fill(n++);
            writeInput(view, words);
          }
        });
      `;
      const worker = new Worker(code, { eval: true, workerData: { sab, url: INPUT_URL } });
      const exited = once(worker, 'exit');
      const failed = once(worker, 'error').then((args) => {
        throw args[0];
      });
      while (Atomics.load(view, FLAG_STARTED) === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      const out = new Int32Array(CTL_INPUT_WORDS);
      let successes = 0;
      let torn = 0;
      const end = Date.now() + READ_MS;
      while (Date.now() < end) {
        if (readInput(view, out)) {
          successes++;
          const first = out[1] as number;
          for (let i = 2; i < CTL_INPUT_WORDS; i++) {
            if (out[i] !== first) {
              torn++;
              break;
            }
          }
        }
      }
      Atomics.store(view, FLAG_STOP, 1);
      await Promise.race([exited, failed]);
      expect(torn).toBe(0);
      expect(successes).toBeGreaterThan(0);
    },
    THREAD_TIMEOUT,
  );
});
