// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Builds the SID module, packages/sid-wasm/dist/sid.wasm: the unmodified libresidfp under packages/sid-wasm/vendor/ and
// the project's C wrapper in packages/sid-wasm/src/, compiled with the wasi-sdk that tools/toolchains.lock.json pins
// (fetched by tools/fetch-toolchains.mjs) into one WASI reactor module for wasm32-wasip1 that imports nothing and has a
// fixed memory (docs/designs/sid.md). Each source is compiled to an object in a temporary folder, which is removed
// afterwards, named by the source's place in the list of sources, so that the engine's SID.cpp and the wrapper's
// sid.cpp make two objects on a file system that ignores case, as on Windows and macOS. The objects are linked into
// <out>/sid.wasm.part, which replaces <out>/sid.wasm only once the link succeeds. <out>/sid.build.json holds the
// SHA-256 of every input, this script, the toolchain's stamp, the wrapper and the vendored engine, and of the module:
// a build whose inputs and module match it starts no compiler.
// Usage: node tools/build-sid.mjs [--toolchain <folder>] [--out <folder>] [--require-toolchain]
// --toolchain is the wasi-sdk's folder, .cache/toolchains/wasi-sdk by default; --out is dist under the package.
// Exit code: 0 when the module is built or up to date, or when the wasi-sdk is missing and --require-toolchain is not
// given, which skips the build, and the page's build, which carries the module, then fails, naming this script; 1 when
// the output folder cannot be made, the compiler cannot be started or fails; 2 on a usage error; 3 when the wasi-sdk is
// missing and --require-toolchain is given, as CI passes it.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PACKAGE = join(ROOT, 'packages', 'sid-wasm');
const ENGINE = join(PACKAGE, 'vendor', 'libresidfp', 'src');
const GENERATED = join(PACKAGE, 'vendor', 'libresidfp-generated');
const SOURCES = join(PACKAGE, 'src');

/** The engine's sources: every one but the facade residfp/residfp.cpp, the resampler's test and version.cc. */
const ENGINE_SOURCES = [
  'Dac.cpp',
  'EnvelopeGenerator.cpp',
  'ExternalFilter.cpp',
  'Filter.cpp',
  'Filter6581.cpp',
  'Filter8580.cpp',
  'FilterModelConfig.cpp',
  'FilterModelConfig6581.cpp',
  'FilterModelConfig8580.cpp',
  'Integrator6581.cpp',
  'Integrator8580.cpp',
  'OpAmp.cpp',
  'SID.cpp',
  'Spline.cpp',
  'State.cpp',
  'WaveformCalculator.cpp',
  'WaveformGenerator.cpp',
  'resample/SincResampler.cpp',
];
const WRAPPER_SOURCES = ['sid.cpp', 'stubs.cpp'];
/** The only source that throws, at an enum value out of range, which stubs.cpp turns into a trap. */
const EXCEPTIONS_SOURCE = 'SID.cpp';
// The source whose State::saveState copies a local State object whole into a save, with its padding and the fields of
// the resamplers a SID that resamples doesn't use: with its locals zeroed, a save of one state is the same bytes.
const ZEROED_LOCALS_SOURCE = 'State.cpp';
const ZEROED_LOCALS_FLAG = '-ftrivial-auto-var-init=zero';
const MEMORY_PAGES = 384;
const PAGE_BYTES = 65536;
const MEMORY_BYTES = MEMORY_PAGES * PAGE_BYTES;
const MODULE = 'sid.wasm';
const STAMP = 'sid.build.json';
const COMPILE_FLAGS = [
  '--driver-mode=g++',
  '--target=wasm32-wasip1',
  '-std=c++20',
  '-O2',
  '-fno-rtti',
  '-fvisibility=hidden',
  '-ffp-contract=off',
  '-DNDEBUG',
  `-I${join(SOURCES, 'shim')}`,
  `-I${ENGINE}`,
  `-I${GENERATED}`,
];
const LINK_FLAGS = [
  '--driver-mode=g++',
  '--target=wasm32-wasip1',
  '-O2',
  '-mexec-model=reactor',
  '-Wl,--strip-all',
  `-Wl,--initial-memory=${MEMORY_BYTES}`,
  `-Wl,--max-memory=${MEMORY_BYTES}`,
];
const EXIT_OK = 0;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
const EXIT_NO_TOOLCHAIN = 3;

function say(message) {
  console.error(`build-sid: ${message}`);
}

function fail(message) {
  say(message);
  return EXIT_USAGE;
}

