// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { traceStart } from '../../packages/core/src/headless/cpu-machine.ts';
import { parseStartState } from '../../packages/core/src/headless/start-state.ts';
import { CORE_VERSION } from '../../packages/core/src/index.ts';

const TRACE = fileURLToPath(new URL('../trace/', import.meta.url));

function trace(name: string, cycles?: number): { hash: string; header: string; lines: string[] } {
  const bytes = readFileSync(resolve(TRACE, name));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const load = (p: string): Uint8Array => new Uint8Array(readFileSync(resolve(TRACE, p)));
  const start = parseStartState(bytes.toString('utf8'), load);
  const texts: string[] = [];
  traceStart(start, hash, { write: (text) => texts.push(text) }, cycles ?? start.stopCycles);
  const pieces = texts.join('').split('\n');
  pieces.pop();
  return { hash, header: pieces[0]!, lines: pieces.slice(1) };
}

function golden(name: string): string[] {
  return readFileSync(resolve(TRACE, name), 'utf8').replaceAll('\r\n', '\n').trimEnd().split('\n');
}

describe('golden traces', () => {
  it('the interrupt start state', () => {
    const { hash, header, lines } = trace('irq.start.json');
    expect(header).toBe(
      `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"${hash}"}`,
    );
    expect(lines).toEqual(golden('irq.golden.txt'));
  });
});
