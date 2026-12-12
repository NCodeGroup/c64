// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { chooseBase, extractTree, readHead } from '../../tools/bench-base.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Room for git, which readHead and extractTree start, while a full run loads the machine. A conservative bound, not a
 * measurement: the 30 s that GIT_TIMEOUT gives git in test/tools/oracle-fetch.test.ts.
 */
const GIT_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-base-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('chooseBase', () => {
  it("takes the first parent of a push's commit", () => {
    expect(chooseBase({ eventName: 'push', parents: ['a'], shallow: false })).toEqual({ kind: 'compare', rev: 'a' });
  });

  it("takes the first parent of a pull request's merge commit", () => {
    expect(chooseBase({ eventName: 'pull_request', parents: ['a', 'b'], shallow: true })).toEqual({
      kind: 'compare',
      rev: 'a',
    });
  });

  it.each([['merge_group'], ['workflow_dispatch'], [undefined]])(
    'takes the first parent for the event %j',
    (eventName) => {
      expect(chooseBase({ eventName, parents: ['a', 'b'], shallow: false })).toEqual({ kind: 'compare', rev: 'a' });
    },
  );

  it('has no base for a commit without a parent in a full clone', () => {
    expect(chooseBase({ eventName: 'push', parents: [], shallow: false })).toEqual({ kind: 'none' });
  });

  it('refuses a shallow clone that holds no parent', () => {
    const choice = chooseBase({ eventName: 'push', parents: [], shallow: true });

    expect(choice.kind).toBe('error');
    expect(choice.message).toContain('fetch-depth: 2');
  });

  it('refuses a pull request whose HEAD is not a merge commit', () => {
    const choice = chooseBase({ eventName: 'pull_request', parents: ['a'], shallow: false });

    expect(choice.kind).toBe('error');
    expect(choice.message).toContain('merge commit');
  });
});

describe('readHead', { timeout: GIT_TIMEOUT }, () => {
  it("reads HEAD's parents and whether the clone is shallow", () => {
    const head = readHead(ROOT);

    expect(Array.isArray(head.parents)).toBe(true);
    for (const parent of head.parents) {
      expect(parent).toMatch(/^[0-9a-f]{40,64}$/);
    }
    expect(typeof head.shallow).toBe('boolean');
  });
});

describe('extractTree', { timeout: GIT_TIMEOUT }, () => {
  it('writes a commit’s files without touching the working tree or the index', () => {
    const status = () => spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout;
    const before = status();

    extractTree('HEAD', join(dir, 'tree'), ROOT);

    expect(existsSync(join(dir, 'tree', 'package.json'))).toBe(true);
    expect(existsSync(join(dir, 'tree', 'packages/core/src/headless/cpu-machine.ts'))).toBe(true);
    expect(status()).toBe(before);
    expect(existsSync(join(dir, 'tree.index'))).toBe(false);
  });

  it('throws when git doesn’t know the revision', () => {
    expect(() => extractTree('no-such-revision', join(dir, 'none'), ROOT)).toThrow(/git read-tree failed/);
  });
});
