# 1026. The oracle's runner holds its CPU where RDY holds the dummy stack read of PLA

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1024

## Context

Cycle 3 of PLA is a read of the stack, `$0100,S R S++` ([6510-cpu.md](../references/6510-cpu.md), 64doc's stack
table), and SingleStepTests `68.json` records it in all 10,000 tests
([singlestep-tests.md](../references/singlestep-tests.md)). On the C64 RDY is BA, and with BA low "the processor
may do write accesses, stops on first read" ([vic-ii-bauer.md](../references/vic-ii-bauer.md)). So the chip waits
in that cycle while BA is low, and this project's CPU does ([the CPU design](../designs/cpu.md), section 7).

Peddle's `PLA_2` is `reg.sp++; CONTINUE`. It makes no access, and Peddle tests RDY only inside its read macros,
so RDY does not hold it ([peddle.md](../references/peddle.md), [virtualc64.md](../references/virtualc64.md)).
When BA falls in the cycle of `PLA_2`, the oracle's CPU runs it, waits at `PLA_3`, and is one cycle ahead of its
own VIC-II and CIAs from BA's release on. The start state `test/trace/c64-pla-held.start.json` reaches the case in
cycle 6248 ([#80](https://github.com/NCodeGroup/c64/issues/80)).

[ADR-1024](1024-a-singlesteptests-file-is-evidence-for-a-cpu-bus-skip-in-either-scope.md) masks the missing
access of that cycle through the skip entry `peddle-pla-stack-read`. A mask hides columns of lines that are
paired by cycle; it cannot hide a CPU that is a cycle ahead, because every later read of a raster counter or a
timer returns another value. [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md),
item 6, overrules the oracle through a VICE test program, and VICE's test programs observe results, not the cycle
a dummy read waits in.

## Decision

1. **The oracle's runner holds Peddle where the chip is held.** After a cycle in which Peddle made no access, RDY
   was low and the stack pointer rose by one, the runner pulls its own RDY bit low and keeps it low until the
   first cycle after which no other source holds RDY. That cycle stands for the dummy read: Peddle makes no access
   in it, the runner writes it as an `n` line and releases its bit, and `PLA_3` runs in the next cycle.
2. **The evidence is SingleStepTests `68.json` with the RDY rule,** the file the entry `peddle-pla-stack-read`
   names: the file shows that cycle 3 is a read, and the rule that RDY stops the CPU on a read.
3. **A held line counts as the cycle it waits for.** In the comparison, a `when` of a skip entry also selects the
   `h` lines of this project's side that wait for its cycle. The entry `peddle-pla-stack-read` so masks `b.addr`
   on them: this project's side has the address of the stack read, and the oracle's has `----`, since its next
   line is the `n` line.
4. **The runner patches nothing.** It moves RDY, as it does for the reset sequence and after a JAM opcode, and
   reads the stack pointer. Peddle's sources stay as their authors tested them.

## Options considered

- **Drop the hold in this project's CPU.** Rejected: it makes the CPU differ from the chip the sources describe,
  and nothing but the oracle asks for it.
- **A skip form that shifts one side by a cycle.** Rejected: the oracle's CPU is a cycle ahead of its own chips,
  which is another machine state, and each further such PLA adds a cycle.
- **Take Peddle's step back** by setting its next micro-instruction. Rejected: the member is protected, so it
  needs a patch to VirtualC64, which ADR-1018 and ADR-1024 reject.
- **Hold Peddle through the runner's RDY bit (chosen).**

## Consequences

- `test/trace/c64-pla-held.start.json` is equal to the oracle up to the entry `peddle-pla-stack-read`, and CI
  compares it on every push.
- Between the cycle Peddle runs `PLA_2` and the cycle the chip would, the oracle's stack pointer is one higher
  than the chip's. No column shows it: `c.s` is written at an opcode fetch only.
- The rule reads Peddle's steps at the pin: `PLA_2` is the one step that, under RDY low, makes no access and
  raises the stack pointer. A move of the pin rereads `PeddleExec_cpp.h` for another such step.
- A wrong smell: an `n` line of the oracle outside cycle 3 of opcode `$68`.

## References

- [ADR-1024](1024-a-singlesteptests-file-is-evidence-for-a-cpu-bus-skip-in-either-scope.md): A SingleStepTests file is
  evidence for a CPU bus skip in either scope.
- [ADR-1018](1018-in-scope-cpu-a-singlesteptests-file-is-evidence-for-a-skip.md): In scope `cpu`, a SingleStepTests file
  is evidence for a skip.
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
- [The CPU design](../designs/cpu.md), sections 7 and 11
- [The design](../designs/emulator-design.md), sections 11.1 and 11.2
- [#80](https://github.com/NCodeGroup/c64/issues/80)
