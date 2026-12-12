// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Loaded with node --import, it makes `node api <path>` answer as `gh api <path>` does, from the JSON file that
// FAKE_GH_ANSWERS names: an object whose keys are gh paths and whose values are `{ "status", "stdout", "stderr" }`. A
// path the file doesn't hold exits 1 with `unexpected path <path>`. test/tools/bench-exempt.test.ts runs
// tools/bench-exempt.mjs with BENCH_EXEMPT_GH set to the node binary and this module imported.
// A process whose first argument is no gh path, such as the script itself, runs as usual.

import { readFileSync, writeSync } from 'node:fs';

const path = process.argv[2];

if (path?.startsWith('repos/{owner}/{repo}/')) {
  const answers = JSON.parse(readFileSync(process.env.FAKE_GH_ANSWERS ?? '', 'utf8'));
  const answer = Object.hasOwn(answers, path)
    ? answers[path]
    : { status: 1, stdout: '', stderr: `unexpected path ${path}\n` };
  if (answer.stdout) writeSync(1, answer.stdout);
  if (answer.stderr) writeSync(2, answer.stderr);
  process.exit(answer.status);
}
