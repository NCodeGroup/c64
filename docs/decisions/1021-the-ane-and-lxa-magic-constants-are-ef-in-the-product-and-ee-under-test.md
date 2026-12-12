# 1021. The ANE and LXA magic constants are `$EF` in the product and `$EE` under test

- **Status:** Accepted (amended by 1028)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The undocumented opcodes ANE (`$8B`) and LXA (`$AB`) OR the accumulator with a constant before their AND, and the
constant "is chip- and/or temperature dependent (common values may be $ee, $00, $ff …)"
([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)). No value is right for every machine, so
the emulator has to pick one, and the sources pull two ways ([the CPU design](../designs/cpu.md), section 9.4):

- **Programs:** the summary names two that depend on ANE's constant. Turrican 3 "expects $EF, works with $EE", and
  the Mastertronic loader needs a high nibble of `$4`, `$5`, `$E` or `$F` with bit 0 set, which `$EF` meets and `$EE`
  does not.
- **Suites and the oracle:** `$EE` is the only one of the 256 values that satisfies all 10,000 tests of
  SingleStepTests' `8b.json`, and the only one for `ab.json`, and Peddle, the oracle's CPU, has `0xEE` in both cases.

## Decision

1. **Both constants are configuration:** `aneMagic` and `lxaMagic` are fields of the machine's configuration, one
   per opcode, and a snapshot carries them with the rest of the configuration.
2. **The product's default is `$EF` for both.**
3. **Tests and oracle comparisons set both to `$EE`:** the Harte harness, and every start state the trace comparison
   runs, in both emulators.
4. **The values live in one place,** `MAGIC` in [the opcode lookup](../lookups/opcodes.ts): `aneDefault` and
   `lxaDefault` are `0xef`, `harte` and `oracle` are `0xee`. The lookup's test checks all four, and that
   `aneDefault` has bit 0 set and a high nibble of `$4`, `$5`, `$E` or `$F`.

## Options considered

- **One fixed `$EE`.** Rejected: it passes every suite and fails a loader the summary names.
- **One fixed `$EF`.** Rejected: it fails `8b.json` and `ab.json`, and every trace comparison that executes either
  opcode.
- **`$EF` for ANE and `$EE` for LXA in the product.** Rejected: no summary names a program that needs `$EE` for LXA,
  the suites that do set their own value, and one default for both constants is one fact to explain to a user who
  opens the setting.
- **`$EF` in the product, `$EE` under test, both configurable (chosen).**

## Consequences

- A comparison that forgets to set the constants fails at the first ANE or LXA with an accumulator the oracle does
  not have, which the first differing line shows.
- A program that needs another constant is served by the setting, not by a change to the core.
- The weakening of the constant's bits 0 and 4 when RDY falls in the opcode's second cycle is not emulated
  ([the CPU design](../designs/cpu.md), Q6).

## References

- [The CPU design](../designs/cpu.md), section 9.4 and D6.
- [The lookups' README](../lookups/README.md), "The opcode table".
