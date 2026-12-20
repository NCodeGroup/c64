# 1024. A SingleStepTests file is evidence for a CPU bus skip in either scope

- **Status:** Accepted (amended by 1026)
- **Date:** 2026-12-08
- **Deciders:** Marcin Polewski
- **Amends:** 1018

## Context

[ADR-1018](1018-in-scope-cpu-a-singlesteptests-file-is-evidence-for-a-skip.md) lets a skip entry of the trace
comparison name a SingleStepTests file as its evidence in scope `cpu`, and keeps a VICE test program as the only
evidence in scope `c64`, as [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md),
item 6, says.

Scope `c64` runs the same Peddle as scope `cpu`, so a difference of the CPU's bus in one scope is a difference in the
other. The Open ROMs' boot executes `PLA` 437 times in its first million cycles, and each one differs from the oracle
in cycle 3, as the entry `peddle-pla-stack-read` describes. VICE's test programs observe results, not a dummy read of
the stack, so no program can be named for it, while the SingleStepTests file of the opcode records that very cycle
([singlestep-tests.md](../references/singlestep-tests.md)).

## Decision

In scope `c64` too, the `evidence` of a skip entry may name a SingleStepTests file, such as `6502/v1/68.json`, at the
commit `test/data.lock.json` pins, when the entry's `columns` are only `b.k`, `b.addr` and `b.data` and its `when`
selects a cycle of one opcode. Every other entry in scope `c64` names a VICE test program, as ADR-1014, item 6, says.
An entry without evidence is not added in either scope.

The entry is added only when the core passes the file it names and the oracle's trace differs on that behaviour, as
ADR-1018 says.

## Options considered

- **Patch Peddle in the oracle.** Rejected, as in ADR-1018: a patched oracle is not the program its authors tested,
  and each patch is one more thing to carry across a move of the pin.
- **A writer rule that prints the read.** Rejected: the trace writer would print a line the oracle does not produce,
  which invents the oracle's output.
- **A SingleStepTests file as evidence for the CPU's bus columns in either scope (chosen):** the suite is independent
  of Peddle, checks the bus in every cycle, and the entry masks nothing outside the CPU's own access.

## Consequences

- `tools/oracle/skips.json` keeps one entry for the dummy stack read, with `"tests": ["*"]`, which masks the same
  cycle in both scopes.
- An entry that masks any other column, or a cycle selected by anything but one opcode, still waits for a VICE test
  program.
- A wrong smell: an entry in scope `c64` that cites a SingleStepTests file and masks a column of the `v`, `1`, `2` or
  `p` group.

## References

- [ADR-1018](1018-in-scope-cpu-a-singlesteptests-file-is-evidence-for-a-skip.md): In scope `cpu`, a SingleStepTests file
  is evidence for a skip.
- [The CPU design](../designs/cpu.md), D8.
- [The design](../designs/emulator-design.md), section 11.2.
