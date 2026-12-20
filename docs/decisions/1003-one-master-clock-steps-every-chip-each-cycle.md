# 1003. One master clock steps every chip each cycle

- **Status:** Accepted (amended by 1022)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The C64's chips share one bus and one clock. The VIC-II uses the bus in the first phase of each cycle and the
processor in the second; it stops the processor through BA three cycles ahead; the processor samples its interrupt
lines in the second phase; a CIA raises its interrupt one clock after an underflow
([vic-ii-bauer.md](../references/vic-ii-bauer.md), [6510-interrupt-timing.md](../references/6510-interrupt-timing.md),
[cia-6526.md](../references/cia-6526.md)). Programs depend on those relations to the cycle. The 1541 has a processor
on a clock of its own, nominally 1 MHz, not locked to the C64's 985,248.61 Hz or 1,022,727.27 Hz
([clocks-and-video-standards.md](../references/clocks-and-video-standards.md), which marks the drive's figure
UNCONFIRMED against a primary source).

## Decision

1. **One loop, one cycle at a time.** For each master cycle: due scheduler events, the VIC-II, both CIAs, the
   expansion port when it asks, then the CPU, then the drives. The chips step before the CPU, so the CPU reads a chip
   after its step of the same cycle and a CPU write is seen by the chip's next step. The full table is in
   [the design](../designs/emulator-design.md), section 2.
2. **The oracle's trace settles the order.** Where VirtualC64's loop orders the chips differently, E1's clock story
   changes the design's table and the loop to match in the same pull request.
3. **The cycle counter is a plain `number`,** exact for over 280 years of machine time.
4. **Sparse events sit on a scheduler:** a fixed table of 32 slots keyed by cycle number, one comparison per cycle,
   events at one cycle fired in slot order. Delays of a few cycles are never events: they are bitmasks shifted once
   per cycle inside the chip.
5. **The SID catches up lazily:** the core logs each register write with its cycle, and the engine runs forward once
   per audio block, before a read of a SID register, or when the log is full.
6. **The 1541 runs on its own clock** through an integer accumulator per drive: each C64 cycle adds `NUM`, and each
   `DEN` taken out steps the drive once. `NUM / DEN` is 720000 / 709379 on PAL and 44 / 45 on NTSC, from a 1 MHz
   drive clock and the crystal-derived C64 clocks. Both numbers are configuration, so an oracle comparison can use the
   oracle's ratio, and E6's kickoff confirms the drive's clock against a primary source before the ratio ships.

## Options considered

- **Run each chip ahead in batches and synchronize on register access.** Rejected: faster, but every access between
  chips becomes a place where a cycle is lost, and the VIC-II and the CPU interact in nearly every cycle.
- **Step in half cycles.** Rejected: twice the loop for what the order within one cycle already expresses; a chip that
  needs a second hook in a cycle says so in its design document.
- **A priority queue for every delay.** Rejected: CIA and interrupt delays change every cycle, and a heap allocates
  and branches where a shift does not.
- **A floating-point ratio for the drive.** Rejected: it drifts; the rational accumulator is exact.
- **The cycle-stepped loop with a slot scheduler (chosen).**

## Consequences

- Every chip has the same shape: `cycle()`, register `read` and `write`, and a state block.
- The benchmark carries the cost: about a million loop iterations a second, each calling four to six chips.
- A chip may sleep and schedule its wake-up, but only as a measured optimization its design document records.
- A drive cycle runs at the end of the C64 cycle it falls in, so the two machines see each other's serial bus lines at
  most one cycle late.

## References

- [The original brief](../designs/emulator-prompt.md), decision 4.
- [The design](../designs/emulator-design.md), sections 2, 3 and 6.
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
