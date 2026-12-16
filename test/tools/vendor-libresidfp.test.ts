// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/vendor-libresidfp.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/vendor-libresidfp.mjs and the git it starts against a local
 * repository, and for the setup's git, while a full run loads the machine. A conservative bound, not a measurement:
 * see the test-timeout convention in AGENTS.md.
 */
const GIT_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-libresidfp-'));
const upstream = join(dir, 'upstream');

/** The fixture's files at its commit; docs/ is outside the lock's paths. */
const UPSTREAM_FILES: Record<string, string> = {
  AUTHORS: 'Authors.\n',
  COPYING: 'The licence.\n',
  'README.md': '# The engine\n',
  'src/a.cpp': 'int a;\n',
  'src/sub/b.h': 'int b;\n',
  'src/x.h.in': '#define V @PACKAGE_VERSION@\n// mail a@b.c and d@e.f\n',
  'docs/skip.txt': 'not vendored\n',
};

/** The files --update writes from the fixture, beside the lock. */
const VENDORED_FILES = [
  'libresidfp-generated/x.h',
  'libresidfp/AUTHORS',
  'libresidfp/COPYING',
  'libresidfp/README.md',
  'libresidfp/src/a.cpp',
  'libresidfp/src/sub/b.h',
  'libresidfp/src/x.h.in',
];

let commit = '';

function sha256(bytes: Buffer | string) {
  return createHash('sha256').update(bytes).digest('hex');
}

function git(cwd: string, ...args: string[]) {
  const result = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], {
    cwd,
    encoding: 'utf8',
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}

/** The lock of the fixture, with the fields given in place of its own. */
function fixtureLock(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    repository: 'test/fixture',
    tag: 'v1.0.0',
    commit,
    paths: ['AUTHORS', 'COPYING', 'README.md', 'src'],
    substitutions: { PACKAGE_VERSION: '1.0.0' },
    generated: { 'x.h': 'src/x.h.in' },
    files: {},
    ...fields,
  };
}

let folderCount = 0;
/** A new folder holding the lock; returns the lock's path. */
function writeLock(lock: unknown): string {
  const folder = join(dir, `vendor-${++folderCount}`);
  mkdirSync(folder, { recursive: true });
  const lockPath = join(folder, 'libresidfp.lock.json');
  writeFileSync(lockPath, typeof lock === 'string' ? lock : JSON.stringify(lock));
  return lockPath;
}

function run(args: string[], env: NodeJS.ProcessEnv = process.env) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env });
}

function update(lockPath: string, env?: NodeJS.ProcessEnv) {
  return run(['--update', '--lock', lockPath, '--remote', upstream], env);
}

/** The files under a folder, relative to it and written with /, sorted. */
function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(folder.length + 1)
        .replaceAll('\\', '/'),
    )
    .sort();
}

