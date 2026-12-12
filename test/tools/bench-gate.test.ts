// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/bench-gate.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/bench-gate.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-gate-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function standard(avg: number, worst = 0.5, frames = 3008) {
  return { frames, cyclesPerFrame: 19656, avgMsPerFrame: avg, worstMsPerFrame: worst };
}

function benchResult(pal: number, ntsc: number, worst = 0.5) {
  return {
    v: 1,
    workload: 'open-roms',
    runs: 1,
    machine: { platform: 'linux', arch: 'x64', imageOS: 'ubuntu24', cpu: 'AMD EPYC 7763', node: 'v26.13.1' },
    pal: standard(pal, worst),
    ntsc: standard(ntsc, worst),
  };
}

let counter = 0;

function write(value: unknown): string {
  const path = join(dir, `file-${counter++}.json`);
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
  return path;
}

function pair(base: unknown, head: unknown) {
  return ['--pair', write(base), write(head)];
}

function run(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
}

describe('tools/bench-gate.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('passes equal figures and says the worst frame is not gated', () => {
    const run1 = run(pair(benchResult(0.5, 0.5), benchResult(0.5, 0.5)));

    expect(run1.status).toBe(0);
    expect(run1.stdout).toContain('reported, not gated');
    expect(run1.stdout).toContain('pal: +0.0% against the base, the median of 1 pair (+0.0%)');
  });

  it('passes a head exactly 10% above its base', () => {
    expect(run(pair(benchResult(0.5, 0.5), benchResult(0.55, 0.55))).status).toBe(0);
  });

  it('fails a standard more than 10% above its base and names only that standard', () => {
    const run1 = run(pair(benchResult(0.5, 0.5), benchResult(0.5, 0.56)));

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain('ntsc: regression above 10%');
    expect(run1.stdout).not.toContain('pal: regression');
  });

  it('prints the ratio of a standard it fails', () => {
    const run1 = run(pair(benchResult(0.5, 0.5), benchResult(0.5, 0.56)));

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain('ntsc: +12.0% against the base, the median of 1 pair (+12.0%)');
  });

  it('names no exemption without --exempt', () => {
    const run1 = run(pair(benchResult(0.5, 0.5), benchResult(0.5, 0.56)), { GITHUB_ACTIONS: 'true' });

    expect(run1.stdout).not.toContain('exempt');
  });

  it('passes a standard more than 10% above its base when the change is exempt', () => {
    const run1 = run(['--exempt', ...pair(benchResult(0.5, 0.5), benchResult(0.5, 0.56))]);

    expect(run1.status).toBe(0);
    expect(run1.stdout).toContain('ntsc: above 10%, not gated: the change is exempt');
    expect(run1.stdout).not.toContain('regression');
  });

  it('prints the ratio of an exempt standard above 10%', () => {
    const run1 = run(['--exempt', ...pair(benchResult(0.5, 0.5), benchResult(0.5, 0.56))]);

    expect(run1.stdout).toContain('ntsc: +12.0% against the base, the median of 1 pair (+12.0%)');
  });

  it('says that the change is exempt', () => {
    const run1 = run(['--exempt', ...pair(benchResult(0.5, 0.5), benchResult(0.5, 0.5))]);

    expect(run1.stdout).toContain(
      'bench-gate: the change is exempt from the 10% gate (benchmark-exempt, ADR-1033): a ratio above 1.10 warns instead of failing',
    );
  });

  it('warns in GitHub Actions that the change is exempt', () => {
    const run1 = run(['--exempt', ...pair(benchResult(0.5, 0.5), benchResult(0.5, 0.56))], { GITHUB_ACTIONS: 'true' });

    expect(run1.stdout).toContain(
      '::warning title=Benchmark::The change is exempt from the 10% gate (benchmark-exempt, ADR-1033): a ratio above 1.10 warns instead of failing.',
    );
  });

  it('gates the median of the pairs, so one slow pair passes', () => {
    const base = benchResult(0.5, 0.5);
    const run1 = run([
      ...pair(base, benchResult(0.5, 0.5)),
      ...pair(base, benchResult(0.75, 0.5)),
      ...pair(base, benchResult(0.525, 0.5)),
    ]);

    expect(run1.status).toBe(0);
    expect(run1.stdout).toContain('pal: +5.0% against the base, the median of 3 pairs (+0.0%, +50.0%, +5.0%)');
  });

  it('fails when two of three pairs are more than 10% above', () => {
    const base = benchResult(0.5, 0.5);
    const run1 = run([
      ...pair(base, benchResult(0.5, 0.5)),
      ...pair(base, benchResult(0.6, 0.5)),
      ...pair(base, benchResult(0.6, 0.5)),
    ]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain('pal: regression above 10%');
  });

  it('takes the mean of the middle two pairs for an even count', () => {
    const base = benchResult(0.5, 0.5);
    const failing = run([...pair(base, benchResult(0.5, 0.5)), ...pair(base, benchResult(0.65, 0.5))]);
    const passing = run([...pair(base, benchResult(0.5, 0.5)), ...pair(base, benchResult(0.55, 0.5))]);

    expect(failing.status).toBe(1);
    expect(passing.status).toBe(0);
  });

  it("never gates the worst frame and prints the head's highest", () => {
    const run1 = run([
      ...pair(benchResult(0.5, 0.5, 1), benchResult(0.5, 0.5, 1000)),
      ...pair(benchResult(0.5, 0.5, 1), benchResult(0.5, 0.5, 2000)),
    ]);

    expect(run1.status).toBe(0);
    expect(run1.stdout).toContain('worst 2000 ms');
  });

  it('compares figures whatever machine each file names', () => {
    const base = {
      ...benchResult(0.5, 0.5),
      machine: {
        platform: 'linux',
        arch: 'x64',
        imageOS: 'ubuntu24',
        cpu: 'Intel(R) Xeon(R) 6975P-C',
        node: 'v26.13.1',
      },
    };
    const head: Record<string, unknown> = benchResult(0.5, 0.5);
    delete head.machine;

    expect(run(pair(base, head)).status).toBe(0);
  });

  it.each([
    { args: [], message: 'at least one --pair' },
    { args: ['--pair'], message: '--pair needs two files' },
    { args: ['--pair', 'a.json'], message: '--pair needs two files' },
    { args: ['--bogus'], message: 'bench-gate:' },
    { args: ['stray'], message: 'bench-gate:' },
  ])('exits 2 on the usage error $args', ({ args, message }) => {
    const run1 = run(args);

    expect(run1.status).toBe(2);
    expect(run1.stderr).toContain('bench-gate:');
    expect(run1.stderr).toContain(message);
  });

  it('exits 2 when a file is missing or is not JSON', () => {
    const base = write(benchResult(0.5, 0.5));
    const missing = run(['--pair', base, join(dir, 'missing.json')]);
    const malformed = run(['--pair', base, write('{')]);

    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain('cannot read');
    expect(malformed.status).toBe(2);
    expect(malformed.stderr).toContain('cannot read');
  });

  it.each([undefined, 0, -1, '0.5'])('exits 2 when a figure is not a positive number: %s', (figure) => {
    const head = benchResult(0.5, 0.5);
    const broken = { ...head, pal: { ...head.pal, avgMsPerFrame: figure } };

    const run1 = run(pair(benchResult(0.5, 0.5), broken));

    expect(run1.status).toBe(2);
    expect(run1.stderr).toContain('pal.avgMsPerFrame is not a positive number');
  });

  it('exits 2 when the two files of a pair measured different frames', () => {
    const head = { ...benchResult(0.5, 0.5), pal: standard(0.5, 0.5, 2) };

    const run1 = run(pair(benchResult(0.5, 0.5), head));

    expect(run1.status).toBe(2);
    expect(run1.stderr).toContain('measured different frames of pal');
  });
});
