// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Finds the base the benchmark compares a commit with, HEAD's first parent, and writes a commit's files to a folder
// without touching the working tree or the index (ADR-1023, docs/decisions/1023-the-benchmark-gate-compares-a-commit-
// with-its-base-on-one-machine.md; docs/designs/emulator-design.md, section 12).

import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

function git(args, cwd, env) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: env ?? process.env });
  if (result.status !== 0) {
    throw new Error(`git ${args[0]} failed: ${(result.stderr ?? '').trim() || result.error?.message}`);
  }
  return result.stdout;
}

/**
 * Reads HEAD's parents and whether the clone is shallow.
 * @param {string} cwd a folder inside the repository
 * @returns {{ parents: string[], shallow: boolean }}
 */
export function readHead(cwd) {
  const parents = git(['rev-list', '--parents', '-n', '1', 'HEAD'], cwd).trim().split(/\s+/).slice(1);
  const shallow = git(['rev-parse', '--is-shallow-repository'], cwd).trim() === 'true';
  return { parents, shallow };
}

/**
 * Chooses the commit the benchmark compares HEAD with: its first parent.
 * @param {{ eventName: string | undefined, parents: string[], shallow: boolean }} head
 * @returns {{ kind: 'compare', rev: string } | { kind: 'none' } | { kind: 'error', message: string }}
 */
export function chooseBase({ eventName, parents, shallow }) {
  if (parents.length === 0 && shallow) {
    return {
      kind: 'error',
      message: 'the clone is shallow and holds no parent of HEAD: fetch at least two commits, as fetch-depth: 2 does',
    };
  }
  if (parents.length === 0) {
    return { kind: 'none' };
  }
  if (eventName === 'pull_request' && parents.length !== 2) {
    return {
      kind: 'error',
      message: "HEAD is not the pull request's merge commit, so its first parent is not the target branch",
    };
  }
  return { kind: 'compare', rev: parents[0] };
}

/**
 * Writes the files of a commit to a folder, through a temporary index beside it, so neither the working tree nor the
 * repository's index changes. Throws an Error when git fails.
 * @param {string} rev the commit
 * @param {string} dir the folder to write; it must be an absolute path
 * @param {string} cwd a folder inside the repository
 */
export function extractTree(rev, dir, cwd) {
  mkdirSync(dir, { recursive: true });
  const index = `${dir}.index`;
  const env = { ...process.env, GIT_INDEX_FILE: index };
  try {
    git(['read-tree', rev], cwd, env);
    git(['checkout-index', '--all', `--prefix=${dir.replaceAll('\\', '/')}/`], cwd, env);
  } finally {
    rmSync(index, { force: true });
  }
}
