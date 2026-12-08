// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { startRunner } from '../../tools/trace-runner.mjs';

// Reads a stream to its end as UTF-8 text.
async function readAll(stream: AsyncIterable<Buffer>): Promise<string> {
  let text = '';
  for await (const chunk of stream) text += chunk.toString('utf8');
  return text;
}

describe('tools/trace-runner.mjs', () => {
  it('keeps the output of a runner that exits before its stream is read', async () => {
    const runner = startRunner(process.execPath, ['-e', "process.stdout.write('line\\n')"]);
    expect(await runner.exit).toBe(0);
    expect(await readAll(runner.stream)).toBe('line\n');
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
