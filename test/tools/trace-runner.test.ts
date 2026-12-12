// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { startRunner } from '../../tools/trace-runner.mjs';

/**
 * Room for the node child each test starts through startRunner, while a full run loads the machine. A conservative
 * bound, not a measurement: the 30 s that GIT_TIMEOUT gives git in test/tools/oracle-fetch.test.ts.
 */
const NODE_TIMEOUT = 30_000;

// Reads a stream to its end as UTF-8 text.
async function readAll(stream: AsyncIterable<Buffer>): Promise<string> {
  let text = '';
  for await (const chunk of stream) text += chunk.toString('utf8');
  return text;
}

// The text the child below writes: 40,000 lines of the trace's shape.
const LINES = 40_000;
const TEXT = Array.from({ length: LINES }, (_, i) => `${i} b r 0800 ea 00\n`).join('');

// A child that writes TEXT to standard output in pieces of 1 to 70,000 characters, cut at places a fixed seed picks.
const CHILD = [
  'let seed = 7;',
  'const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };',
  `const text = Array.from({ length: ${LINES} }, (_, i) => i + ' b r 0800 ea 00\\n').join('');`,
  'let at = 0;',
  'const more = () => {',
  '  while (at < text.length) {',
  '    const size = 1 + (next() % 70000);',
  '    const flushed = process.stdout.write(text.slice(at, at + size));',
  '    at += size;',
  "    if (!flushed) { process.stdout.once('drain', more); return; }",
  '  }',
  '};',
  'more();',
].join('\n');

describe('tools/trace-runner.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('keeps the output of a runner that exits before its stream is read', async () => {
    const runner = startRunner(process.execPath, ['-e', "process.stdout.write('line\\n')"]);
    expect(await runner.exit).toBe(0);
    expect(await readAll(runner.stream)).toBe('line\n');
  });

  it('passes on every byte of a runner that writes in pieces of random sizes, read with pauses', async () => {
    const runner = startRunner(process.execPath, ['-e', CHILD]);

    let text = '';
    let count = 0;
    for await (const chunk of runner.stream) {
      text += chunk.toString('utf8');
      count += 1;
      if (count % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 1));
    }

    expect(await runner.exit).toBe(0);
    expect(text).toBe(TEXT);
  });

  it("keeps a runner's exit code and the tail of its standard error", async () => {
    const runner = startRunner(process.execPath, ['-e', "process.stderr.write('failed\\n'); process.exit(3)"]);
    expect(await runner.exit).toBe(3);
    expect(runner.tail()).toBe('failed\n');
  });

  it('ends a runner and its stream when stopped', async () => {
    const runner = startRunner(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
    runner.stop();
    expect(await runner.exit).not.toBe(0);
    expect(runner.stream.destroyed).toBe(true);
  });
});
