# 1015. A benchmark gates the average frame time

- **Status:** Accepted (amended by 1023)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The core is plain JavaScript stepping every chip a million times a second, and it must leave three quarters of each
frame free on a phone. A frame lasts 19.95 ms on PAL and 16.72 ms on NTSC
([clocks-and-video-standards.md](../references/clocks-and-video-standards.md)). Speed is lost a little at a time: an
allocation in a hot function, a call that stops being inlined. Without a number per pull request nobody sees it
until a device stutters. CI's shared runners differ from run to run, and no phone runs in CI.

## Decision

1. **The benchmark** is a headless Node run, `pnpm bench`, that emulates 60 seconds of machine time on PAL and on
   NTSC, with the true drive attached from E6, and reports the average and the worst milliseconds per frame. Its
   workload is fixed and committed; the story that adds a chip adds that chip's load to it.
2. **The gate, in CI:** the run also times a fixed pure-JavaScript calibration loop, and compares the average frame
   time divided by the calibration time with `bench/baseline.json`, recorded on the same runner type. A regression
   above 10% fails the job. The benchmark runs three times and the median counts.
3. **The worst frame is reported, not gated:** on a shared runner it measures the runner.
4. **A story that adds a chip re-records the baseline** and says so in its pull request, with the old and the new
   figures. No other change touches the baseline.
5. **The budget, on devices:** an average under 25% of a frame's time, 4.99 ms on PAL and 4.18 ms on NTSC, on an
   iPhone 11 and a Pixel 6a, measured by hand at each epic's end on the page's `/bench` route, which runs the same
   workload in the Worker. The figures go into the epic's retrospective.
6. **A chip that misses the budget there** after its hot path follows the rules is the only case for moving it to
   WebAssembly ([ADR-1001](1001-the-core-is-typescript-and-the-sid-is-cpp-compiled-to-webassembly.md)).

## Options considered

- **Gate on absolute milliseconds.** Rejected: runner hardware varies more than 10% between runs.
- **Gate on the worst frame.** Rejected: one preempted runner fails a correct change.
- **Measure only by hand.** Rejected: a regression is found an epic late, with every change since as a suspect.
- **A device farm in CI.** Rejected: a paid service and secrets for a number taken a few times a year.
- **A normalized average in CI and devices by hand (chosen).**

## Consequences

- Every pull request that changes the core shows its cost.
- The normalization assumes the calibration loop and the core slow down together on a slower runner; when the gate
  flaps without a cause in the diff, the loop is what to revisit.
- Until E2 the benchmark runs the CPU alone, so its early figures say little about the budget.
- The benchmark is not a test: it runs in a job of its own and never in a Done-when command.

## References

- [The original brief](../designs/emulator-prompt.md), "Verifying it", "Benchmark".
- [The design](../designs/emulator-design.md), section 12.
