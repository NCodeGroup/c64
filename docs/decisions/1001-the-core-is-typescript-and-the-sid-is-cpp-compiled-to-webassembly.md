# 1001. The core is TypeScript, and the SID is C++ compiled to WebAssembly

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The core steps every chip about a million times a second
([clocks-and-video-standards.md](../references/clocks-and-video-standards.md)) and must stay under a quarter of a
frame's time on an iPhone 11 and a Pixel 6a. Most chips are integer state machines. The SID is not: its filter is an
analog model in floating point, its combined waveforms come from sampled tables, and a proven engine for it exists,
libresidfp, in C++ ([sid-6581-8580.md](../references/sid-6581-8580.md), [resid-fp.md](../references/resid-fp.md)).
A call between JavaScript and WebAssembly costs far more than a typed-array access, and the maths functions of
JavaScript engines may round differently from one engine to the next.

## Decision

1. **TypeScript, run as plain JavaScript:** the clock and scheduler, the CPU, the PLA and memory, the VIC-II, both
   CIAs, the keyboard, the 1541 with its CPU and VIAs, the Datasette, the cartridges and the REU.
2. **C++ compiled to WebAssembly:** the SID, built from libresidfp behind a flat C wrapper in `packages/sid-wasm`.
3. **The boundary is never crossed per cycle.** The core logs SID writes and calls the module once per audio block,
   before a read of a SID register, or when the log is full
   ([the design](../designs/emulator-design.md), section 6).
4. **A TypeScript chip moves to WebAssembly only on measurement:** when the benchmark of
   [ADR-1015](1015-a-benchmark-gates-the-average-frame-time.md) shows that the chip makes the machine miss its budget
   on a weakest target device after its hot path follows the rules below, and a decision record says so.
5. **Hot-path rules** bind every function that runs once per cycle: no allocation; one type per function; integer
   maths with `| 0`, `>>> 0` and masks; a `switch` for the CPU's dispatch; delays as shifted bitmasks; no
   transcendental `Math` function in an emulated path; no `try`, `arguments` or `delete`. The brief's "Performance
   rules for the core's hot path" is their full text.

## Options considered

- **Everything in WebAssembly, from C++ or Rust.** Rejected: the core would be a second code base the page cannot
  debug or type-check with the rest, every port would be a transliteration within one language family instead of a
  design in the project's own, and nothing measured says JavaScript is too slow for integer chips.
- **Everything in TypeScript, the SID included.** Rejected: a faithful SID in TypeScript is a rewrite of libresidfp,
  its filter would run on each engine's own floating-point library calls, and its tables and model would have to be
  re-verified.
- **The split above (chosen).**

## Consequences

- The core runs in Node without a WebAssembly toolchain for every test that makes no sound; the SID module is built
  once and loaded by the core's host.
- Without WebAssembly, as under Lockdown Mode, the machine has no SID: the page says so and does not start.
- Timing-critical code is readable in one language, and the oracle, not the language, proves it.
- A wrong smell: a helper that allocates, or a call into the SID module, inside a per-cycle function.

## References

- [The original brief](../designs/emulator-prompt.md), decision 2 and "Performance rules for the core's hot path".
- [ADR-1010](1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md): The SID builds with wasi-sdk, and the
  oracle with CMake.
