# 1017. The 6510 is ported from Peddle

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski
- **Amends:** 1008

## Context

[ADR-1008](1008-each-chip-is-ported-from-virtualc64-first.md) ports each chip from VirtualC64's core and, in its
item 3, leaves the 6510 to the CPU's design document, on the ground that Peddle "dispatches through a table of
functions" while the hot-path rules ask for a `switch`.

Peddle's sources, read at the commit the oracle pins, show otherwise
([the CPU design](../designs/cpu.md), Context and section 2): `actionFunc[256]` holds the number of the first
micro-instruction of each opcode, and the executor is one `switch` over those numbers with one case per instruction,
addressing mode and cycle. That is the form the hot-path rules ask for. Peddle is MIT
([peddle.md](../references/peddle.md)).

## Decision

1. **The 6510 is ported from Peddle,** case by case, at the commit the oracle pins, as
   [the CPU design](../designs/cpu.md) describes. Item 3 of ADR-1008 stands as a rule, "a chip is written from the
   sources instead when its design document says why", and no chip uses it.
2. **Peddle's table holds micro-instruction numbers and its dispatch is a `switch`.** The port keeps Peddle's cases
   and the order of work inside each, and changes the five things the CPU design's section 2 lists: the dispatch
   number, the processor port, the reset sequence, the bus after a JAM opcode, and the magic constants.
3. **The port's acceptance does not come from Peddle:** SingleStepTests and Dormann's functional test in E1, Lorenz's
   suite and VICE's test programs from E2. Where a suite and Peddle disagree, the suite wins.
4. **The ported files live among the project's own,** with the project's header, the upstream file and commit,
   Peddle's copyright line and the MIT notice in full, as the Peddle row of
   [ADR-1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md) says.

## Options considered

- **Write the CPU from 64doc and the other documents.** Rejected: the documents leave open where each instruction
  polls for interrupts and how an NMI hijacks an IRQ, which Peddle's cases answer
  ([the CPU design](../designs/cpu.md), section 6.3).
- **Port VICE's `6510core.c`.** Rejected: it is a macro template shared by several machines, not a per-cycle `switch`,
  and its trace could not be compared case by case with the oracle's.
- **Port Peddle (chosen):** a transliteration under the simplest licence, whose mistakes the oracle's trace points at
  one case at a time.

## Consequences

- The port and the oracle share their mistakes; the independent suites are the guard, and they run on every push with
  no ROM.
- The CPU's stories are `plan:opus`, as ADR-1008's item 7 says of a port.
- `NOTICE.md` credits Peddle as the source of `packages/core/src/cpu/cpu.ts`.

## References

- [The CPU design](../designs/cpu.md), D1 and "Requests to other documents".
- [ADR-1008](1008-each-chip-is-ported-from-virtualc64-first.md),
  [ADR-1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md),
  [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md).
