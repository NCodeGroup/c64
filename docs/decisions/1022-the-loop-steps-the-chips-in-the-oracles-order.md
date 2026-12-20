# 1022. The loop steps the chips in the oracle's order

- **Status:** Accepted (amended by 1025 and 1027)
- **Date:** 2026-12-07
- **Deciders:** Marcin Polewski
- **Amends:** 1003

## Context

[ADR-1003](1003-one-master-clock-steps-every-chip-each-cycle.md) decision 1 names an order within a cycle: due events,
the VIC-II, both CIAs, the expansion port, the CPU, the drives. Its decision 2 makes VirtualC64's loop the arbiter of
that order. `C64::executeCycle` at the pinned commit runs the counter's increment, the due events with CIA 1 and CIA 2
first among them, the VIC-II, the CPU, drive 8, drive 9 and the expansion port
([the loop's summary](../references/virtualc64-c64-loop.md)).

The order is read from source. No trace compares it yet, and in scope `cpu` no chip but the CPU runs, so nothing in E1
can observe it.

## Decision

1. For each master cycle `c`: due scheduler events; CIA1, then CIA2; the VIC-II; the CPU; drive 8, then drive 9; the
   expansion port when it asks; then the counter becomes `c + 1`. This stands in place of the order in ADR-1003
   decision 1; the rest of ADR-1003 holds.
2. The CIAs and the VIC-II step before the CPU, so the CPU reads them after their step of the same cycle, a CPU write
   is seen by their next step, and a line they pull in cycle `c` is sampled by the CPU at the end of `c`. The
   expansion port steps after the CPU and the drives: it sees the CPU's access of the same cycle, and a line it pulls
   in cycle `c` is sampled at the end of `c + 1`.
3. The loop keeps four forms of its own, because the reference shows a difference of form and no observable
   difference in scope `cpu`:
    - Each CIA is stepped by a direct call every cycle, where the oracle steps an awake CIA through an event it
      reschedules every cycle and lets an idle one sleep (ADR-1003, consequences: sleeping is "a measured
      optimization").
    - The counter is incremented at the end of the cycle, so the work of cycle `c` sees `clock.cycle === c`, `cycle`
      counts completed cycles and the first cycle run is cycle 0, where the oracle increments `cpu.clock` first and
      its counter reads one more during the same work (an event scheduled "one cycle from now" fires at the start of
      the next cycle in both).
    - Every sparse event fires before the CIAs step, where the oracle services its two CIA events first and its other
      events after them.
    - The time-of-day ticks are the events `TOD1` and `TOD2`, where the oracle increments both at the end of each
      raster line.

    E2's kickoff settles the third and fourth forms against the oracle's trace.
4. The order stands until evidence overrules it: E2's comparisons in scope `c64` confirm it, and a VICE test program
   it fails overrules the oracle as ADR-1014 item 6 says, through a new record.

## Options considered

- **Keep ADR-1003's order.** Rejected: every chip is ported from VirtualC64 first (ADR-1008), and each port's delay
  pipelines are calibrated to the oracle's order, so a different order shifts every trace by a cycle somewhere.
- **Copy the oracle's forms too, CIAs as events and an increment first.** Rejected: no observable difference is shown,
  and ADR-1003 keeps chip sleep a measured optimization.
- **VirtualC64's order with the project's forms (chosen).**

## Consequences

- The design's section 2 table and `docs/designs/cpu.md` sections 4 and 6.2 carry this order.
- The CIA and VIC-II ports keep the oracle's convention.
- An expansion port device sees a CPU write in the cycle it is made.
- The order is unconfirmed by any trace until E2.

## References

- [ADR-1003](1003-one-master-clock-steps-every-chip-each-cycle.md): One master clock steps every chip each cycle.
- ADR-1008
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
- [The loop's summary](../references/virtualc64-c64-loop.md)
- [The design](../designs/emulator-design.md), section 2.
