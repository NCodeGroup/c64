# 1010. The SID builds with wasi-sdk, and the oracle with CMake

- **Status:** Accepted (amended by 1043)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

Two parts of the project are C++: the SID module, libresidfp behind a C wrapper, which ships to browsers as
WebAssembly, and the reference oracle, VirtualC64's core with the project's trace runner, which runs natively in CI
and on a developer's machine and never ships.

For WebAssembly there are two toolchains ([resid-fp.md](../references/resid-fp.md), read 2026-12-06). Emscripten
produces a module with JavaScript glue, runs on Python, and emsdk's licence is unconfirmed. wasi-sdk is clang with a
WASI sysroot, Apache-2.0, and produces a bare `.wasm` with the exports the build names and no glue. The SID module is
pure computation behind a handful of C functions.

VirtualC64's core builds with CMake 3.20 or later and C++20, with warnings as errors on every compiler, and has a
`VC64Headless` target; whether it builds cleanly with a given compiler is unconfirmed
([virtualc64.md](../references/virtualc64.md)).

## Decision

1. **The SID module builds with wasi-sdk:** `clang++ --target=wasm32-wasi`, no entry point, explicit exports, one
   `sid.wasm` and no generated JavaScript. The core instantiates it with an import object of its own.
2. **The oracle builds natively with CMake** and the platform's C++20 compiler: GCC or Clang on CI's Linux runners,
   MSVC or Clang on Windows. The project's runner in `tools/oracle/src/` links the `VCCore` library target; the patch
   set turns off warnings-as-errors, so a compiler release cannot break the build with a fresh warning.
3. **Toolchains and sources are fetched, pinned and cached:** `tools/toolchains.lock.json` names wasi-sdk's release,
   and `tools/oracle/oracle.lock.json` VirtualC64's commit, each with its SHA-256; the fetch scripts download into
   `.cache/` and CI restores it by the lock's hash. Nothing built is committed.
4. **Node.js and pnpm** come from `.node-version` and `package.json`, as the template says; project tooling is Node
   `.mjs` ([ADR-0021](project-template/0021-tooling-is-written-in-nodejs-then-go-then-powershell.md)).
5. **What is unproven is proved first.** E4's kickoff story builds libresidfp with wasi-sdk before it designs
   anything on it: whether the sources build without exceptions and RTTI, which libraries end up in the module and
   under which licences. E1's oracle story builds `VCCore` on Linux and on Windows as its first step. A build that
   cannot be made to work stops its story, and the toolchain changes only through a record that supersedes this one.

## Options considered

- **Emscripten through emsdk.** Rejected: a Python runtime in the build, JavaScript glue the module does not need,
  and a licence the summary could not confirm. It is the fallback if wasi-sdk cannot build libresidfp.
- **Commit the built `sid.wasm`.** Rejected: a binary in the repository that a review cannot read, where a cached,
  pinned build costs CI seconds.
- **Build the oracle's `VC64Headless` as it is.** Rejected: it runs RetroShell scripts on the core's own thread, and a
  trace needs synchronous stepping and hooks.
- **Run the oracle only in CI.** Rejected: a step's Done-when command and every retry carry the oracle's first
  difference, on the machine where the step runs.
- **wasi-sdk and CMake, pinned and cached (chosen).**

## Consequences

- The SID module loads the same way in Node, in a Worker and in tests, with no generated loader.
- A developer's machine needs CMake and a C++20 compiler for the oracle; without them the oracle's comparisons are
  skipped with a message, and CI still runs them.
- The module's memory never grows, which lets a snapshot copy it whole
  ([ADR-1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md)).
- wasi-sdk's download is large; the cache makes it a one-time cost per pin.

## References

- [The original brief](../designs/emulator-prompt.md), decision 13.
- [The design](../designs/emulator-design.md), sections 6 and 11.
