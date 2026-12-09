// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// .editorconfig sets indent_size = 2 for *.json, and Biome doesn't check JSON.
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const listed = spawnSync('git', ['ls-files', '*.json'], { encoding: 'utf8', cwd: ROOT });
const files = listed.stdout.split('\n').filter((line) => line !== '');

function indentProblem(text: string): string | undefined {
  let previous = 0;
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '' && !line.startsWith('\t')) {
      continue;
    }
    const indent = line.length - line.trimStart().length;
    const where = `line ${index + 1}: ${JSON.stringify(line)}`;
    if (line.startsWith('\t')) {
      return `${where} starts with a tab`;
    }
    if (indent % 2 !== 0) {
      return `${where} has an odd indent`;
    }
    if (indent > previous + 2) {
      return `${where} indents more than two spaces deeper than the line before`;
    }
    previous = indent;
  }
  return undefined;
}

describe('tracked JSON files', () => {
  it('lists the trace start states', () => {
    expect(listed.status).toBe(0);
    expect(files).toContain('test/trace/c64-golden.start.json');
    expect(files).toContain('test/trace/c64-jam.start.json');
  });

  it.each(files)('%s indents with two spaces', (file) => {
    expect(indentProblem(readFileSync(join(ROOT, file), 'utf8'))).toBeUndefined();
  });

  it.each([
    ['a four-space file', '{\n    "a": 1\n}\n', 2],
    ['a tab file', '{\n\t"a": 1\n}\n', 2],
    ['mixed indents', '{\n  "a": {\n      "b": 1\n  }\n}\n', 3],
    ['an odd width', '{\n   "a": 1\n}\n', 2],
  ])('rejects %s', (_name, text, lineNumber) => {
    expect(indentProblem(text)).toContain(`line ${lineNumber}:`);
  });

  it('accepts a two-space file', () => {
    expect(indentProblem('{\n  "a": {\n    "b": 1\n  }\n}\n')).toBeUndefined();
  });
});
