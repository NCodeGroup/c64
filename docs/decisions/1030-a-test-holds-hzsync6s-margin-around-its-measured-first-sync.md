# 1030. A test holds hzsync6's margin around its measured first sync

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1029

## Context

[ADR-1029](1029-the-time-of-day-counts-the-mains-pulses-through-vices-divider.md) decision 2 fixes the phase of
the mains' pulses, and its consequence on hzsync6 gives the program's margin as figures: a first `sync` 125 cycles
earlier to 165 later, 4 frames fewer to 3 more. Those figures come from the plan of
[#92](https://github.com/NCodeGroup/c64/issues/92), which works them out ahead of the code, from a first `sync`
that is itself worked out, machine cycle 2,256,922. No test asserts them, so nothing fails where they are wrong.

They are wrong. A trace of the machine on Commodore's ROMs, taken on 2026-12-12 at commit `871b2ce`, has the
first `sync` of hzsync6 return in cycle 2,256,923
([the measurement](https://github.com/NCodeGroup/c64/issues/131#issuecomment-7646904061)). The replay in
`test/cia/cia-tod-hzsync.test.ts`, run on the same day with only that cycle moved, counts no more than the five
results outside 6 and 7 that the program lets pass for a first `sync` 143 cycles earlier to 153 later, and for
one 7 frames earlier to 3 later. It counts seven at 144 cycles earlier, and six at 154 cycles later, at 8 frames
earlier and at 4 frames later ([VICE's summary](../references/vice-cia-tod.md), "The hzsync programs").

The margin moves with every change to the cycles the machine takes to reach the program, and
[this folder's rules](README.md) keep an accepted record's text as it is, so a figure in a record goes stale and
stays.

## Decision

1. The margin of hzsync6 is what `test/cia/cia-tod-hzsync.test.ts` asserts: the measured cycle of the program's
   first `sync`, the unbroken run of cycles and the run of whole frames around it in which the replay counts no
   more than five results outside 6 and 7, and a count above five in the cycle and the frame next to each end of
   those runs. A change that moves the margin fails that test and changes its constants in the same change.
2. [VICE's summary](../references/vice-cia-tod.md), "The hzsync programs", states the measured first `sync` of
   each hzsync program and the margin, each with its date and its source, and changes with the test.
3. No decision record is the source of the margin's figures. The ones in ADR-1029's consequence on hzsync6 give
   way to the test's, and the ones in this record's context are the evidence of its date.
4. The rest of ADR-1029 holds, the wrong smells of that consequence among them.

## Options considered

- **Correct the sentence in ADR-1029.** Rejected: an accepted record's text is not edited beyond its status line,
  and a corrected figure goes stale the same way.
- **Leave the record and write the measured margin only into the summary.** Rejected: plans read both as fact,
  and the two would differ with nothing to say which one holds.
- **A record that only restates the figures.** Rejected: nothing fails when the next change to the boot moves
  them.
- **A test as the source, the summary as its text, and this record to say so (chosen).**

## Consequences

- The replay starts hzsync0, hzsync1 and hzsync6 in their measured cycles, and the test fails on a change to the
  CIA's time of day that moves hzsync6's margin by one cycle or one frame.
- The measured cycles are an input the test cannot check: only a run on Commodore's ROMs gives them. A change to
  the boot's length leaves the test green and its constants stale until the first `sync` is measured again. A
  wrong smell: hzsync6 fails in the ROM tests while this test passes.
- The margin's ends differ from the ones in ADR-1029's consequence: 143 cycles earlier and 153 later where it has
  125 and 165, and 7 frames earlier where it has 4.
- hzsync2 to hzsync5 wait for the first tenth before their first pass, and the cycle in which each starts the
  clock is not measured; the replay models their wait, as the summary says.

## References

- [ADR-1029](1029-the-time-of-day-counts-the-mains-pulses-through-vices-divider.md)
- [VICE's summary](../references/vice-cia-tod.md), "The hzsync programs"
- [The measurement](https://github.com/NCodeGroup/c64/issues/131#issuecomment-7646904061)
- [#131](https://github.com/NCodeGroup/c64/issues/131)
