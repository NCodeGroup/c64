# 1043. A snapshot keeps the SID module's saved state, not its memory

- **Status:** Accepted
- **Date:** 2026-12-16
- **Deciders:** Marcin Polewski
- **Amends:** 1007, 1010

## Context

[ADR-1010](1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md) chose wasi-sdk before a build existed. Its
decision 1 says `clang++ --target=wasm32-wasi`, "no entry point" and "The core instantiates it with an import object of
its own", and its consequences say "The module's memory never grows, which lets a snapshot copy it whole".

The build shows otherwise ([the summary](../references/resid-fp.md), measured 2026-12-16 on x86_64 Linux with wasi-sdk
35.0):

- The engine's filter tables take 22 MB, so the fixed memory is 384 pages, 25,165,824 bytes: too much to copy for each
  snapshot of a rewind ring.
- The engine saves a SID in 33,384 bytes.
- The SDK links only for `wasm32-wasip1`.
- The static constructors need `_initialize`.
- The module needs no import.

## Decision

1. **`SIDW` holds the state the wrapper saves,** 100,240 bytes, and a load recreates the SIDs and restores that state.
   The memory stays fixed and is never in a snapshot.
2. **The module is a WASI reactor for `wasm32-wasip1`:** its exports are named in the wrapper's source, the core calls
   `_initialize` once, the module has no imports, and the core instantiates it with no import object.
3. **The snapshot header's hash of the module stays the guard.** The engine's saved state is the build's.

## Options considered

- **Copy the memory whole.** Rejected: 25 MB for each snapshot.
- **Copy the memory without the tables.** Rejected: the allocator's layout is not the project's to know.
- **Give the module WASI imports.** Rejected: glue for calls that never run.
- **The saved state, and no imports (chosen).**

## Consequences

- A snapshot's `SID ` and `SIDW` blocks take 100,384 bytes.
- A snapshot is tied to one build of the module.
- A state the wrapper refuses fails the load, and the wrapper changes nothing when it refuses.
- The wrapper's state functions are built before the core's snapshot of the SID.
- ADR-1010's sentences quoted under Context give way, and so does the last sentence of decision 4 of
  [ADR-1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md). The rest of both stands.

## References

- [The SID's design](../designs/sid.md)
- [The summary of libresidfp](../references/resid-fp.md)
- [The whole design](../designs/emulator-design.md#45-chip-state-and-snapshots), section 4.5
- [ADR-1010](1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md): The SID builds with wasi-sdk, and the
  oracle with CMake.
- [ADR-1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md): Each chip keeps its state
  in one block, at offsets from one layout file.
