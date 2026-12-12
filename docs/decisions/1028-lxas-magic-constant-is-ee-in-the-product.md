# 1028. LXA's magic constant is `$EE` in the product

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Marcin Polewski
- **Amends:** 1021

## Context

[ADR-1021](1021-the-ane-and-lxa-magic-constants-are-ef-in-the-product-and-ee-under-test.md) gives the constants of
ANE (`$8B`) and LXA (`$AB`) one product default, `$EF`, and turns down a default per opcode because "no summary
names a program that needs `$EE` for LXA". VICE's test programs name one
([vice-testprogs.md](../references/vice-testprogs.md), "The magic constants of ANE and LXA"):

- **Wizball** runs `LDA #$00`, `LXA #$FF`, `DCP $FF97,X`, so the constant itself becomes A and X. VICE's
  `CPU/lax/readme.txt` lists the nine constants the game crashes with, `$63`, `$64`, `$67`, `$68`, `$69`, `$6A`,
  `$D1`, `$D2` and `$EF`, and `CPU/lax/lax.prg`, `lax-none.prg` and `lax-border.prg` fail on each of the nine. With
  `lxaMagic` at `$EF` all three write `$FF` to `$D7FF`, and with `$EE` all three write `$00`.
- **VICE's readmes give each opcode its own constant:** `$EF` for ANE and `$EE` for LXA. The LXA readme says that
  `$EE` breaks Blackmail FLI, which needs bits 0, 1 and 2 of the constant set, and that Wizball needing it "seems
  to be a much more convincing reason".
- **ANE's programs need what ADR-1021 gives ANE.** `CPU/ane/ane.prg`, `ane-none.prg` and `ane-border.prg` fail a
  constant unless its bits 0 and 1 are set and its high nibble is `$4`, `$5`, `$E` or `$F`: they write `$00` at
  `$EF` and `$FF` at `$EE`.
- **Every source that names a value for LXA names `$EE`:** it is the only value that satisfies SingleStepTests'
  `ab.json`, and 64doc and Peddle have it (ADR-1021).

So one default for both opcodes fails three of VICE's six programs, whichever value it is, and VICE's programs are
the tests that overrule the oracle
([ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md), item 6).

## Decision

1. **The product's default is `$EF` for ANE and `$EE` for LXA.** This stands in place of item 2 of ADR-1021, "The
   product's default is `$EF` for both."
2. **`MAGIC` holds them:** `aneDefault` is `0xef` and `lxaDefault` is `0xee`, in place of the two values item 4 of
   ADR-1021 gives them. The lookup's test checks both values, that `aneDefault` has bit 0 set and a high nibble of
   `$4`, `$5`, `$E` or `$F`, and that `lxaDefault` is none of the nine constants Wizball crashes with.
3. **The core names its defaults once:** `ANE_MAGIC_DEFAULT` and `LXA_MAGIC_DEFAULT` in
   `packages/core/src/cpu/cpu.ts`. The core imports nothing from `docs/lookups/`, so a test holds them equal to
   `MAGIC`'s.
4. **VICE's six programs check the whole machine:** the lines of `CPU/ane/` and `CPU/lax/` in
   `test/vice/programs.txt` are `pass`.
5. The rest of ADR-1021 holds: both constants are configuration, one per opcode, and the Harte harness and every
   trace comparison set both to `$EE`.

## Options considered

- **`$EF` for both, with VICE's three `CPU/lax` lines listed as failing by decision.** Rejected: the product would
  crash a game VICE's readme names, to keep one default for two opcodes.
- **`$EE` for both.** Rejected, as in ADR-1021: the Mastertronic loader fails, and so do VICE's three `CPU/ane`
  programs.
- **`$FF` for LXA,** which has Blackmail FLI's three bits and is none of Wizball's nine. `lax.prg` and
  `lax-border.prg` pass with it on the Open ROMs (measured 2026-12-12, vice-testprogs.md). Rejected: no source gives
  `$FF` as LXA's constant, on a chip or in an emulator, while SingleStepTests, 64doc, Peddle and VICE's readme give
  `$EE`; the setting serves Blackmail FLI.
- **`$EF` for ANE and `$EE` for LXA (chosen):** all six of VICE's programs pass, each default is the value VICE's
  readme gives its opcode, and LXA in the product is LXA in the suites and the oracle.

## Consequences

- A user who opens the setting finds two defaults, each with the programs behind it. ADR-1021 counted "one default
  for both constants is one fact to explain" against this; Wizball outweighs it.
- Blackmail FLI's displayer does not work with all colours at LXA's default, which VICE's readme accepts;
  `lxaMagic` at `$EF` or `$FF` serves it.
- A comparison that leaves the constants at the product's defaults differs from the oracle at the first ANE and
  agrees with it on LXA; ADR-1021's item 3 still sets both.
- The weakening of bits 0 and 4 when RDY falls stays out of the core; VICE's six programs pass without it
  ([the CPU design](../designs/cpu.md), Q6).

## References

- [ADR-1021](1021-the-ane-and-lxa-magic-constants-are-ef-in-the-product-and-ee-under-test.md), which this record
  amends.
- [vice-testprogs.md](../references/vice-testprogs.md), "The magic constants of ANE and LXA".
- [The CPU design](../designs/cpu.md), section 9.4, D6 and Q6.
- [#93](https://github.com/NCodeGroup/c64/issues/93).
