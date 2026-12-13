// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The core package's entry points: each export names a file that exists, and the protocol's entry loads.

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const PACKAGE_DIR = fileURLToPath(new URL('../../packages/core/', import.meta.url));
const PACKAGE = JSON.parse(readFileSync(`${PACKAGE_DIR}package.json`, 'utf8')) as { exports: Record<string, string> };

function target(key: string): string {
  const path = PACKAGE.exports[key];
  if (path === undefined) throw new Error(`no export ${key}`);
  return fileURLToPath(new URL(path, pathToFileURL(PACKAGE_DIR)));
}

describe('the core package entry points', () => {
  it('exports the root, the protocol and the worker', () => {
    expect(Object.keys(PACKAGE.exports)).toEqual(['.', './protocol', './worker']);
  });

  it.each(['.', './protocol', './worker'])('has a file for the %s export', (key) => {
    expect(readFileSync(target(key), 'utf8').length).toBeGreaterThan(0);
  });

  it('loads the protocol entry with its version', async () => {
    const protocol = (await import(pathToFileURL(target('./protocol')).href)) as { PROTOCOL_VERSION: number };
    expect(protocol.PROTOCOL_VERSION).toBe(1);
  });

  it('serves the worker entry through serveWorker', () => {
    expect(readFileSync(target('./worker'), 'utf8')).toContain('serveWorker(');
  });
});
