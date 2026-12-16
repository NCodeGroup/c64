// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { LineReader } from '../../tools/trace-lines.mjs';

/**
 * Room for each case of the table that cuts 20,000 lines into chunks at random places, of as little as one byte,
 * and reads every line back, while a full run loads the machine. A conservative bound, not a measurement: see the
 * test-timeout convention in AGENTS.md.
 */
const CHUNKS_TIMEOUT = 30_000;

// A generator of 32-bit unsigned integers from a seed (mulberry32), so each run cuts the same chunks.
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

// The text cut into chunks of 1 to `max` bytes at places the seed picks.
async function* chunks(text: string, seed: number, max: number): AsyncGenerator<Buffer> {
  const bytes = Buffer.from(text, 'latin1');
  const next = random(seed);
  for (let at = 0; at < bytes.length; ) {
    const size = 1 + (next() % max);
    yield bytes.subarray(at, at + size);
    at += size;
  }
}

// Lines of the trace's shape and of different lengths, so a chunk ends in every place of a line.
function lines(count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    i % 3 === 0
      ? `${i} b s 0800 ea 00 c 0800 00 00 00 fd 34`
      : `${i} b r ${(i & 0xffff).toString(16).padStart(4, '0')} ea 00`,
  );
}

describe('tools/trace-lines.mjs', () => {
  it.each([
    [1, 1],
    [2, 7],
    [3, 100],
    [4, 5000],
    [5, 70_000],
  ])(
    'reads every line of chunks cut at random places (seed %i, chunks of at most %i bytes)',
    { timeout: CHUNKS_TIMEOUT },
    async (seed, max) => {
      const expected = lines(20_000);
      const reader = new LineReader(chunks(`${expected.join('\n')}\n`, seed, max));

      const read: string[] = [];
      while (await reader.read()) read.push(reader.text(reader.start, reader.end));

      expect(read).toEqual(expected);
    },
  );

  it('gives the 16 whole lines before each line however the chunks were cut', async () => {
    const expected = lines(5_000);
    const reader = new LineReader(chunks(`${expected.join('\n')}\n`, 6, 300));

    for (let i = 0; await reader.read(); i++) {
      expect(reader.before(reader.start, 16)).toEqual(expected.slice(Math.max(0, i - 16), i));
    }
  });

  it('reads a last line that has no newline', async () => {
    const reader = new LineReader(chunks('0 b r 0800 ea 00\n1 b r 0801 ea 00', 7, 5));

    const read: string[] = [];
    while (await reader.read()) read.push(reader.text(reader.start, reader.end));

    expect(read).toEqual(['0 b r 0800 ea 00', '1 b r 0801 ea 00']);
  });
});
