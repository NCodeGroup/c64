# 1025. The time of day ticks in the first cycle of a raster line

- **Status:** Accepted (amended by 1029)
- **Date:** 2026-12-09
- **Deciders:** Marcin Polewski
- **Amends:** 1022

## Context

[ADR-1022](1022-the-loop-steps-the-chips-in-the-oracles-order.md) decision 3 keeps four forms in which the loop
differs from VirtualC64's, on the ground that no difference can be observed, and hands two of them to the
comparison in scope `c64`: every sparse event fires before the CIAs step, and the time-of-day ticks are the
events `TOD1` and `TOD2`, each in the cycle a tenth is due.

The oracle's `TOD::increment()` runs from `C64::endScanline`, after the last cycle of every raster line, and
counts a tenth once `cpu.clock` has reached `nextTodTrigger`; it then adds one tenth's cycles to that trigger
([the CIA's summary](../references/virtualc64-cia.md), [the loop's summary](../references/virtualc64-c64-loop.md)).
So the oracle's tick is up to a raster line later than the due cycle, and its tenths do not drift.

The difference is observable. The oracle ticks at a line's end, so a tick in the due cycle differs from it on any
program that reads the time of day or takes its alarm. The start states `c64-cia1-tod`, which reads `$DC08` in a
loop, and `c64-cia2-tod`, whose alarm pulls the NMI line, hold the order against the oracle's trace.

No source fixes the tick's phase against the system clock. The datasheet says "The clock requires an external
60Hz or 50Hz (programmable) TTL level input on the TOD pin", and the source of the C64's signal is unconfirmed
([cia-6526.md](../references/cia-6526.md)). [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)
item 6 masks a behaviour only through a skip that names a VICE test program as evidence, and no such program
has run.

## Decision

1. The time-of-day ticks stay the events `TOD1` and `TOD2`, in two firings a tenth. In the cycle a tenth is due,
   the event stores the cycles to the first cycle of the next raster line, which it reads from the VIC-II, and
   schedules itself there. In that cycle, before any chip steps, the tenth passes, the alarm is compared, and
   the next tenth is due one tenth after the due cycle, with CRA's bit 7 as it is then. This is the point at
   which the oracle's increment is first seen: nothing runs between the end of a line's last cycle and the
   events of the next cycle.
2. A write of the tenths starts a new tenth from the cycle of the write, and a write of the hours or a reset
   stops the clock, whether or not a tick waits for its line.
3. Every sparse event fires before the CIAs step, as ADR-1022 has it. No event the machine has shows a
   difference from the oracle: both runners apply an injection, a `keys` and a `reset` event before the cycle;
   the oracle's time-of-day increment falls between two cycles, before the next cycle's CIA events; and the
   processor port's fade, for which the oracle has no scheduler slot, changes no state a CIA reads.
4. A story that gives another slot a handler compares that slot's order in a start state of its own when the
   oracle services its counterpart after the CIAs and the handler changes a pin or a port line a CIA's step
   reads.
5. The rest of ADR-1022 holds: the order of the chips, the direct CIA calls, the counter incremented last, and
   its decision 4, by which a VICE test program the loop fails overrules the oracle through a new record.

## Options considered

- **Keep the tick in the due cycle.** Rejected: every program that reads the time of day or takes its alarm
  then differs from the oracle, and ADR-1014 allows no skip without a VICE test program.
- **Call each CIA from the loop at the end of every raster line, as the oracle does.** Rejected: the trace is
  the same, and it costs a compare in every cycle of the loop and a 64-bit trigger in the CIA's block.
- **A two-firing event (chosen).** The loop is unchanged and the CIA's block gains one byte.

## Consequences

- The CIA's block holds `CIA_TOD_LATE`, the cycles a due tick waits; the scheduler's slot holds the cycle. The
  block's layout version is 2, as [ADR-1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md) item 6 asks.
- The machine's dispatch reads the VIC-II's line position for a CIA; a rig without a VIC-II passes 1.
- A tick is 1 to 63 cycles after its due cycle on the 6569.
- The start states `c64-cia1-tod` and `c64-cia2-tod` hold the form in CI.
- VICE's `CIA/tod` programs judge the form once the harness of
  [#64](https://github.com/NCodeGroup/c64/issues/64) runs them. A wrong smell: one of them fails on the cycle
  of a tick or of the alarm's interrupt.

## References

- [ADR-1022](1022-the-loop-steps-the-chips-in-the-oracles-order.md): The loop steps the chips in the oracle's order.
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
- [The CIA's summary](../references/virtualc64-cia.md), "The time of day"
- [The loop's summary](../references/virtualc64-c64-loop.md)
- [The design](../designs/emulator-design.md), section 2
- [#29](https://github.com/NCodeGroup/c64/issues/29)
