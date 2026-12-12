# 1033. A story that adds a chip's output may land above the benchmark gate

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1023

## Context

[ADR-1023](1023-the-benchmark-gate-compares-a-commit-with-its-base-on-one-machine.md) fails the Benchmark job when the
median ratio of a commit's average frame time to its base's is above 1.10. `Benchmark` is a required status check of
the default branch, so a pull request that fails it cannot merge.

A story that adds a chip's output adds work the base does not do. The VIC-II's pixels are the first case: drawing eight
pixels in every cycle, in `Vic.draw` of `packages/core/src/vic/vic.ts`, is expected to cost more than 10% of a base
that draws none. The expectation comes from the issue that raised it; no figure measures it yet. The ratio is the right
test for a change that should leave the cost alone, and the wrong one for a change whose purpose is to add cost.

The limit that matters is the budget of [ADR-1015](1015-a-benchmark-gates-the-average-frame-time.md) item 5: an
average under 25% of a frame's time, measured on devices at each epic's end.

## Decision

A pull request that adds a chip's output, such as the VIC-II's pixels or the SID's samples, may land above the 10% gate.
The gate stays on for every other pull request.

1. **The exemption** is the label `benchmark-exempt` on the pull request, which only someone with write access sets.
   With it, the Benchmark job measures as before, prints the ratio, and passes with a warning that says the pull
   request is exempt. Without it, the job fails above 1.10 as ADR-1023 says.
2. **The pull request's description** gives the head's average frame time on PAL and on NTSC and the ratio to the base,
   from the job's log, each with its date and a link to the run, as ADR-1023 item 5 asks, and says which output the
   story adds.
3. **The budget still binds:** an exemption lifts the ratio, never the 25% limit of ADR-1015 item 5. A story that
   leaves a standard's average above that budget on the hand measurement at its epic's end is fixed in that epic.
4. **Only the story that adds the output** is exempt. A later story that changes its cost, an optimization or a
   regression alike, is gated against its base.
5. **A faster drawing path** is its own story, filed when the figures in item 2 approach the budget, and it is gated
   like any other change.

## Options considered

- **A faster drawing path in the story itself,** such as drawing a whole line at its end when no register was written
  during it. Rejected for now: it means a second drawing path that must give the same pixels as the per-cycle one and
  falls back to it on a mid-line register write, sprite or border effect, and the design that fixes the per-cycle
  pipeline is the same story's work. Optimizing a shape that is not yet settled is premature; item 5 keeps it.
- **A wider threshold.** Rejected for the reason ADR-1023 gives: a gate wide enough for an added chip passes the
  regressions it exists to catch.
- **A decision record alone, with no mechanism.** Rejected: a required check that fails blocks the merge whatever a
  record says.
- **An exemption label with the figures in the description (chosen).**

## Consequences

- A story that adds a chip's output merges with a red-then-warned job and its cost on record.
- The label is a judgment of a person with write access; a pull request that is not such a story and carries it passes
  an unchecked regression. The reviewer checks item 2's statement.
- `.github/workflows/ci.yml` and `tools/bench-compare.mjs` need the label's check, a story of its own that lands before
  the first pull request that needs it.

## References

- [ADR-1015](1015-a-benchmark-gates-the-average-frame-time.md) and
  [ADR-1023](1023-the-benchmark-gate-compares-a-commit-with-its-base-on-one-machine.md).
- [#157](https://github.com/NCodeGroup/c64/issues/157), the question; [#6](https://github.com/NCodeGroup/c64/issues/6),
  the epic whose first pixels raise it.
