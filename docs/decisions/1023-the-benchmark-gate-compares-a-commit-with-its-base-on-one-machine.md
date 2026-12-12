# 1023. The benchmark gate compares a commit with its base on one machine

- **Status:** Accepted (amended by 1033)
- **Date:** 2026-12-08
- **Deciders:** Marcin Polewski
- **Amends:** 1015

## Context

[ADR-1015](1015-a-benchmark-gates-the-average-frame-time.md) gates the average frame time in CI. Its item 2 compares
a run, divided by the time of a calibration loop, with figures recorded on the same runner type, and its item 4 has a
story that adds a chip record them again.

A runner label is not one machine. As of December 2026, `ubuntu-latest` assigns an Intel Xeon 6975P-C, an AMD EPYC
9V74 and an AMD EPYC 7763, and `ubuntu-26.04-arm` assigns Arm parts `0xd49` and `0xd84`
([#37](https://github.com/NCodeGroup/c64/issues/37), [#40](https://github.com/NCodeGroup/c64/issues/40)). The
calibration loop cancels a machine's speed on one CPU model: two EPYC 9V74 runs whose raw speeds differ by a third
agree within 2% once divided by it. It doesn't cancel the difference between models: unchanged code reads 11% and 13%
above an Intel Xeon 6975P-C's figures on an AMD EPYC 9V74
([run](https://github.com/NCodeGroup/c64/actions/runs/47964435781/job/147134691039),
[run](https://github.com/NCodeGroup/c64/actions/runs/47964435781/job/147137819484)), 23% above them on an AMD EPYC
7763 ([run](https://github.com/NCodeGroup/c64/actions/runs/47965453656)), and 10.4% apart on PAL between the two Arm
parts. A 10% gate against recorded figures therefore fails correct changes, or compares nothing, whenever the label
hands out another model. That a label assigns one model is a fact about CI runs on a given day, never one a runner's
documentation gives.

## Decision

This record's decision stands in place of items 2 and 4 of ADR-1015. Its items 1, 3, 5 and 6 hold.

1. **The gate, in CI:** the Benchmark job measures the commit under test, the head, and its base on the same machine
   in the same job, and gates the ratio of their average frame times. No figure is recorded in the repository, and
   the runner's label and CPU model don't matter.
2. **The base** is the head's first parent: for a pull request, whose checkout is GitHub's merge commit, the target
   branch's tip; for a push to the default branch, the commit before. A pull request whose checkout is not a merge
   commit, and a shallow clone that holds no parent, fail the job.
3. **Both sides run the head's harness and workload:** `tools/bench.mjs` of the head loads the base's core from a
   tree of the base's files. When the base can't run them, as when a story changes the workload or the interface
   the harness drives, the two are not comparable: the job measures the head alone, says so in a warning, and
   passes. So does the repository's first commit, which has no base.
4. **Pairs:** the job runs five pairs, each one run of the base and one of the head, 60 seconds of machine time per
   standard, and alternates which side runs first. For each standard the gated figure is the median over the pairs
   of the head's average frame time divided by the base's. Above 1.10 the job fails.
5. **No file is re-recorded** when a chip is added: the story's pull request is measured against its base like any
   other, and its description gives the head's figures from the job's log.

## Options considered

- **Figures recorded on one runner label, compared on one CPU model.** Rejected: a label assigns several models, so
  the gate compares nothing on most runs, and every re-recording waits for a run on the recorded model.
- **A wider threshold that covers the gap between models.** Rejected: the gap reaches 23%, and a gate that wide
  passes the regressions it exists to catch.
- **A self-hosted runner.** Rejected: a machine to keep and to secure for one job.
- **The base and the head in one job (chosen).** The hardware is the same on both sides whatever the label assigns.

## Consequences

- The gate holds on any runner, and `node tools/bench-compare.mjs` gives the same verdict on a developer's machine.
- The job measures each side as often as it runs pairs, twice the time of measuring the head alone that often. The
  CPU alone takes about 2.4 seconds per run, an estimate from one run in December 2026; the time grows with every
  chip.
- A slow creep, many commits each under 10%, passes a gate that sees one commit at a time. The device budget of
  ADR-1015's item 5, measured at each epic's end, is what catches it.
- The pair count is a guess until CI runs show the spread of the ratio on unchanged code: when the gate flaps
  without a cause in the diff, or the job grows long, the count is what to revisit.
- A change to the harness's interface or to the workload is not gated in its own pull request; the warning in the
  job says so, and the commit after it is gated again.

## References

- [ADR-1015](1015-a-benchmark-gates-the-average-frame-time.md), which this record amends.
- [The design](../designs/emulator-design.md), section 12.
- [#37](https://github.com/NCodeGroup/c64/issues/37), the figures per CPU model.