function message(error) {
  return error instanceof Error ? error.message : String(error);
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Every file under the folder, as paths. */
function filesUnder(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

// The hash of every input: this script, the toolchain's stamp (none when it cannot be read) and each file of the
// wrapper and the vendored engine, by its path under the package and its bytes.
function hashInputs(toolchain) {
  const hash = createHash('sha256');
  hash.update(readFileSync(fileURLToPath(import.meta.url)));
  try {
    hash.update(readFileSync(`${toolchain}.json`));
  } catch {
    // a toolchain with no stamp: the hash holds none
  }
  const files = [...filesUnder(SOURCES), ...filesUnder(join(PACKAGE, 'vendor'))]
    .map((file) => [relative(PACKAGE, file).split(sep).join('/'), file])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [name, file] of files) {
    hash.update(`${name}\n`);
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

// Whether the output folder holds the module that the stamp names for these inputs. A file that cannot be read or
// parsed means it does not.
function upToDate(out, inputs) {
  try {
    const stamp = JSON.parse(readFileSync(join(out, STAMP), 'utf8'));
    return (
      typeof stamp === 'object' &&
      stamp !== null &&
      stamp.inputs === inputs &&
      stamp.sha256 === sha256(readFileSync(join(out, MODULE)))
    );
  } catch {
    return false;
  }
}

// Starts the compiler with the arguments. Returns { code, problem }: code is EXIT_OK when it succeeded, and problem is
// what to print for the failure, or '' when the compiler is missing, which the caller reports as it likes.
function compile(compiler, args, target) {
  const result = spawnSync(compiler, args, { stdio: 'inherit' });
  if (result.error?.code === 'ENOENT') return { missing: true, problem: '' };
  if (result.error) return { missing: false, problem: `cannot start ${compiler}: ${message(result.error)}` };
  if (result.status !== 0) return { missing: false, problem: `clang failed on ${target}` };
  return { missing: false, problem: '' };
}

function main(args) {
  let toolchain = join(ROOT, '.cache', 'toolchains', 'wasi-sdk');
  let out = join(PACKAGE, 'dist');
  let requireToolchain = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--toolchain') {
      const value = args[++i];
      if (value === undefined) return fail('--toolchain needs a folder');
      toolchain = resolve(process.cwd(), value);
    } else if (arg === '--out') {
      const value = args[++i];
      if (value === undefined) return fail('--out needs a folder');
      out = resolve(process.cwd(), value);
    } else if (arg === '--require-toolchain') {
      requireToolchain = true;
    } else {
      return fail(`unknown option ${arg}`);
    }
  }

  const compiler = join(toolchain, 'bin', process.platform === 'win32' ? 'clang.exe' : 'clang');
  const part = join(out, `${MODULE}.part`);
  let objects;
  try {
    const inputs = hashInputs(toolchain);
    mkdirSync(out, { recursive: true });
    if (upToDate(out, inputs)) {
      console.log('build-sid: up to date');
      return EXIT_OK;
    }

    objects = mkdtempSync(join(tmpdir(), 'c64-sid-'));
    const built = [];
    const sources = [
      ...ENGINE_SOURCES.map((name) => join(ENGINE, name)),
      ...WRAPPER_SOURCES.map((name) => join(SOURCES, name)),
    ];
    // The place in the list keeps the objects of SID.cpp and sid.cpp apart where the file system ignores case.
    const steps = sources.map((source, index) => {
      const object = join(objects, `${index}-${basename(source, '.cpp')}.o`);
      built.push(object);
      const exceptions = basename(source) === EXCEPTIONS_SOURCE ? '-fexceptions' : '-fno-exceptions';
      const zeroed = basename(source) === ZEROED_LOCALS_SOURCE ? [ZEROED_LOCALS_FLAG] : [];
      return { args: [...COMPILE_FLAGS, exceptions, ...zeroed, '-c', source, '-o', object], target: source };
    });
    steps.push({ args: [...LINK_FLAGS, ...built, '-o', part], target: part });
    for (const step of steps) {
      const { missing, problem } = compile(compiler, step.args, step.target);
      if (missing) {
        if (requireToolchain) {
          say(`the wasi-sdk is missing: ${compiler} cannot be started; run node tools/fetch-toolchains.mjs`);
          return EXIT_NO_TOOLCHAIN;
        }
        console.log(`build-sid: skipped: the wasi-sdk is missing at ${toolchain}; run node tools/fetch-toolchains.mjs`);
        return EXIT_OK;
      }
      if (problem !== '') {
        say(problem);
        return EXIT_FAILED;
      }
    }

    const bytes = readFileSync(part);
    renameSync(part, join(out, MODULE));
    writeFileSync(join(out, STAMP), `${JSON.stringify({ inputs, sha256: sha256(bytes) }, null, 2)}\n`);
    console.log(`build-sid: built ${join(out, MODULE)}, ${bytes.length} bytes`);
    return EXIT_OK;
  } catch (error) {
    say(`cannot build into ${out}: ${message(error)}`);
    return EXIT_FAILED;
  } finally {
    if (objects !== undefined) {
      rmSync(objects, { recursive: true, force: true });
      rmSync(part, { force: true });
    }
  }
}

process.exitCode = main(process.argv.slice(2));