beforeAll(() => {
  mkdirSync(upstream, { recursive: true });
  git(upstream, 'init', '--quiet');
  git(upstream, 'config', 'core.autocrlf', 'false');
  for (const [path, text] of Object.entries(UPSTREAM_FILES)) {
    mkdirSync(join(upstream, path, '..'), { recursive: true });
    writeFileSync(join(upstream, path), text);
  }
  git(upstream, 'add', '.');
  git(upstream, 'commit', '--quiet', '-m', 'fixture');
  commit = git(upstream, 'rev-parse', 'HEAD');
}, GIT_TIMEOUT);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('tools/vendor-libresidfp.mjs refuses a malformed lock or command line', { timeout: GIT_TIMEOUT }, () => {
  it.each([
    ['lock that is not JSON', 'not json', 'cannot read the lock'],
    ['lock that is a list', [], 'lock: the lock is not an object'],
    ['repository without an owner', { repository: 'fixture' }, 'lock: repository is not'],
    ['tag without a v', { tag: '1.0.0' }, 'lock: tag is not'],
    ['short commit', { commit: '5393471' }, 'lock: commit is not'],
    ['path that climbs', { paths: ['../src'] }, 'lock: paths is not'],
    ['list of no paths', { paths: [] }, 'lock: paths is not'],
    ['substitution in lower case', { substitutions: { version: '1' } }, 'lock: substitutions: version is not'],
    ['substitution value with a space', { substitutions: { V: 'a b' } }, 'lock: substitutions: V is not'],
    ['generated header with an absolute path', { generated: { '/x.h': 'src/x.h.in' } }, 'lock: generated: /x.h'],
    ['file outside the two folders', { files: { 'x.h': '0'.repeat(64) } }, 'lock: files: x.h is not a path in'],
    ['file whose SHA-256 is short', { files: { 'libresidfp/AUTHORS': '00' } }, 'lock: files: the SHA-256 of'],
  ] as [string, unknown, string][])('exits 2 for a %s', (_label, fields, text) => {
    const lock =
      typeof fields === 'string' || Array.isArray(fields) ? fields : fixtureLock(fields as Record<string, unknown>);
    const result = run(['--check', '--lock', writeLock(lock)]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });

  it.each([
    [[], 'Usage: node tools/vendor-libresidfp.mjs --check | --update'],
    [['--check', '--update'], '--update and --check cannot be given together'],
    [['--check', '--bogus'], 'unknown option --bogus'],
    [['--check', '--lock'], '--lock needs a file'],
    [['--update', '--remote'], '--remote needs a folder'],
    [['--update', '--remote', 'relative'], '--remote must be an existing absolute local folder'],
    [['--update', '--remote', join(tmpdir(), 'c64-libresidfp-missing')], 'cannot open --remote'],
    [['--check', '--remote', tmpdir()], '--remote goes only with --update'],
  ])('exits 2 for the arguments %j', (args, text) => {
    const result = run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });
});

describe('tools/vendor-libresidfp.mjs --update', { timeout: GIT_TIMEOUT }, () => {
  it("copies the files git tracks under the lock's paths, and the generated header", () => {
    const lockPath = writeLock(fixtureLock());

    const result = update(lockPath);

    expect([result.status, result.stdout.trim()]).toEqual([0, 'libresidfp v1.0.0: 7 files vendored.']);
    expect(filesIn(join(lockPath, '..')).filter((path) => path !== 'libresidfp.lock.json')).toEqual(VENDORED_FILES);
  });

  it('copies each file byte for byte', () => {
    const lockPath = writeLock(fixtureLock());

    update(lockPath);

    expect(readFileSync(join(lockPath, '..', 'libresidfp', 'src', 'x.h.in'), 'utf8')).toBe(
      UPSTREAM_FILES['src/x.h.in'],
    );
  });

  it("replaces each @NAME@ of a template with the lock's substitution, and nothing else", () => {
    const lockPath = writeLock(fixtureLock());

    update(lockPath);

    expect(readFileSync(join(lockPath, '..', 'libresidfp-generated', 'x.h'), 'utf8')).toBe(
      '#define V 1.0.0\n// mail a@b.c and d@e.f\n',
    );
  });

  it("pins each file's SHA-256 in the lock", () => {
    const lockPath = writeLock(fixtureLock());

    update(lockPath);

    const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as { files: Record<string, string> };
    const folder = join(lockPath, '..');
    expect(lock.files).toEqual(
      Object.fromEntries(VENDORED_FILES.map((path) => [path, sha256(readFileSync(join(folder, path)))])),
    );
  });

  it('leaves files that --check passes', () => {
    const lockPath = writeLock(fixtureLock());
    update(lockPath);

    const result = run(['--check', '--lock', lockPath]);

    expect([result.status, result.stdout.trim()]).toEqual([0, 'libresidfp v1.0.0: 7 vendored files match the lock.']);
  });

  it("removes a vendored file the lock's commit does not have", () => {
    const lockPath = writeLock(fixtureLock());
    mkdirSync(join(lockPath, '..', 'libresidfp'), { recursive: true });
    writeFileSync(join(lockPath, '..', 'libresidfp', 'old.txt'), 'old\n');

    update(lockPath);

    expect(existsSync(join(lockPath, '..', 'libresidfp', 'old.txt'))).toBe(false);
  });

  it("refuses a template that holds a name the lock's substitutions lack, and writes nothing", () => {
    const lockPath = writeLock(fixtureLock({ substitutions: {} }));

    const result = update(lockPath);

    expect([result.status, result.stderr.trim().split('\n').at(-1)]).toEqual([
      1,
      "vendor-libresidfp: the template src/x.h.in holds @PACKAGE_VERSION@, which the lock's substitutions lack",
    ]);
    expect(filesIn(join(lockPath, '..'))).toEqual(['libresidfp.lock.json']);
  });

  it("refuses a generated header whose template is not among the files the lock's paths take", () => {
    const lockPath = writeLock(fixtureLock({ generated: { 'y.h': 'docs/skip.txt' } }));

    const result = update(lockPath);

    expect([result.status, result.stderr.trim().split('\n').at(-1)]).toEqual([
      1,
      "vendor-libresidfp: the template docs/skip.txt of y.h is not among the files the lock's paths take",
    ]);
  });

  it('fails when git cannot fetch the commit', () => {
    const lockPath = writeLock(fixtureLock({ commit: '1'.repeat(40) }));

    const result = update(lockPath);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('vendor-libresidfp: git fetch failed: ');
  });

  it('exits 3 when git cannot be started', () => {
    const env: NodeJS.ProcessEnv = {};
    for (const [name, value] of Object.entries(process.env)) {
      if (name.toUpperCase() !== 'PATH') env[name] = value;
    }

    const result = update(writeLock(fixtureLock()), { ...env, PATH: '' });

    expect([result.status, result.stderr.trim()]).toEqual([
      3,
      'vendor-libresidfp: git is missing: it cannot be started',
    ]);
  });
});

describe('tools/vendor-libresidfp.mjs --check', { timeout: GIT_TIMEOUT }, () => {
  /** A folder that --update vendored the fixture into; returns its lock's path. */
  function vendored(): string {
    const lockPath = writeLock(fixtureLock());
    expect(update(lockPath).status).toBe(0);
    return lockPath;
  }

  function check(lockPath: string) {
    return run(['--check', '--lock', lockPath]);
  }

  it('names a file that differs from the lock', () => {
    const lockPath = vendored();
    writeFileSync(join(lockPath, '..', 'libresidfp', 'src', 'a.cpp'), 'int changed;\n');

    const result = check(lockPath);

    expect([result.status, result.stderr.split('\n')[0]]).toEqual([1, 'libresidfp/src/a.cpp: differs from the lock']);
  });

  it('names a file that is missing', () => {
    const lockPath = vendored();
    rmSync(join(lockPath, '..', 'libresidfp-generated', 'x.h'));

    const result = check(lockPath);

    expect([result.status, result.stderr.split('\n')[0]]).toEqual([1, 'libresidfp-generated/x.h: missing']);
  });

  it('names a file that the lock does not list', () => {
    const lockPath = vendored();
    writeFileSync(join(lockPath, '..', 'libresidfp', 'src', 'extra.cpp'), 'int extra;\n');

    const result = check(lockPath);

    expect([result.status, result.stderr.split('\n')[0]]).toEqual([1, 'libresidfp/src/extra.cpp: not in the lock']);
  });

  it('names a file that cannot be read', () => {
    const lockPath = vendored();
    rmSync(join(lockPath, '..', 'libresidfp', 'src', 'a.cpp'));
    mkdirSync(join(lockPath, '..', 'libresidfp', 'src', 'a.cpp'));

    const result = check(lockPath);

    expect([result.status, result.stderr.split('\n')[0]]).toEqual([
      1,
      'libresidfp/src/a.cpp: EISDIR: illegal operation on a directory, read',
    ]);
  });

  it('exits 1 naming the path of a vendored folder that cannot be listed', () => {
    const lockPath = vendored();
    rmSync(join(lockPath, '..', 'libresidfp-generated'), { recursive: true });
    writeFileSync(join(lockPath, '..', 'libresidfp-generated'), 'not a folder\n');

    const result = check(lockPath);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`ENOTDIR`);
    expect(result.stderr).toContain(join(lockPath, '..', 'libresidfp-generated'));
  });

  it('fails a lock that pins no file', () => {
    const result = check(writeLock(fixtureLock()));

    expect([result.status, result.stderr.split('\n')[0]]).toEqual([1, 'the lock pins no file; run --update']);
  });
});

