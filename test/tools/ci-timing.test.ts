// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/ci-timing.mjs', import.meta.url));
const FAKE_GH = fileURLToPath(new URL('./fake-gh.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/ci-timing.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: the 30 s that GIT_TIMEOUT gives git in test/tools/oracle-fetch.test.ts.
 */
const NODE_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-ci-timing-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

let counter = 0;

function write(value: unknown): string {
  const path = join(dir, `runs-${counter++}.json`);
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
  return path;
}

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

function job(name: string, start: string, end: string, steps: unknown[] = []) {
  return { name, started_at: start, completed_at: end, steps };
}

const RUNS = {
  runs: [
    {
      id: 2,
      event: 'pull_request',
      head_branch: 'topic',
      run_started_at: '2026-12-12T01:00:00Z',
      updated_at: '2026-12-12T01:15:00Z',
      jobs: [
        job('Oracle (windows-latest)', '2026-12-12T01:00:10Z', '2026-12-12T01:14:10Z', [
          { name: 'Build the oracle', started_at: '2026-12-12T01:00:30Z', completed_at: '2026-12-12T01:13:30Z' },
          { name: 'Fetch the assets', started_at: '2026-12-12T01:00:20Z', completed_at: '2026-12-12T01:00:29Z' },
        ]),
        job('Benchmark', '2026-12-12T01:00:10Z', '2026-12-12T01:01:40Z'),
        { name: 'Skipped', started_at: null, completed_at: null, steps: [] },
      ],
    },
    {
      id: 1,
      event: 'push',
      head_branch: 'main',
      run_started_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:02:00Z',
      jobs: [
        job('Oracle (windows-latest)', '2026-12-12T00:00:05Z', '2026-12-12T00:01:05Z'),
        job('Benchmark', '2026-12-12T00:00:05Z', '2026-12-12T00:01:15Z'),
      ],
    },
  ],
};

describe('tools/ci-timing.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('prints each run, its jobs and their steps of 30 seconds or more', () => {
    const result = run(['--input', write(RUNS)]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('run 2 pull_request topic 900s\n  Oracle (windows-latest) 840s\n');
    expect(result.stdout).toContain('    Build the oracle 780s\n  Benchmark 90s\n');
    expect(result.stdout).not.toContain('Fetch the assets');
    expect(result.stdout).not.toContain('Skipped');
    expect(result.stdout).toContain('run 1 push main 120s\n');
  });

  it('prints the median and the longest time of each job over the runs', () => {
    const result = run(['--input', write(RUNS)]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      'jobs over 2 runs:\n  Benchmark: median 80s, longest 90s\n  Oracle (windows-latest): median 450s, longest 840s\n',
    );
  });

  it.each([
    [['--workflow'], '--workflow needs a file name such as ci.yml'],
    [['--workflow', '../ci.yml'], '--workflow needs a file name such as ci.yml'],
    [['--runs', '0'], '--runs needs a whole number from 1 to 100'],
    [['--runs', '101'], '--runs needs a whole number from 1 to 100'],
    [['--input'], '--input needs a file'],
    [['--fast'], 'unknown option --fast'],
  ])('refuses %j', (args, message) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`ci-timing: ${message}`);
  });

  it('fails on an input it cannot read', () => {
    const result = run(['--input', join(dir, 'missing.json')]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ci-timing: cannot read');
  });

  it.each([['not json'], [{ runs: 'none' }], [{ runs: [{ id: 1 }] }]])('fails on the malformed input %j', (value) => {
    const result = run(['--input', write(value)]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      typeof value === 'string' ? 'ci-timing: cannot read' : 'ci-timing: the input has no list of runs',
    );
  });

  it('fails when gh cannot be started', () => {
    // Windows names the variable Path: every spelling is dropped before PATH is set to a folder without gh.
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
    const result = spawnSync(process.execPath, [SCRIPT, '--runs', '1'], {
      encoding: 'utf8',
      env: { ...env, PATH: dir },
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ci-timing: gh cannot be started');
  });

  it('prints "?" for the wall time of a run that has no start time', () => {
    const result = run(['--input', write({ runs: [{ id: 3, event: 'push', head_branch: 'main', jobs: [] }] })]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('run 3 push main ?s\njobs over 1 runs:\n');
  });

  describe('with gh answered by test/tools/fake-gh.mjs', () => {
    function runGh(mode: string, args: string[] = ['--workflow', 'roms.yml', '--runs', '3']) {
      return spawnSync(process.execPath, [SCRIPT, ...args], {
        encoding: 'utf8',
        env: {
          ...process.env,
          CI_TIMING_GH: process.execPath,
          NODE_OPTIONS: `--import ${pathToFileURL(FAKE_GH).href}`,
          FAKE_GH: mode,
        },
      });
    }

    it('reads the runs of the workflow and the jobs of each run through gh', () => {
      const result = runGh('ok');

      expect(result.status).toBe(0);
      expect(result.stdout).toBe(
        'run 7 push main 120s\n  ROM tests 110s\n    Build the oracle 50s\n' +
          'jobs over 1 runs:\n  ROM tests: median 110s, longest 110s\n',
      );
    });

    it('fails with the message of a gh that fails', () => {
      const result = runGh('fail');

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        'ci-timing: gh api repos/{owner}/{repo}/actions/workflows/roms.yml/runs?per_page=3&status=completed failed: boom',
      );
    });

    it('fails when gh prints no JSON', () => {
      const result = runGh('text');

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('ci-timing: gh api repos/{owner}/{repo}/actions/workflows/roms.yml/runs');
      expect(result.stderr).toContain('printed no JSON');
    });

    it('fails when the jobs of a run cannot be read', () => {
      const result = runGh('jobs-fail');

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        'ci-timing: gh api repos/{owner}/{repo}/actions/runs/7/jobs?per_page=100 failed: no jobs',
      );
    });

    it('fails when the list of runs is missing from the reply', () => {
      const result = runGh('shape');

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        'ci-timing: gh api repos/{owner}/{repo}/actions/workflows/roms.yml/runs?per_page=3&status=completed returned an unexpected shape',
      );
    });

    it('fails when the jobs of a run are missing from the reply', () => {
      const result = runGh('jobs-shape');

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        'ci-timing: gh api repos/{owner}/{repo}/actions/runs/7/jobs?per_page=100 returned an unexpected shape',
      );
    });

    it('prints no run when the workflow has none', () => {
      const result = runGh('empty', []);

      expect(result.status).toBe(0);
      expect(result.stdout).toBe('jobs over 0 runs:\n');
    });
  });
});
