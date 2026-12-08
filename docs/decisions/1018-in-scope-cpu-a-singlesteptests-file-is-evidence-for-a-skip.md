# 1018. In scope `cpu`, a SingleStepTests file is evidence for a skip

- **Status:** Accepted (amended by 1024)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski
- **Amends:** 1014

## Context

[ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md), item 6, lets the trace
comparison mask a behaviour only through an entry in `tools/oracle/skips.json` that names a VICE test program as its
evidence. In scope `cpu` the oracle is Peddle alone over flat RAM, and the CPU's acceptance suite is SingleStepTests
`6502/v1`, which records every bus cycle of every opcode
([singlestep-tests.md](../references/singlestep-tests.md), [the CPU design](../designs/cpu.md), G1). A Peddle case
that fails one of its files has no VICE test program to name: VICE's test programs run on the whole machine, which
E1 does not have.

## Decision

In scope `cpu`, the `evidence` of a skip entry names either a VICE test program or a SingleStepTests file, such as
`6502/v1/02.json`, at the commit `test/data.lock.json` pins. In scope `c64` the evidence is a VICE test program, as
ADR-1014 says. An entry without evidence is not added in either scope.

The entry is added only when the core passes the file it names and the oracle's trace differs on that behaviour.

## Options considered

- **VICE test programs only.** Rejected: a CPU difference found in E1 would wait for E2's whole machine before the
  comparison could be made to pass, or be masked with no evidence at all.
- **No skip in scope `cpu`: patch Peddle in the oracle instead.** Rejected: a patched oracle is not the program
  its authors tested, and each patch is one more thing to carry across a move of the pin.
- **A SingleStepTests file as evidence in scope `cpu` (chosen):** the suite is independent of Peddle and checks the
  same thing the trace does, the bus in every cycle.

## Consequences

- The two known cases need no entry: the trace writer prints the same line in both emulators for a JAM opcode and for
  a held cycle ([the design](../designs/emulator-design.md), section 11.2).
- Whether Peddle passes all of SingleStepTests is unknown ([the CPU design](../designs/cpu.md), Q12); each failure
  found becomes an entry with its file.
- A wrong smell: an entry whose file the core itself fails.

## References

- [The CPU design](../designs/cpu.md), "Requests to other documents", item 2.
- [The design](../designs/emulator-design.md), section 11.1.
