// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/build-sid.mjs', import.meta.url));

/**
 * Room for the child process a test starts, node running tools/build-sid.mjs with a stand-in compiler, while a full run
 * loads the machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const CHILD_TIMEOUT = 30_000;

/** A compiler that writes the word fake to its last argument, the file it builds, and one that always fails. */
const WRITES_OUTPUT = '#!/bin/sh\nfor last; do :; done\nprintf fake > "$last"\n';
const FAILS = '#!/bin/sh\nexit 1\n';
/** A compiler that writes the word fake to the file it builds and adds the file's path to outputs.log beside bin. */
const LOGS_OUTPUT =
  '#!/bin/sh\nfor last; do :; done\nprintf fake > "$last"\nprintf "%s\\n" "$last" >> "$(dirname "$0")/../outputs.log"\n';
/**
 * A compiler that writes the word fake to the file it builds and adds that file's path to zeroed.log beside bin when
 * its arguments hold the flag that zeroes locals.
 */
const LOGS_ZEROED =
  '#!/bin/sh\nfor last; do :; done\nprintf fake > "$last"\nlog="$(dirname "$0")/../zeroed.log"\n: >> "$log"\n' +
  'case " $* " in *" -ftrivial-auto-var-init=zero "*) printf "%s\\n" "$last" >> "$log";; esac\n';
const NO_SCRIPTS = process.platform === 'win32';
const FAKE = Buffer.from('fake');

const dir = mkdtempSync(join(tmpdir(), 'c64-build-sid-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

let folderCount = 0;
function folder(name: string): string {
  return join(dir, `${name}-${++folderCount}`);
}

/** A stand-in toolchain whose bin/clang holds the script, with the file mode given. */
function toolchain(script: string, mode = 0o755): string {
  const root = folder('toolchain');
  mkdirSync(join(root, 'bin'), { recursive: true });
  const clang = join(root, 'bin', 'clang');
  writeFileSync(clang, script);
  chmodSync(clang, mode);
  return root;
}

function build(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: CHILD_TIMEOUT });
}