describe('packages/sid-wasm/vendor/libresidfp.lock.json', { timeout: GIT_TIMEOUT }, () => {
  const ROOT = fileURLToPath(new URL('../../', import.meta.url));
  const VENDOR = join(ROOT, 'packages', 'sid-wasm', 'vendor');
  const lock = JSON.parse(readFileSync(join(VENDOR, 'libresidfp.lock.json'), 'utf8')) as Record<string, unknown>;

  it('pins libresidfp v1.3.0 by its tag and commit', () => {
    expect([lock.repository, lock.tag, lock.commit, lock.license]).toEqual([
      'libsidplayfp/libresidfp',
      'v1.3.0',
      '5393471a02a505ff43aa710148b2d35289b72c31',
      'GPL-2.0-or-later',
    ]);
  });

  it('takes the src/ tree with COPYING, README.md and AUTHORS', () => {
    expect(lock.paths).toEqual(['AUTHORS', 'COPYING', 'README.md', 'src']);
  });

  it('generates the two headers autotools makes from their templates', () => {
    expect(lock.generated).toEqual({
      'siddefs-fp.h': 'src/siddefs-fp.h.in',
      'residfp/sidversion.h': 'src/residfp/sidversion.h.in',
    });
  });

  it('fills the templates with the values configure gives a release build of v1.3.0', () => {
    expect(lock.substitutions).toEqual({
      HAVE_BUILTIN_EXPECT: '1',
      LIB_LEVEL: '0',
      LIB_MAJOR: '1',
      LIB_MINOR: '3',
      PACKAGE_VERSION: '1.3.0',
      RESIDFP_BRANCH_HINTS: '1',
      RESIDFP_INLINE: 'inline',
      RESIDFP_INLINING: '1',
    });
  });

  it('matches the committed files', () => {
    const result = run(['--check']);

    expect([result.status, result.stdout.trim()]).toEqual([0, 'libresidfp v1.3.0: 57 vendored files match the lock.']);
  });

  it('names a committed file that is changed', () => {
    const copy = join(dir, 'committed');
    cpSync(VENDOR, copy, { recursive: true });
    writeFileSync(join(copy, 'libresidfp', 'src', 'SID.h'), '// changed\n');

    const result = run(['--check', '--lock', join(copy, 'libresidfp.lock.json')]);

    expect([result.status, result.stderr.split('\n')[0]]).toEqual([1, 'libresidfp/src/SID.h: differs from the lock']);
  });
});

describe('the root scripts', () => {
  const ROOT = fileURLToPath(new URL('../../', import.meta.url));
  const scripts = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> })
    .scripts;

  it('check the vendored libresidfp against its lock', () => {
    expect(scripts['libresidfp:check']).toBe('node tools/vendor-libresidfp.mjs --check');
  });

  it('run the libresidfp check in the lint script', () => {
    expect(scripts.lint?.split(' && ')).toContain('pnpm run libresidfp:check');
  });
});
