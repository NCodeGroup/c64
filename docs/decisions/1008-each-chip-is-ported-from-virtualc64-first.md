# 1008. Each chip is ported from VirtualC64 first

- **Status:** Accepted (amended by 1017)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

Two open emulators already reproduce the C64 to the cycle: VirtualC64 and VICE. Deriving a chip's behaviour again from
datasheets and articles repeats years of their authors' measurements, and the summaries show how many details the
documents leave open or contradict each other on ([cia-6526.md](../references/cia-6526.md),
[6510-interrupt-timing.md](../references/6510-interrupt-timing.md)). Their licences differ in what a port needs:
VirtualC64's core files offer GPL-3.0-or-later, the project's own licence, and Peddle is MIT
([virtualc64.md](../references/virtualc64.md), [peddle.md](../references/peddle.md)); VICE's `COPYING` is GPL-2.0 and
"or any later version" is confirmed only file by file ([vice.md](../references/vice.md)).

## Decision

1. **A chip is ported, file by file, from VirtualC64's core** at the commit the oracle pins, into the hot-path style
   of [ADR-1001](1001-the-core-is-typescript-and-the-sid-is-cpp-compiled-to-webassembly.md) and the state layout of
   [ADR-1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md).
2. **VICE is the second source,** for a behaviour where VirtualC64 fails a VICE test program, and only from a file
   that passes the licence gate of [ADR-1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md). A VICE
   file that does not pass is read to understand a behaviour and never ported; the behaviour is then written from the
   documents and proved by the test program.
3. **A chip is written from the sources instead** when its design document says why. The CPU's design document
   decides this for the 6510, since Peddle dispatches through a table of functions
   ([peddle.md](../references/peddle.md)) and the hot-path rules ask for a `switch`.
4. **The SID is not ported:** libresidfp is compiled as it is.
5. **A port is proved by suites that do not come from its source:** Harte's and Dormann's tests, Lorenz's suite and
   VICE's test programs are the acceptance. The oracle's trace finds the first wrong cycle; it cannot show that a
   behaviour copied from the oracle is right.
6. **Each step that ports a file** names the upstream file and commit and quotes the header its licence rests on.
7. **A port's design is mostly settled** by its source and the oracle, so its story is `plan:opus`
   ([ADR-1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md)).

## Options considered

- **Write every chip from the documents.** Rejected: slower, and the documents are incomplete where it matters most.
- **Port from VICE first.** Rejected: its test programs are the project's acceptance suite, but each of its files
  needs its licence checked before use ([vice.md](../references/vice.md)), and a port from VICE could not be compared
  function by function with the oracle when a trace differs.
- **Compile VirtualC64's core to WebAssembly and wrap it,** as C64 Tank Wars' page does with vc64web
  ([c64-tank-wars.md](../references/c64-tank-wars.md)). Rejected: the project's goal is a TypeScript core of its own;
  [ADR-1001](1001-the-core-is-typescript-and-the-sid-is-cpp-compiled-to-webassembly.md).
- **Port from VirtualC64 first, VICE second (chosen).**

## Consequences

- The port source and the oracle are the same program, so a trace difference usually points at a porting mistake, and
  a shared mistake needs an independent suite to surface.
- Where VirtualC64 is wrong, the comparison skips the behaviour with a note naming the VICE test program
  ([ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)).
- `NOTICE.md` grows with every ported file's source.

## References

- [The original brief](../designs/emulator-prompt.md), decision 11.
