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

describe('tracked JSON files', () => {
  it('lists the trace start states', () => {
    expect(listed.status).toBe(0);
    expect(files).toContain('test/trace/c64-golden.start.json');
    expect(files).toContain('test/trace/c64-jam.start.json');
  });

  it.each(files)('%s indents with two spaces', (file) => {
    const lines = readFileSync(join(ROOT, file), 'utf8').split('\n');
    const first = lines.find((line) => line.startsWith(' '));
    if (first !== undefined) {
      expect(first).toMatch(/^ {2}\S/);
    }
    expect(lines.filter((line) => line.startsWith('\t'))).toEqual([]);
  });
});
