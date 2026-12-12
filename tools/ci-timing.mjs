// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Prints how long the newest completed runs of a GitHub Actions workflow took: each run's wall time, each job's time
// and, under each job, each step that took 30 seconds or more; then, per job name, the median and the longest time over
// those runs. It reads the runs with `gh api`, from the repository of the working folder, or from a JSON file with
// --input: {"runs":[{"id","event","head_branch","run_started_at","updated_at","jobs":[{"name","started_at",
// "completed_at","steps":[{"name","started_at","completed_at"}]}]}]}. A job or step without both times is left out.
// Usage: node tools/ci-timing.mjs [--workflow <file>] [--runs <count>] [--input <file>]
// --workflow names a file in .github/workflows/, ci.yml by default; --runs is 1 to 100, 10 by default.
// CI_TIMING_GH names the program that stands for gh, which the test of this script points at a fake.
// Exit code: 0 when the times are printed, 1 when gh fails or the input cannot be read or is malformed, 2 on a usage
// error.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const GH = process.env.CI_TIMING_GH ?? 'gh';
const WORKFLOW = /^[A-Za-z0-9._-]+\.ya?ml$/;
const COUNT = /^[1-9][0-9]?$|^100$/;
const LONG_STEP_SECONDS = 30;

function fail(message, code) {
  console.error(`ci-timing: ${message}`);
  return code;
}

/** Reads one `gh api` path as JSON; returns `{ value }`, or `{ error }` with the message. */
function ghApi(path) {
  const result = spawnSync(GH, ['api', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error !== undefined) return { error: `gh cannot be started: ${result.error.message}` };
  if (result.status !== 0) return { error: `gh api ${path} failed: ${(result.stderr ?? '').trim()}` };
  try {
    return { value: JSON.parse(result.stdout) };
  } catch {
    return { error: `gh api ${path} printed no JSON` };
  }
}

/**
 * The newest `count` completed runs of the workflow, each with its jobs; returns `{ value }` or `{ error }`. A reply
 * whose list is missing or is no array is an error, never an empty list. A run's jobs are read from one page of 100,
 * which is far more than any run of this repository's workflows has.
 */
function fetchRuns(workflow, count) {
  const listPath = `repos/{owner}/{repo}/actions/workflows/${workflow}/runs?per_page=${count}&status=completed`;
  const list = ghApi(listPath);
  if (list.error !== undefined) return list;
  if (!Array.isArray(list.value?.workflow_runs)) return { error: `gh api ${listPath} returned an unexpected shape` };
  const runs = [];
  for (const run of list.value.workflow_runs) {
    const jobsPath = `repos/{owner}/{repo}/actions/runs/${run.id}/jobs?per_page=100`;
    const jobs = ghApi(jobsPath);
    if (jobs.error !== undefined) return jobs;
    if (!Array.isArray(jobs.value?.jobs)) return { error: `gh api ${jobsPath} returned an unexpected shape` };
    runs.push({ ...run, jobs: jobs.value.jobs });
  }
  return { value: { runs } };
}

/** The whole seconds from one ISO time to another, or null when either is missing or unreadable. */
function seconds(from, to) {
  const start = Date.parse(from ?? '');
  const end = Date.parse(to ?? '');
  return Number.isNaN(start) || Number.isNaN(end) ? null : Math.round((end - start) / 1000);
}

/** The median of a list of numbers: the middle one, or the mean of the middle two for an even count. */
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function main(args) {
  let workflow = 'ci.yml';
  let count = 10;
  let input = '';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const value = args[i + 1];
    if (arg === '--workflow') {
      if (value === undefined || !WORKFLOW.test(value)) return fail('--workflow needs a file name such as ci.yml', 2);
      workflow = value;
      i++;
    } else if (arg === '--runs') {
      if (value === undefined || !COUNT.test(value)) return fail('--runs needs a whole number from 1 to 100', 2);
      count = Number(value);
      i++;
    } else if (arg === '--input') {
      if (value === undefined) return fail('--input needs a file', 2);
      input = value;
      i++;
    } else {
      return fail(`unknown option ${arg}`, 2);
    }
  }

  let data;
  if (input === '') {
    const fetched = fetchRuns(workflow, count);
    if (fetched.error !== undefined) return fail(fetched.error, 1);
    data = fetched.value;
  } else {
    try {
      data = JSON.parse(readFileSync(resolve(process.cwd(), input), 'utf8'));
    } catch (error) {
      return fail(`cannot read ${input}: ${error instanceof Error ? error.message : String(error)}`, 1);
    }
  }
  if (!Array.isArray(data?.runs) || data.runs.some((run) => !Array.isArray(run?.jobs))) {
    return fail('the input has no list of runs, each with a list of jobs', 1);
  }

  const byJob = new Map();
  for (const run of data.runs) {
    const wall = seconds(run.run_started_at, run.updated_at);
    console.log(`run ${run.id} ${run.event} ${run.head_branch} ${wall ?? '?'}s`);
    for (const job of run.jobs) {
      const time = seconds(job.started_at, job.completed_at);
      if (time === null) continue;
      console.log(`  ${job.name} ${time}s`);
      byJob.set(job.name, [...(byJob.get(job.name) ?? []), time]);
      for (const step of job.steps ?? []) {
        const stepTime = seconds(step.started_at, step.completed_at);
        if (stepTime !== null && stepTime >= LONG_STEP_SECONDS) console.log(`    ${step.name} ${stepTime}s`);
      }
    }
  }
  console.log(`jobs over ${data.runs.length} runs:`);
  for (const name of [...byJob.keys()].sort()) {
    const times = byJob.get(name);
    console.log(`  ${name}: median ${median(times)}s, longest ${Math.max(...times)}s`);
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
