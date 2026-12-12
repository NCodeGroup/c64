// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Loaded with node --import, it makes `node api <path>` answer as `gh api <path>` does, so that
// test/tools/ci-timing.test.ts can run tools/ci-timing.mjs with CI_TIMING_GH set to the node binary. FAKE_GH picks the
// answer: "ok" serves one completed run of roms.yml and its jobs, "fail" exits 1 with a message, "text" prints text
// that is no JSON, "jobs-fail" serves the run and fails its jobs, "empty" serves a list with no runs, "shape" answers the list with an object that has no
// `workflow_runs` and "jobs-shape" answers the jobs with `null`.
// A process whose first argument is no gh path, such as the script itself, runs as usual.

import { writeSync } from 'node:fs';

const LIST = 'repos/{owner}/{repo}/actions/workflows/roms.yml/runs?per_page=3&status=completed';
const JOBS = 'repos/{owner}/{repo}/actions/runs/7/jobs?per_page=100';
const path = process.argv[2];

function answer(code, out, err = '') {
  if (out !== '') writeSync(1, out);
  if (err !== '') writeSync(2, err);
  process.exit(code);
}

if (path?.startsWith('repos/{owner}/{repo}/')) {
  const mode = process.env.FAKE_GH;
  if (mode === 'fail') answer(1, '', 'boom\n');
  if (mode === 'text') answer(0, 'not json');
  if (mode === 'shape') answer(0, '{}');
  if (mode === 'empty') answer(0, JSON.stringify({ workflow_runs: [] }));
  if (path === LIST) {
    answer(
      0,
      JSON.stringify({
        workflow_runs: [
          {
            id: 7,
            event: 'push',
            head_branch: 'main',
            run_started_at: '2026-12-12T00:00:00Z',
            updated_at: '2026-12-12T00:02:00Z',
          },
        ],
      }),
    );
  }
  if (path === JOBS && mode === 'jobs-shape') answer(0, 'null');
  if (path === JOBS && mode === 'jobs-fail') answer(1, '', 'no jobs\n');
  if (path === JOBS) {
    const steps = [
      { name: 'Build the oracle', started_at: '2026-12-12T00:00:10Z', completed_at: '2026-12-12T00:01:00Z' },
    ];
    answer(
      0,
      JSON.stringify({
        jobs: [{ name: 'ROM tests', started_at: '2026-12-12T00:00:05Z', completed_at: '2026-12-12T00:01:55Z', steps }],
      }),
    );
  }
  answer(1, '', `unexpected path ${path}\n`);
}
