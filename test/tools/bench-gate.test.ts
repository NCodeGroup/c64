// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/bench-gate.mjs', import.meta.url));

const dir = mkdtempSync(join(tmpdir(), 'c64-bench-gate-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function standard(normalized: number, worst = 0.5) {
  return {
    frames: 3008,
    cyclesPerFrame: 19656,
    avgMsPerFrame: 0.25,
    worstMsPerFrame: worst,
    calibrationMs: 0.5,
    normalized,
  };
}

function benchResult(pal: number, ntsc: number, worst = 0.5) {
  return {
    v: 1,
    workload: 'bench/cpu.start.json',
    runs: 3,
    machine: { platform: 'linux', arch: 'arm64', imageOS: 'ubuntu26', cpu: 'Neoverse-N2', node: 'v26.13.1' },
    pal: standard(pal, worst),
    ntsc: standard(ntsc, worst),
  };
}

function onMachine(value: object, cpu: string, arch = 'x64') {
  return { ...value, machine: { platform: 'linux', arch, imageOS: 'ubuntu26', cpu, node: 'v26.13.1' } };
}

let counter = 0;

function write(value: unknown): string {
  const path = join(dir, `file-${counter++}.json`);
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
  return path;
}

function run(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

describe('tools/bench-gate.mjs', () => {
  it('passes equal figures and says the worst frame is not gated', () => {
    const baseline = write(benchResult(0.5, 0.5));
    const result = write(benchResult(0.5, 0.5));

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(0);
    expect(run1.stdout).toContain('reported, not gated');
  });

  it('passes exactly 10% above the baseline', () => {
    const baseline = write(benchResult(0.5, 0.5));
    const result = write(benchResult(0.55, 0.55));

    expect(run(['--baseline', baseline, '--result', result]).status).toBe(0);
  });

  it('fails a standard more than 10% above the baseline and names only that standard', () => {
    const baseline = write(benchResult(0.5, 0.5));
    const result = write(benchResult(0.5, 0.56));

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain('ntsc: regression above 10%');
    expect(run1.stdout).not.toContain('pal: regression');
  });

  it('never gates the worst frame', () => {
    const baseline = write(benchResult(0.5, 0.5, 1));
    const result = write(benchResult(0.5, 0.5, 1000));

    expect(run(['--baseline', baseline, '--result', result]).status).toBe(0);
  });

  it('prints the result as the baseline to record when the baseline is missing', () => {
    const missing = join(dir, 'missing.json');
    const value = benchResult(0.5, 0.6);
    const result = write(value);

    const run1 = run(['--baseline', missing, '--result', result]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain('is missing');
    const between = run1.stdout.split('--- baseline begin ---\n')[1]?.split('\n--- baseline end ---')[0];
    expect(JSON.parse(between ?? '')).toEqual(value);
  });

  it('exits 2 without arguments', () => {
    const run1 = run([]);

    expect(run1.status).toBe(2);
    expect(run1.stderr).toContain('bench-gate:');
  });

  it('exits 2 when an option has no file', () => {
    const run1 = run(['--baseline']);
    const run2 = run(['--baseline', 'x', '--result']);

    expect(run1.status).toBe(2);
    expect(run1.stderr).toContain('--baseline needs a file');
    expect(run2.status).toBe(2);
    expect(run2.stderr).toContain('--result needs a file');
  });

  it('exits 2 when a figure is not a positive number', () => {
    const baseline = write(benchResult(0.5, 0.5));
    const value = benchResult(0.5, 0.5);
    const result = write({ ...value, pal: { ...value.pal, normalized: 'x' } });

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(2);
    expect(run1.stderr).toContain('pal.normalized is not a positive number');
  });

  it('exits 2 when a file is not JSON', () => {
    const baseline = write(benchResult(0.5, 0.5));
    const result = write('not json');

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(2);
    expect(run1.stderr).toContain('cannot read');
  });

  it('exits 2 when the baseline is malformed', () => {
    const baseline = write({ pal: {}, ntsc: {} });
    const result = write(benchResult(0.5, 0.5));

    expect(run(['--baseline', baseline, '--result', result]).status).toBe(2);
  });

  it('compares no figures across CPU models and prints the result to record', () => {
    // CI's figures for unchanged code: the baseline from an Intel Xeon 6975P-C, the result from an AMD EPYC 9V74.
    const baseline = write(onMachine(benchResult(0.00226572, 0.00197061), 'Intel(R) Xeon(R) 6975P-C'));
    const value = onMachine(benchResult(0.00251412, 0.00217909), 'AMD EPYC 9V74 80-Core Processor');
    const result = write(value);

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain(
      'was measured on x64 AMD EPYC 9V74 80-Core Processor, and the baseline on x64 Intel(R) Xeon(R) 6975P-C',
    );
    expect(run1.stdout).not.toContain('regression above 10%');
    const between = run1.stdout.split('--- baseline begin ---\n')[1]?.split('\n--- baseline end ---')[0];
    expect(JSON.parse(between ?? '')).toEqual(value);
  });

  it('compares no figures across architectures', () => {
    const baseline = write(onMachine(benchResult(0.5, 0.5), 'Neoverse-N2', 'x64'));
    const result = write(onMachine(benchResult(0.5, 0.5), 'Neoverse-N2', 'arm64'));

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain('was measured on arm64 Neoverse-N2, and the baseline on x64 Neoverse-N2');
  });

  it("refuses a result that doesn't name its CPU model", () => {
    const baseline = write(benchResult(0.5, 0.5));
    const result = write(onMachine(benchResult(0.5, 0.5), 'unknown', 'arm64'));

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain("doesn't name its CPU model");
    expect(run1.stdout).not.toContain('--- baseline begin ---');
  });

  it("prints the result to record when the baseline doesn't name its CPU model", () => {
    const baseline = write(onMachine(benchResult(0.5, 0.5), 'unknown', 'arm64'));
    const value = benchResult(0.5, 0.5);
    const result = write(value);

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain("doesn't name its CPU model");
    const between = run1.stdout.split('--- baseline begin ---\n')[1]?.split('\n--- baseline end ---')[0];
    expect(JSON.parse(between ?? '')).toEqual(value);
  });

  it('gates a regression measured on the CPU model of the baseline', () => {
    const baseline = write(onMachine(benchResult(0.5, 0.5), 'Neoverse-N2', 'arm64'));
    const result = write(onMachine(benchResult(0.56, 0.5), 'Neoverse-N2', 'arm64'));

    const run1 = run(['--baseline', baseline, '--result', result]);

    expect(run1.status).toBe(1);
    expect(run1.stdout).toContain('pal: regression above 10%');
    expect(run1.stdout).not.toContain('ntsc: regression');
  });
});
