// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/bench-exempt.mjs', import.meta.url));
const FAKE_GH = fileURLToPath(new URL('./fake-gh-answers.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/bench-exempt.mjs and the fake gh it starts, while a full run
 * loads the machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 30_000;

/** The gh timeout the test of a gh that hangs sets, in milliseconds: short, so that test ends soon after it. */
const GH_HANG_TIMEOUT = 1_000;

const SHA = 'a'.repeat(40);
const QUEUE_REF = `refs/heads/gh-readonly-queue/main/pr-156-${'b'.repeat(40)}`;
const PULL = 'repos/{owner}/{repo}/pulls/156';
// The fake gh answers only this exact path, so each push test fails unless the script asks for one page of 100.
const MERGED = `repos/{owner}/{repo}/commits/${SHA}/pulls?per_page=100`;

/** GitHub Actions' event variables: each test sets its own, so a run in CI never reads the run's own event. */
const EVENT_VARIABLES = ['GITHUB_EVENT_NAME', 'GITHUB_EVENT_PATH', 'GITHUB_SHA'];

type Answer = { status: number; stdout?: string; stderr?: string; hang?: boolean };

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-exempt-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

let counter = 0;

function write(value: unknown): string {
  const path = join(dir, `file-${counter++}.json`);
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
  return path;
}

function ok(value: unknown): Answer {
  return { status: 0, stdout: typeof value === 'string' ? value : JSON.stringify(value) };
}

function pull(labels: string[], mergeCommit = SHA) {
  return { number: 156, merge_commit_sha: mergeCommit, labels: labels.map((name) => ({ name })) };
}

/**
 * Runs the script with GitHub Actions' event variables and gh answered from `answers`; a variable left out is unset.
 */
function run(event: Record<string, string>, answers: Record<string, Answer> = {}, gh = process.execPath) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !EVENT_VARIABLES.includes(key)) env[key] = value;
  }
  Object.assign(env, event, {
    BENCH_EXEMPT_GH: gh,
    NODE_OPTIONS: `--import ${pathToFileURL(FAKE_GH).href}`,
    FAKE_GH_ANSWERS: write(answers),
  });
  return spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env });
}

function pullRequest(value: unknown = { pull_request: { number: 156 } }) {
  return { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: write(value) };
}

function mergeGroup(headRef = QUEUE_REF) {
  return { GITHUB_EVENT_NAME: 'merge_group', GITHUB_EVENT_PATH: write({ merge_group: { head_ref: headRef } }) };
}

function push(sha = SHA) {
  return { GITHUB_EVENT_NAME: 'push', GITHUB_SHA: sha };
}

describe('tools/bench-exempt.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('says exempt for a pull request that carries benchmark-exempt', () => {
    const result = run(pullRequest(), { [PULL]: ok(pull(['plan:opus', 'benchmark-exempt'])) });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('exempt\n');
    expect(result.stderr).toContain('bench-exempt: pull request #156 carries the label benchmark-exempt');
  });

  it('says gated for a pull request without benchmark-exempt', () => {
    const result = run(pullRequest(), { [PULL]: ok(pull(['plan:opus'])) });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('gated\n');
    expect(result.stderr).toContain('bench-exempt: pull request #156 does not carry the label benchmark-exempt');
  });

  it("reads the labels of the pull request a merge group's head_ref names", () => {
    const result = run(mergeGroup(), { [PULL]: ok(pull(['benchmark-exempt'])) });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('exempt\n');
  });

  it('reads the labels of the pull request whose merge commit a push names', () => {
    const result = run(push(), { [MERGED]: ok([pull(['benchmark-exempt'])]) });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('exempt\n');
  });

  it('says gated for a push no pull request merged', () => {
    const result = run(push(), { [MERGED]: ok([pull(['benchmark-exempt'], 'c'.repeat(40))]) });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('gated\n');
    expect(result.stderr).toContain(`bench-exempt: gated: no pull request merged ${SHA}`);
  });

  it('says gated for another event and reads nothing', () => {
    const result = run({ GITHUB_EVENT_NAME: 'workflow_dispatch' });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('gated\n');
    expect(result.stderr).toContain('bench-exempt: gated: the event workflow_dispatch comes from no pull request');
  });

  it('fails with the message of a gh that fails', () => {
    const result = run(pullRequest(), { [PULL]: { status: 1, stderr: 'boom\n' } });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('bench-exempt: gh api repos/{owner}/{repo}/pulls/156 failed: boom');
  });

  it('fails when gh prints no JSON', () => {
    const result = run(pullRequest(), { [PULL]: ok('not json') });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('bench-exempt: gh api repos/{owner}/{repo}/pulls/156 printed no JSON');
  });

  it('fails when gh cannot be started', () => {
    const result = run(pullRequest(), {}, join(dir, 'no-such-gh'));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('bench-exempt: gh cannot be started');
  });

  it('fails when gh runs past its timeout', () => {
    const event = { ...pullRequest(), BENCH_EXEMPT_GH_TIMEOUT: String(GH_HANG_TIMEOUT) };
    const result = run(event, { [PULL]: { status: 0, hang: true } });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(`bench-exempt: gh api ${PULL} timed out after ${GH_HANG_TIMEOUT} ms`);
  });

  it.each([
    ['a pull request without a list of labels', pullRequest(), { [PULL]: ok({ number: 156 }) }],
    ['a label without a name', pullRequest(), { [PULL]: ok({ number: 156, labels: [{}] }) }],
    ['a list of merged pull requests that is no list', push(), { [MERGED]: ok({}) }],
    ['a merged pull request without labels', push(), { [MERGED]: ok([{ number: 156, merge_commit_sha: SHA }]) }],
    ['a merged pull request without a number', push(), { [MERGED]: ok([{ merge_commit_sha: SHA, labels: [] }]) }],
  ])('fails on %s', (_name, event, answers) => {
    const result = run(event, answers);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('returned an unexpected shape');
  });

  it.each([
    ['a pull_request event without a number', pullRequest({}), 'the pull_request event names no pull request'],
    [
      'a merge_group head_ref of no queue',
      mergeGroup('refs/heads/main'),
      "the merge_group event's head_ref names no pull request",
    ],
    ['a push without a commit', push('main'), 'GITHUB_SHA is not a commit: main'],
    ['an event file that is no JSON', pullRequest('{'), 'cannot read the event'],
    [
      'a missing event file',
      { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: join(dir, 'missing.json') },
      `cannot read the event ${join(dir, 'missing.json')}`,
    ],
    ['no event file', { GITHUB_EVENT_NAME: 'pull_request' }, 'GITHUB_EVENT_PATH names no event file'],
  ])('fails on %s', (_name, event, message) => {
    const result = run(event);

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(`bench-exempt: ${message}`);
  });
});
