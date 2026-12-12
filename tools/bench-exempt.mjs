// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Says whether the change CI's Benchmark job measures is exempt from the 10% gate: whether the pull request it comes
// from carries the label benchmark-exempt (ADR-1033, docs/decisions/1033-a-story-that-adds-a-chips-output-may-land-
// above-the-benchmark-gate.md; docs/designs/emulator-design.md, section 12). It reads the event GitHub Actions names
// in GITHUB_EVENT_NAME, GITHUB_EVENT_PATH and GITHUB_SHA, and the pull request's labels through `gh api` as it runs,
// never from the event's payload, so a re-run after a person sets the label sees it:
// - pull_request: the event's pull request;
// - merge_group: the pull request the merge group's head_ref names, refs/heads/gh-readonly-queue/<base>/pr-<n>-<sha>;
// - push: the pull request whose merge commit is GITHUB_SHA; a commit no pull request merged is not exempt;
// - any other event: not exempt, and nothing is read.
// It prints `exempt` or `gated` on stdout, and on stderr the pull request it read.
// BENCH_EXEMPT_GH names the program that stands for gh, which the test of this script points at a fake.
// Each gh call may run for GH_TIMEOUT before it is killed, so a gh that hangs fails the job with a message instead of
// stalling it to the job's time limit; BENCH_EXEMPT_GH_TIMEOUT, a whole number of milliseconds, overrides it for the
// test of a gh that hangs.
// Usage: node tools/bench-exempt.mjs
// Exit code: 0 with the verdict printed; 1 when the event can't be read or names no pull request where it must, or
// when gh fails, times out or answers in an unexpected shape, since a failed read never counts as a pull request with
// no label.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const GH = process.env.BENCH_EXEMPT_GH ?? 'gh';
/** How long one gh call may run, in milliseconds: a conservative bound for one API read, not a measurement. */
const GH_TIMEOUT = 60_000;
const GH_TIMEOUT_TEXT = process.env.BENCH_EXEMPT_GH_TIMEOUT ?? '';
const ghTimeout = /^[1-9][0-9]{0,8}$/.test(GH_TIMEOUT_TEXT) ? Number(GH_TIMEOUT_TEXT) : GH_TIMEOUT;
const LABEL = 'benchmark-exempt';
const QUEUE_REF = /^refs\/heads\/gh-readonly-queue\/.+\/pr-([1-9][0-9]*)-[0-9a-f]+$/;
const SHA = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

function fail(message) {
  console.error(`bench-exempt: ${message}`);
  return 1;
}

/** Reads one `gh api` path as JSON; returns `{ value }`, or `{ error }` with the message. */
function ghApi(path) {
  const result = spawnSync(GH, ['api', path], { encoding: 'utf8', timeout: ghTimeout, killSignal: 'SIGKILL' });
  if (result.error?.code === 'ETIMEDOUT') return { error: `gh api ${path} timed out after ${ghTimeout} ms` };
  if (result.error !== undefined) return { error: `gh cannot be started: ${result.error.message}` };
  if (result.status !== 0) return { error: `gh api ${path} failed: ${(result.stderr ?? '').trim()}` };
  try {
    return { value: JSON.parse(result.stdout) };
  } catch {
    return { error: `gh api ${path} printed no JSON` };
  }
}

/** The names of a pull request's labels, or undefined when it has no list of named labels. */
function labelNames(pull) {
  if (!Array.isArray(pull?.labels) || !pull.labels.every((label) => typeof label?.name === 'string')) return undefined;
  return pull.labels.map((label) => label.name);
}

/** Reads the pull request with the number; returns `{ number, labels }` or `{ error }`. */
function readPull(number) {
  const path = `repos/{owner}/{repo}/pulls/${number}`;
  const pull = ghApi(path);
  if (pull.error !== undefined) return pull;
  const labels = labelNames(pull.value);
  return labels === undefined ? { error: `gh api ${path} returned an unexpected shape` } : { number, labels };
}

/**
 * Reads the pull request whose merge commit is the SHA; returns `{ number, labels }`, `{ none: true }` or `{ error }`.
 */
function readMergedPull(sha) {
  // A merge commit links few pull requests, and 100 is the largest page GitHub answers, so one page holds them all.
  const path = `repos/{owner}/{repo}/commits/${sha}/pulls?per_page=100`;
  const list = ghApi(path);
  if (list.error !== undefined) return list;
  if (!Array.isArray(list.value)) return { error: `gh api ${path} returned an unexpected shape` };
  const pull = list.value.find((p) => p?.merge_commit_sha === sha);
  if (pull === undefined) return { none: true };
  const labels = labelNames(pull);
  if (labels === undefined || !Number.isSafeInteger(pull.number)) {
    return { error: `gh api ${path} returned an unexpected shape` };
  }
  return { number: pull.number, labels };
}

/** Finds the pull request the event belongs to; returns `{ number, labels }`, `{ none: reason }` or `{ error }`. */
function findPull(eventName) {
  if (eventName !== 'pull_request' && eventName !== 'merge_group' && eventName !== 'push') {
    return { none: `the event ${eventName ?? '(none)'} comes from no pull request` };
  }
  if (eventName === 'push') {
    const sha = process.env.GITHUB_SHA ?? '';
    if (!SHA.test(sha)) return { error: `GITHUB_SHA is not a commit: ${sha}` };
    const merged = readMergedPull(sha);
    return merged.none === true ? { none: `no pull request merged ${sha}` } : merged;
  }
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) return { error: 'GITHUB_EVENT_PATH names no event file' };
  const file = resolve(process.cwd(), eventPath);
  let event;
  try {
    event = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return { error: `cannot read the event ${file}: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (eventName === 'pull_request') {
    const number = event?.pull_request?.number;
    if (!Number.isSafeInteger(number) || number <= 0) return { error: 'the pull_request event names no pull request' };
    return readPull(number);
  }
  const match = QUEUE_REF.exec(event?.merge_group?.head_ref ?? '');
  if (match === null) return { error: "the merge_group event's head_ref names no pull request" };
  return readPull(Number(match[1]));
}

function main() {
  const pull = findPull(process.env.GITHUB_EVENT_NAME);
  if (pull.error !== undefined) return fail(pull.error);
  if (pull.none !== undefined) {
    console.error(`bench-exempt: gated: ${pull.none}`);
    console.log('gated');
    return 0;
  }
  const exempt = pull.labels.includes(LABEL);
  console.error(
    `bench-exempt: pull request #${pull.number} ${exempt ? 'carries' : 'does not carry'} the label ${LABEL}`,
  );
  console.log(exempt ? 'exempt' : 'gated');
  return 0;
}

process.exitCode = main();
