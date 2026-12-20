# 1027. The CPU samples its interrupt lines after the cycle's last step

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1022

## Context

[ADR-1022](1022-the-loop-steps-the-chips-in-the-oracles-order.md) decision 2 steps the expansion port after the CPU
and the drives, and gives a line it pulls in cycle `c` as sampled at the end of `c + 1`: the CPU takes its sample
at the end of its own step, so a poll sees such a line in `c + 2`.

VirtualC64 at the pin gives `c + 1`. Its loop calls `expansionport.execute()` after `cpu.execute`, under the clock
value of the cycle's other steps. A cartridge's `pullDownIrqLine(INTSRC_EXP)` writes Peddle's level detector at
once, and the detector's `delayed()` returns a value written in cycle `c` from cycle `c + 1` on, whichever step
wrote it ([the interrupt lines' summary](../references/virtualc64-c64-interrupts.md), "The delay" and "The
expansion port"). Of the 25 cartridges read there, the REU alone asks for the per-cycle step, and it pulls its
end-of-block and verify-error interrupts in that step.

No source the project holds gives an expansion port device a later cycle than a CIA: "if a low level is detected on
the IRQ input during phi2 of a cycle, an internal signal is raised during phi1 the following cycle", and the VIC-II,
CIA 1 and the expansion port's pin 4 share that input
([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)). The further cycle of ADR-1022 comes from the
place of the sample in the loop.

No trace and no test program shows either cycle. In scope `c64` neither runner steps the expansion port
([the design](../designs/emulator-design.md), section 11.1), no start state plugs a cartridge, the VICE harness
runs no program of VICE's `REU` folder ([vice-testprogs.md](../references/vice-testprogs.md)), and no summary in
`docs/references/` gives the cycle in which the 17xx's controller pulls its interrupt.
[ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) keeps the oracle the
reference until a VICE test program overrules it.

## Decision

1. The CPU's IRQ and NMI latches hold the lines as they are after the last step of a cycle that can change them. A
   line any source pulls or releases in cycle `c`, the expansion port included, is seen by a poll in `c + 1` and by
   no poll in `c`. This stands in place of the last clause of ADR-1022 decision 2, "a line it pulls in cycle `c` is
   sampled at the end of `c + 1`".
2. The order of ADR-1022 decision 1 holds: the expansion port steps after the CPU and the drives and sees the CPU's
   access of the same cycle.
3. The form is a second sample. `Cpu6510.cycle()` samples the lines at its end. `Cpu6510.sampleLines()` takes the
   same sample, and the loop calls it right after `expansion.cycle()`, in the cycles the expansion port steps and
   in no other. The drives hold no bit of `irqLine` or `nmiLine`, so their steps need no sample.
4. The NMI's hijack test reads the same latch, so an NMI edge the expansion port's step makes in the fourth cycle
   of an IRQ sequence or of BRK takes the NMI vector, as an edge from CIA 2 in that cycle does. The oracle's test
   reads the edge detector inside the CPU's step, before the expansion port's, and leaves such an edge to the next
   poll. No cartridge read pulls the NMI line from its per-cycle step, so no comparison reaches the difference. A
   story of E7 ([#10](https://github.com/NCodeGroup/c64/issues/10)) that ports a cartridge that does compares that
   cycle in a start state of its own.
5. `baLow` is as ADR-1022 leaves it: the CPU reads it at the start of its step, so a bit the expansion port sets in
   cycle `c` holds a read of `c + 1`, as the oracle's `rdyLine` does.
6. The cycle is read from the oracle's source. The story of E7 ([#10](https://github.com/NCodeGroup/c64/issues/10))
   that gives the expansion port its step compares it in scope `c64`, in a start state with an REU's end-of-block
   interrupt, and runs VICE's REU programs. A VICE test program the cycle fails overrules the oracle through a new
   record, as ADR-1022 decision 4 says.
7. The rest of ADR-1022 holds, with ADR-1025.

## Options considered

- **Keep the sample of `c + 1`.** Rejected: every interrupt an REU raises then reaches the CPU a cycle after the
  oracle's, no source supports the cycle, and ADR-1014 allows no skip without a VICE test program.
- **Step the expansion port before the CPU.** Rejected: it then sees a CPU write a cycle late, where the oracle's
  sees it in the cycle it is made, and the order differs from ADR-1022 decision 1.
- **Move the CPU's only sample to the end of the loop's cycle.** Rejected: the result is the same, at the price of
  a call in every cycle of a machine with no cartridge.
- **A third latch, so the hijack test sees no edge of the second sample.** Rejected: it adds a test to every poll
  for a case no cartridge read reaches.
- **A second sample after the expansion port's step (chosen).**

## Consequences

- Section 2 of the design and `docs/designs/cpu.md` sections 4 and 6.2 carry the second sample, and its question Q5
  names what no comparison holds.
- `Cpu6510.sampleLines()` is tested on a CPU alone. No loop calls it until the expansion port has a step, in E7
  ([#10](https://github.com/NCodeGroup/c64/issues/10)).
- A machine without a per-cycle cartridge runs the loop of ADR-1022 with no further call.
- The cycle is unconfirmed by any trace until the expansion port steps in both runners. A wrong smell: the
  comparison of an REU's interrupt differs by one cycle at the handler's first fetch, or a VICE REU program fails
  on the cycle of its interrupt.

## References

- [ADR-1022](1022-the-loop-steps-the-chips-in-the-oracles-order.md): The loop steps the chips in the oracle's order.
- [ADR-1025](1025-the-time-of-day-ticks-in-the-first-cycle-of-a-raster-line.md): The time of day ticks in the first
  cycle of a raster line.
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
- [The interrupt lines' summary](../references/virtualc64-c64-interrupts.md), "The expansion port"
- [6510-interrupt-timing.md](../references/6510-interrupt-timing.md)
- [The design](../designs/emulator-design.md), section 2
- [The CPU's design](../designs/cpu.md), sections 4 and 6.2
- [#32](https://github.com/NCodeGroup/c64/issues/32)
