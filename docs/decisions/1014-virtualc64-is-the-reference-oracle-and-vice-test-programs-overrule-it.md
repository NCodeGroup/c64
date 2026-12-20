# 1014. VirtualC64 is the reference oracle, and VICE's test programs overrule it

- **Status:** Accepted (amended by 1018, 1036 and 1037)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

A test program says pass or fail; it does not say which cycle went wrong. An executor on a cheaper model can fix a
chip only when it is shown the first cycle where the chip differs from a correct one, so the project needs a second
emulator that writes what it does, cycle by cycle. The candidates, read 2026-12-06:

- **VirtualC64** v6.2: a cycle-based core in C++ with a CMake build, per-cycle CPU stepping and virtual hooks for
  every bus access, a headless target, and a path that boots the Open ROMs. How to step the whole machine
  synchronously is unconfirmed ([virtualc64.md](../references/virtualc64.md), [peddle.md](../references/peddle.md)).
- **VICE** `x64sc`: the emulator the test programs are written against, with a debug cartridge at `$D7FF`, a cycle
  limit and an exit screenshot; its exact headless command line is unconfirmed ([vice.md](../references/vice.md)).
- **perfect6502:** a transistor-level 6502, exact by construction, but about a thirtieth of real speed, without the
  6510's port, and nothing beyond the CPU ([visual6502.md](../references/visual6502.md)).

## Decision

1. **The oracle is VirtualC64's core at one pinned commit,** fetched and built natively by `tools/oracle/`, with a
   small patch set and a runner of the project's own that writes a trace. Nothing of VirtualC64 is committed.
2. **Both emulators write the same trace:** one text line per cycle with the CPU's bus access and line states, the
   CPU's registers at each opcode fetch, and from E2 the VIC-II's, the CIAs' and the processor port's registers as a
   read would return them. Pixels are never traced. The format is in
   [the design](../designs/emulator-design.md), section 11.2.
3. **Both start from one start-state file:** the same model, ROMs and RAM pattern, written by each runner itself;
   cycle 0 is the first fetch from the reset vector; a program is injected into RAM at the same cycle in both.
   Snapshots are not used, since the two formats differ.
4. **`pnpm trace:compare`** runs both and prints the first cycle that differs, the columns that differ and the lines
   before it. That output is the evidence every retry and escalation carries.
5. **Scope grows with the epics:** the CPU alone over flat RAM in E1; the whole machine without pixels in E2; pixels
   by screenshot from E3.
6. **VICE's test programs overrule the oracle.** Where VirtualC64 fails one, the comparison masks that behaviour
   through an entry in `tools/oracle/skips.json` that names the test program as its evidence. An entry without
   evidence is not added.
7. **VICE `x64sc` is the second opinion** for a skipped behaviour: screenshots at fixed cycle counts, on a machine
   that has VICE and the ROM folder.
8. **A step that changes a chip's behaviour** has a Done-when command that runs the comparison on one of that chip's
   test programs as well as its unit tests.
9. **Test data is fetched by a pinned script and never committed:** Harte's set, Dormann's binary, and VICE's test
   programs with Lorenz's suite from the `libsidplayfp/VICE-testprogs` mirror, each at the commit and SHA-256 hashes in
   `test/data.lock.json`. The mirror has no licence file, Lorenz's parts are public domain by their own headers, and
   Dormann's binary is GPL-3.0 ([vice-testprogs.md](../references/vice-testprogs.md),
   [lorenz-suite.md](../references/lorenz-suite.md),
   [dormann-functional-test.md](../references/dormann-functional-test.md)): the project runs them and redistributes
   none of them.

## Options considered

- **VICE as the oracle.** Rejected: a trace needs hooks patched into it, its files' licences are open questions one
  by one, and its build is far larger than a CMake library.
- **perfect6502 as the oracle.** Rejected: the CPU only, and too slow for whole programs. It stays a source to read.
- **No oracle, test programs only.** Rejected: a failing test gives an executor nothing to act on.
- **Compare snapshots instead of traces.** Rejected: two formats, and a snapshot shows that state differs, not when
  it began to.
- **VirtualC64 with a trace runner, overruled by VICE's test programs (chosen).**

## Consequences

- The oracle is also the first port source ([ADR-1008](1008-each-chip-is-ported-from-virtualc64-first.md)), so a
  trace that matches proves a faithful port, not a correct chip; the independent suites prove that.
- Whole-machine comparisons on the Open ROMs run in CI without secrets.
- The oracle's pin moves rarely and on purpose: a later VirtualC64 may change traces, so the pin changes in a pull
  request that reruns every comparison.
- The oracle story's first step proves the build and the synchronous stepping; until then the whole-machine scope is
  a design, not a fact.

## References

- [The original brief](../designs/emulator-prompt.md), "Verifying it".
- [The design](../designs/emulator-design.md), section 11.
- [ADR-1010](1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md): The SID builds with wasi-sdk, and the
  oracle with CMake.
