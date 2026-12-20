# 1029. The time of day counts the mains' pulses through VICE's divider

- **Status:** Accepted (amended by 1030)
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1025

## Context

[ADR-1025](1025-the-time-of-day-ticks-in-the-first-cycle-of-a-raster-line.md) decision 2 has a write of the
tenths start a new tenth from the cycle of the write, as VirtualC64's `TOD::cont()` does: the tenth passes 98,524
cycles later on a 50 Hz input and 118,229 on a 60 Hz one ([the oracle's summary](../references/virtualc64-cia.md)).
Its last consequence left VICE's `CIA/tod` programs to judge the form.

They did. `CIA/tod/hzsync1.prg`, `hzsync3.prg` and `hzsync6.prg` fail
([#92](https://github.com/NCodeGroup/c64/issues/92)). hzsync1 and hzsync3 write the tenths of a running clock
and expect the next tenth one or two frames later, where a tenth timed from that write is six frames away.
hzsync6 starts the clock on 60 Hz, sets CRA's bit 7 five frames later and expects the tenth six or seven frames
after that, where the oracle's tenth comes two frames after it
([VICE's summary](../references/vice-cia-tod.md), "The hzsync programs").

VICE models the TOD pin as a power-line tick that no register write moves, and a divider of six states between
the tick and the tenths: a tick that finds the divider at 4 with CRA's bit 7 set, or at 5 with it clear, passes
a tenth and sets it to 0; any other tick counts, from 5 back to 0; a write of the tenths to a stopped clock sets
it to 0; a stopped clock counts nothing (the same summary, "Pre-divider" and "Stop, start and reset").

[ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) item 6 and
[ADR-1022](1022-the-loop-steps-the-chips-in-the-oracles-order.md) decision 4 let a VICE test program overrule the
oracle through a new record.

## Decision

1. Each CIA's TOD pin takes a pulse of the mains every 19,705 cycles, the PAL clock's 985,249 cycles a second
   over 50 (the oracle's clock; VICE's 985,248 gives 19,704, which this project does not take), from power-on and
   whether the clock runs or not. No write to a register and no reset moves the pulses. The events `TOD1` and
   `TOD2` ([the design](../designs/emulator-design.md), section 2) carry them in the two firings of ADR-1025
   decision 1: a pulse is counted in the first cycle of the raster line after the cycle it is due, and the next is
   due 19,705 cycles after the due cycle.
2. The first pulse is due 18,070 cycles after power-on. The mains has no fixed phase against the system clock,
   and hzsync6 depends on it: it counts 1 in each pass whose start leaves fewer than five pulses before its
   write of CRA, and lets five such passes go. At this phase a replay of the program counts 1 in two passes.
3. The divider is VICE's: 0 to 5, compared with 4 or 5 by CRA's bit 7 as the bit is when the pulse is counted.
4. A write of the tenths to a stopped clock starts it and sets the divider to 0; to a running clock it sets only
   the tenths. A write of the hours stops the clock and leaves the divider. A reset stops the clock and sets the
   divider to 0. This replaces ADR-1025 decision 2.
5. The pulses are evenly spaced. VICE's random correction of their spacing is not taken, so a run repeats.
6. The oracle is overruled without a skip. From the first tenth the two emulators differ in the cycle of every
   tenth and so in the path of any program that reads one, which no skip of columns masks. The start states
   `c64-cia1-tod` and `c64-cia2-tod` end at 90,000 cycles, before the first tenth of either. The CIA's tests,
   among them a replay of the seven hzsync programs, and VICE's programs hold the timing.
7. The rest of ADR-1025 holds, with "pulse" for "tenth" in its decision 1.

## Options considered

- **Keep the tenth timed from the write.** Rejected: hzsync1, hzsync3 and hzsync6 fail in every run.
- **The divider, with pulses that start at the write that starts the clock.** Rejected: the fifth pulse then
  comes 98,525 cycles after the start and hzsync6 writes CRA 98,262 cycles after it, so the pulse finds the
  divider at 4 with bit 7 set in every pass and the program counts 1 each time.
- **VICE's randomly corrected spacing.** Rejected: two runs of one program would differ.
- **Pulses from power-on at a fixed phase (chosen).**

## Consequences

- The CIA's block holds `CIA_TOD_DIV`, and its layout version is 4, as
  [ADR-1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md) item 6 asks.
- Each CIA's slot fires twice every 19,705 cycles from power-on.
- The trace comparison holds the time of day only up to the first tenth; the alarm's interrupt is held by the
  CIA's tests.
- hzsync6 passes by the phase and by how long the machine takes to reach the program. A wrong smell: it fails
  after a change to the boot's length, or hzsync1 or hzsync3 fails in its first pass. The replay in
  `test/cia/cia-tod-hzsync.test.ts` holds the margin, which depends on the boot's length; the replay measured it on
  2026-12-12 as 125 cycles earlier to 165 later, 4 frames fewer to 3 more.
- The NTSC machine's 60 pulses a second wait for a second machine model.

## References

- [ADR-1025](1025-the-time-of-day-ticks-in-the-first-cycle-of-a-raster-line.md): The time of day ticks in the first
  cycle of a raster line.
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
- [ADR-1022](1022-the-loop-steps-the-chips-in-the-oracles-order.md): The loop steps the chips in the oracle's order.
- [VICE's summary](../references/vice-cia-tod.md)
- [The oracle's summary](../references/virtualc64-cia.md), "The time of day"
- [The design](../designs/emulator-design.md), section 2
- [#92](https://github.com/NCodeGroup/c64/issues/92)
