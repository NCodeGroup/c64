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