function sha(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('tools/build-sid.mjs', () => {
  it.each([
    [['--bogus'], 'build-sid: unknown option --bogus\n'],
    [['--out'], 'build-sid: --out needs a folder\n'],
    [['--toolchain'], 'build-sid: --toolchain needs a folder\n'],
  ])('exits 2 on the arguments %j', { timeout: CHILD_TIMEOUT }, (args, line) => {
    const result = build(args);

    expect([result.status, result.stderr]).toEqual([2, line]);
  });

  it('skips the build when the toolchain is missing', { timeout: CHILD_TIMEOUT }, () => {
    const toolchainFolder = folder('missing');
    const out = folder('out');

    const result = build(['--toolchain', toolchainFolder, '--out', out]);

    expect([result.status, result.stdout, existsSync(join(out, 'sid.wasm'))]).toEqual([
      0,
      `build-sid: skipped: the wasi-sdk is missing at ${toolchainFolder}; run node tools/fetch-toolchains.mjs\n`,
      false,
    ]);
  });

  it('exits 3 when the toolchain is missing and --require-toolchain is given', { timeout: CHILD_TIMEOUT }, () => {
    const result = build(['--toolchain', folder('missing'), '--out', folder('out'), '--require-toolchain']);

    expect([result.status, result.stderr]).toEqual([3, expect.stringContaining('the wasi-sdk is missing')]);
  });

  it('exits 1 when the output folder cannot be made', { timeout: CHILD_TIMEOUT }, () => {
    const file = join(dir, 'a-file');
    writeFileSync(file, 'not a folder');
    const out = join(file, 'out');

    const result = build(['--toolchain', folder('missing'), '--out', out]);

    expect([result.status, result.stderr.startsWith(`build-sid: cannot build into ${out}: `)]).toEqual([1, true]);
  });

  it.skipIf(NO_SCRIPTS)('exits 1 and names the source when clang fails', { timeout: CHILD_TIMEOUT }, () => {
    const result = build(['--toolchain', toolchain(FAILS), '--out', folder('out')]);

    expect([result.status, /^build-sid: clang failed on .*Dac\.cpp$/m.test(result.stderr)]).toEqual([1, true]);
  });

  it.skipIf(NO_SCRIPTS)('exits 1 when clang cannot be started', { timeout: CHILD_TIMEOUT }, () => {
    const root = toolchain(FAILS, 0o644);

    const result = build(['--toolchain', root, '--out', folder('out')]);

    expect([
      result.status,
      result.stderr.startsWith(`build-sid: cannot start ${join(root, 'bin', 'clang')}: `),
    ]).toEqual([1, true]);
  });

  it.skipIf(NO_SCRIPTS)(
    'names the objects of SID.cpp and sid.cpp apart on a file system that ignores case',
    { timeout: CHILD_TIMEOUT },
    () => {
      const root = toolchain(LOGS_OUTPUT);

      build(['--toolchain', root, '--out', folder('out')]);

      const outputs = readFileSync(join(root, 'outputs.log'), 'utf8')
        .trim()
        .split('\n')
        .map((file) => basename(file));
      expect(outputs.filter((name) => name.toLowerCase().endsWith('sid.o'))).toEqual(['12-SID.o', '18-sid.o']);
    },
  );

  it.skipIf(NO_SCRIPTS)('compiles State.cpp alone with its locals zeroed', { timeout: CHILD_TIMEOUT }, () => {
    const root = toolchain(LOGS_ZEROED);

    build(['--toolchain', root, '--out', folder('out')]);

    const zeroed = readFileSync(join(root, 'zeroed.log'), 'utf8')
      .trim()
      .split('\n')
      .map((file) => basename(file).replace(/^\d+-/, ''));
    expect(zeroed).toEqual(['State.o']);
  });

  it.skipIf(NO_SCRIPTS)('writes the module and a stamp of its inputs and its hash', { timeout: CHILD_TIMEOUT }, () => {
    const out = folder('out');

    const result = build(['--toolchain', toolchain(WRITES_OUTPUT), '--out', out]);

    const stamp = JSON.parse(readFileSync(join(out, 'sid.build.json'), 'utf8'));
    expect([
      result.status,
      readFileSync(join(out, 'sid.wasm'), 'utf8'),
      stamp.sha256,
      /^[0-9a-f]{64}$/.test(stamp.inputs),
      existsSync(join(out, 'sid.wasm.part')),
    ]).toEqual([0, 'fake', sha(FAKE), true, false]);
  });

  it.skipIf(NO_SCRIPTS)(
    'starts no compiler when the stamp names the inputs and the module',
    { timeout: CHILD_TIMEOUT },
    () => {
      const root = toolchain(WRITES_OUTPUT);
      const out = folder('out');
      build(['--toolchain', root, '--out', out]);
      writeFileSync(join(root, 'bin', 'clang'), FAILS);

      const result = build(['--toolchain', root, '--out', out]);

      expect([result.status, result.stdout.trim()]).toEqual([0, 'build-sid: up to date']);
    },
  );

  it.skipIf(NO_SCRIPTS)(
    'builds again when the module is not the one the stamp names',
    { timeout: CHILD_TIMEOUT },
    () => {
      const root = toolchain(WRITES_OUTPUT);
      const out = folder('out');
      build(['--toolchain', root, '--out', out]);
      writeFileSync(join(out, 'sid.wasm'), 'other');

      build(['--toolchain', root, '--out', out]);

      expect(readFileSync(join(out, 'sid.wasm'), 'utf8')).toBe('fake');
    },
  );

  it.skipIf(NO_SCRIPTS)('builds again when the stamp holds no JSON', { timeout: CHILD_TIMEOUT }, () => {
    const root = toolchain(WRITES_OUTPUT);
    const out = folder('out');
    build(['--toolchain', root, '--out', out]);
    writeFileSync(join(out, 'sid.build.json'), 'not JSON');

    const result = build(['--toolchain', root, '--out', out]);

    expect(result.stdout).toContain('build-sid: built');
  });
});
