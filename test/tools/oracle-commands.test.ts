// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { buildJobs, FETCH_TIMEOUT_MS, fetchArgs, gitEnv } from '../../tools/oracle/commands.mjs';

describe('tools/oracle/commands.mjs', () => {
  it('builds with as many jobs as there are processors', () => {
    expect(buildJobs({}, 4)).toBe(4);
  });

  it('builds with the jobs CMAKE_BUILD_PARALLEL_LEVEL names', () => {
    expect(buildJobs({ CMAKE_BUILD_PARALLEL_LEVEL: '2' }, 8)).toBe(2);
  });

  it.each(['', '0', '-1', 'abc', '2.5', '10000'])('ignores CMAKE_BUILD_PARALLEL_LEVEL "%s"', (level) => {
    expect(buildJobs({ CMAKE_BUILD_PARALLEL_LEVEL: level }, 4)).toBe(4);
  });

  it('builds with one job when no processor is reported', () => {
    expect(buildJobs({}, 0)).toBe(1);
  });

  it('runs git with terminal prompts turned off and the rest of the environment kept', () => {
    expect(gitEnv({ PATH: '/bin' })).toEqual({ PATH: '/bin', GIT_TERMINAL_PROMPT: '0' });
  });

  it('fetches the pinned commit and aborts a transfer slower than 1,000 bytes a second for 60 seconds', () => {
    expect(fetchArgs('/c', 'abc')).toEqual([
      '-C',
      '/c',
      '-c',
      'http.lowSpeedLimit=1000',
      '-c',
      'http.lowSpeedTime=60',
      'fetch',
      '--depth',
      '1',
      'origin',
      'abc',
    ]);
  });

  it('gives a fetch 15 minutes', () => {
    expect(FETCH_TIMEOUT_MS).toBe(900_000);
  });
});
