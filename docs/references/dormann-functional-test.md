# Klaus Dormann 6502 functional test

Retrieved 2026-12-06 with read-only `gh api`.

## Sources

- Repository: https://github.com/Klaus2m5/6502_65C02_functional_tests
- Files used: `bin_files/6502_functional_test.bin` (+ `.lst`), `6502_functional_test.a65`, `readme.txt`, `license.txt`.

## Pin

- Default branch `master`; latest commit `7954e2dbb49c469ea286070bf46cdd71aeb29e4b` (2020-01-05, "fixed shifts not testing zero result and flag when last 1-bit is shifted out"). Repository last pushed 2023-03-07 (a later non-listed push; the newest commit on the default branch from the commits API is the one above).
- `bin_files/6502_functional_test.bin` git blob `c9a35e1d6bd2e7d85844da2abf7034d5ed820e6e`, 65,536 bytes. The binary file's last change is commit `fe99e5616243a1bdbceaf5907390ce4443de7db0` (2017-12-07), so the committed binary predates the 2020 source commit (see "Caveat").
- Hashes of the downloaded binary (computed here): SHA-256 `fa12bfc761e6f9057e4cc01a665a7b800ff01ae91f598af1e39a1201d01953fd`; SHA-1 `55c9ab5b137c8ced3c666bfdb55c8285782baad9`.

## Licence

GPL-3.0 (GitHub reports `GPL-3.0`; `license.txt` is the GPLv3 text, and the source header says "Copyright (C) 2012-2020 Klaus Dormann ... under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version" (header lines 4-17, paraphrased tail)). Consequence for the project: the binary must not be redistributed inside a differently licensed artefact; keep it as a downloaded, checksum-pinned test fixture rather than a vendored file, unless the project licence is compatible (UNCONFIRMED decision for the project).

## What the emulator uses it for

Whole-program validation of the documented NMOS 6502 instruction set and addressing modes, run on the CPU core with flat 64 KiB RAM. Complements SingleStepTests (per-instruction) with a long-running sequence that tests flag and stack behaviour.

## Facts from the repository

From `readme.txt`: "The 6502_functional_test.a65 is an assembler sourcecode to test all valid opcodes and addressing modes of the original NMOS 6502 cpu." Other tests in the repo: `65C02_extended_opcodes_test.a65c`, `6502_interrupt_test.a65` ("A feedback register is required to inject IRQ and NMI requests"), `6502_decimal_test.a65` (Bruce Clark's decimal test with added options). The assembler "as65_142.zip is now included in this repository."

`bin_files/` contains `6502_functional_test.bin`, `.lst`, `65C02_extended_opcodes_test.bin`, `.lst` (the repo has no prebuilt interrupt or decimal binaries: only these four files are listed).

Test mechanism, from the source: "Loop on program counter determines error or successful completion of test." Errors trap with `jmp *` ("failed anyway"); success is also a `jmp *` trap ("jmp * ;test passed, no errors").

Addresses for the committed binary (from `6502_functional_test.lst` of the same commit):

- Image: 65,536 bytes loaded at $0000 ("Wrote binary from address $0000 through $ffff"), i.e. the file is a full 64 KiB image, load at $0000.
- Start: "Program start address is at $0400 (1024)"; first bytes at $0400 are `D8 A2 FF 9A A9 00 8D 00` (CLD, LDX #$FF, TXS, LDA #0, STA ...). Set PC=$0400 to run (no reset vector is used by default: the listing's vectors at $FFFA-$FFFF hold `9d37 a337 ab37`, i.e. NMI trap $379D, RES trap $37A3, IRQ trap $37AB, which are trap loops).
- Success: the listing shows `3469 : 4c6934 > jmp * ;test passed, no errors`. A run succeeds when PC stays at **$3469**. Any other PC that loops on itself is a failure; the line number of the failing check is found by looking the PC up in the `.lst`.
- Configuration in the committed `.lst` header: zero page start "$50 (80) consecutive Bytes", data segment "$6A (106) consecutive Bytes", "code_segment memory start address, 13kB". (In the current `.a65` source the values read `zero_page = $a`, `data_segment = $200`, `code_segment = $400`, `load_data_direct = 1`, `disable_selfmod = 0`, `report = 0`, `ram_top = -1`, `disable_decimal = 0`.)

## Caveat (UNCONFIRMED)

The `.a65` source (2020) and the committed `.bin`/`.lst` (2017) differ in some constants (zero page $0A vs $50 region; data segment sizes), so the binary and listing must be used together, and the success address $3469 applies to that binary. Rebuilding with `as65` would give a different image whose success address must be re-read from its new listing. Whether the 2020 change (shift zero flag fix) alters the success address is not confirmed.

## Build notes (from the source header)

- Assembler: AS65 (`as65_142.zip` in the repo). Source says the assembler is configured by constants at the top (load_data_direct, ram_top, disable_selfmod, report, disable_decimal) and "Detailed information about how to configure, assemble and run the tests is included in each source file."
- `report = 1` includes `report.i65` as an I/O channel (adds 3.5 kB) instead of self trap loops.
- Self-modification test can be disabled with `disable_selfmod = 1` for ROM targets; `ram_top` bounds the RAM test.
