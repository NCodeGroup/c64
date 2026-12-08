// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The options tools/oracle/fetch.mjs starts its commands with, apart so that tests can check them without a build.

import { availableParallelism } from 'node:os';

const LEVEL = /^[1-9][0-9]{0,3}$/;

/**
 * The number of compiles the runner's build runs at once: CMAKE_BUILD_PARALLEL_LEVEL when it is a whole number from 1
 * to 9999, else the processors Node.js may use. A bare `cmake --build --parallel` lets make start every compile at
 * once, which runs a CI runner out of memory.
 * @param {Record<string, string | undefined>} env the environment
 * @param {number} cpus the processors Node.js may use
 * @returns {number}
 */
export function buildJobs(env = process.env, cpus = availableParallelism()) {
  const level = env.CMAKE_BUILD_PARALLEL_LEVEL;
  if (level !== undefined && LEVEL.test(level)) return Number(level);
  return Math.max(1, cpus);
}

/** The longest a fetch of the pinned commit may take, in milliseconds, before it fails. */
export const FETCH_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * The environment git runs in: the given one with GIT_TERMINAL_PROMPT=0, so a remote that asks for credentials fails
 * at once instead of waiting for an answer.
 * @param {Record<string, string | undefined>} env the environment
 * @returns {Record<string, string | undefined>}
 */
export function gitEnv(env = process.env) {
  return { ...env, GIT_TERMINAL_PROMPT: '0' };
}

/**
 * The arguments of the fetch of the pinned commit into the checkout: git aborts a transfer that moves fewer than 1,000
 * bytes a second for 60 seconds.
 * @param {string} checkout the checkout's folder
 * @param {string} commit the pinned commit
 * @returns {string[]}
 */
export function fetchArgs(checkout, commit) {
  return [
    '-C',
    checkout,
    '-c',
    'http.lowSpeedLimit=1000',
    '-c',
    'http.lowSpeedTime=60',
    'fetch',
    '--depth',
    '1',
    'origin',
    commit,
  ];
}
