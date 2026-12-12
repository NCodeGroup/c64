# NMOS 6510 Unintended Opcodes ("No More Secrets")

## Source

- Title: "NMOS 6510 Unintended Opcodes - no more secrets", by groepaz/solution (text: Groepaz, VICE Team; help: Fungus, Mac Bacon, Quiss).
- Version fetched: **v0.98, 24/12/23** (CSDb release id 238036, "No More Secrets V0.98 by The Solution (2023)", released 24 December 2023).
  PDF: <https://csdb.dk/getinternalfile.php/251859/NoMoreSecrets-NMOS6510UnintendedOpcodes-20232412.pdf>; release page <https://csdb.dk/release/?id=238036>.
  (Earlier copy v0.96 of 24/12/21 is mirrored at cpcwiki.eu; not used.)
- Licence (verbatim): "This documentation is free as in free beer. All rights reversed." Copyright line: "(w) 2013-2023 groepaz/solution". No formal open licence: UNCONFIRMED beyond that statement; quote briefly.
- Companion: 64doc (see `6510-cpu.md`) for bus-cycle tables; every illegal opcode uses the same addressing-mode cycle patterns as its legal sibling.

## What the emulator uses it for

Implementing all 256 opcodes of the NMOS 6510 including the 12 JAMs, the "stable" unintended opcodes (needed by demos/games and by the Lorenz / VICE test suites), and the unstable ones whose behaviour must be a documented, deterministic policy (magic constant, RDY dependence). Scope per the document: "the rest of this document refers specifically to the MOS6510 (and the CSG8500) in the Commodore 64, and to the CSG8502 found in the Commodore 128."

## Overview table (as printed, "Unintended Opcodes: Overview")

Flags column: o = affected. Opcode bytes per addressing mode (imp/imm/zp/zpx/zpy/izx=(zp,x)/izy=(zp),y/abs/abx/aby):

| Op | Opcodes | Function |
|---|---|---|
| SLO | $07 zp, $17 zpx, $03 izx, $13 izy, $0F abs, $1F abx, $1B aby | {addr} = {addr}*2; A = A or {addr} (N Z C) |
| RLA | $27 $37 $23 $33 $2F $3F $3B | {addr} = rol {addr}; A = A and {addr} (N Z C) |
| SRE | $47 $57 $43 $53 $4F $5F $5B | {addr} = {addr}/2; A = A eor {addr} (N Z C) |
| RRA | $67 $77 $63 $73 $6F $7F $7B | {addr} = ror {addr}; A = A adc {addr} (N V Z C) |
| SAX | $87 zp, $97 zpy, $83 izx, $8F abs | {addr} = A & X (no flags) |
| LAX | $A7 zp, $B7 zpy, $A3 izx, $B3 izy, $AF abs, $BF aby | A,X = {addr} (N Z) |
| DCP | $C7 $D7 $C3 $D3 $CF $DF $DB | {addr} = {addr}-1; A cmp {addr} (N Z C) |
| ISC | $E7 $F7 $E3 $F3 $EF $FF $FB | {addr} = {addr}+1; A = A - {addr} (N V Z C) |
| ANC | $0B and $2B (imm) | A = A & #imm; C = bit 7 of result |
| ALR | $4B imm | A = (A & #imm) / 2 |
| ARR | $6B imm | A = (A & #imm) rotated right (odd flags) |
| SBX | $CB imm | X = (A & X) - #imm |
| SBC | $EB imm | A = A - #imm (same as $E9) |
| SHA | $93 izy, $9F aby | {addr} = A & X & {H+1} |
| SHY | $9C abx | {addr} = Y & {H+1} |
| SHX | $9E aby | {addr} = X & {H+1} |
| TAS | $9B aby | SP = A & X; {addr} = SP & {H+1} |
| LAS | $BB aby | A,X,SP = {addr} & SP |
| LAX #imm | $AB | A,X = (A or CONST) & #imm |
| ANE | $8B imm | A = (A or CONST) & X & #imm |

NOPs (no effect; "NOP zp and NOP zp,x actually perform a read operation", abs,x NOPs take 5 cycles on page cross, "opcode $0C uses the absolute addressing mode"):
imp: $1A $3A $5A $7A $DA $FA; imm: $80 $82 $C2 $E2 $89; zp: $04 $44 $64; zpx: $14 $34 $54 $74 $D4 $F4; abs: $0C; abx: $1C $3C $5C $7C $DC $FC.

JAM (KIL/HLT): $02 $12 $22 $32 $42 $52 $62 $72 $92 $B2 $D2 $F2. "When one of these opcodes is executed, the byte following the opcode will be fetched, data- and address bus will be set to $ff (all 1s) and program execution ceases. No hardware interrupts will execute either. Only a reset will restart execution. ... No registers or flags affected."

(Tables in the PDF extract are partly garbled; the opcode byte lists above were cross-checked with the "Opcode Matrix" text where it was legible. Mark any opcode not in this list as UNCONFIRMED.)

Matrix remarks (verbatim): "In blocks A, B and C all unused instructions turn into NOPs (except for the JAMs) with the expected addressing modes. The only exceptions from this are opcodes 9C and 9E, which appear to be 'non working' STY abs,x and STX abs,y respectively." "NOP #imm in block B is 'STA #imm'."

## Cycle counts

- RMW combos (SLO RLA SRE RRA DCP ISC): zp 5, zp,x 6, (zp,x) 8, (zp),y 8, abs 6, abs,x 7, abs,y 7 (confirmed in the NMS Size/Cycles columns for RLA, SRE, RRA; same for the rest). Bus pattern is the 64doc RMW table: read, write old value back, write new value.
- LAX: zp 3, zp,y 4, (zp,x) 6, (zp),y 5(+1), abs 4, abs,y 4(+1) (read pattern; page-cross +1).
- SAX: zp 3, zp,y 4, (zp,x) 6, abs 4 (write pattern; derived from 64doc write tables; the NMS cycle column was garbled in the extract: UNCONFIRMED).
- SHA (zp),y 6, SHA abs,y 5 (confirmed). SHX abs,y / SHY abs,x / TAS abs,y 5 (write-abs-indexed pattern; "Cycle N = 4" in the table below is the cycle in which the high-byte AND happens). Immediate ones 2 cycles. LAS abs,y 4(+1): UNCONFIRMED.

## Stable opcode behaviours worth quoting

- SLO: "The leftmost bit is shifted into the carry flag. N and Z are set after the ORA."
- RLA: "Carry is shifted in as LSB and bit 7 is shifted into Carry. N and Z are set according to the AND".
- SRE: "LSB is shifted into the carry flag. N and Z are set after the EOR".
- RRA: "LSB is shifted into the carry flag and carry flag is shifted into bit 7 by the ROR, then all flags are set according to the ADC". Inherits decimal-mode ADC behaviour.
- DCP: "N / Z / C are set according to the compare, after the decrement". ISC: "C is affecting the SBC, and SBC sets N / V / Z / C as expected"; inherits decimal SBC.
- ANC: "works basically identically to AND #imm, except that the Carry flag is set to the same state that the Negative flag is set to."
- ALR: "Bit 1 (after the AND) is shifted into the carry flag [sic: the LSB of the AND result]. N and Z are set after the shift." (Quote as printed; implement as AND then LSR A.)
- ARR (binary mode): "The resulting carry is however not influenced by the LSB as expected from a normal rotate. The Carry will be equal to the state of bit 7 before (or bit 6 after) the rotate, the state of the overflow-flag depends on whether the rotate changes bit 6." Also: "the V-Flag is set according to (A and #{imm}) + #{imm}, bit 0 does NOT go into carry, but bit 7 is exchanged with the carry." See the document's table "Input before ROR / Carry / Overflow / Output" (section ARR, p.32). Cross-check with the test code `Lorenz-2.15/arrb.prg`.
- SBX: "ANDs the contents of the A and X registers (leaving the contents of A intact), subtracts an immediate value, and then stores the result in X. ... not affected by the state of the Carry flag, though it does affect the Carry flag. It does not affect the Overflow flag. (Flags are set like with CMP, not SBC). N and Z are set according to the value ending up in X ... it doesn't respect the decimal mode".
- SBC $EB: "Same as the regular SBC."
- LAS: "stores {addr} & SP into A, X and SP"; "N and Z are set as expected by a load instruction". Equivalent: TSX TXA AND addr,y TAX TXS.
- SAX: "AND the contents of the A and X registers (without changing the contents of either register) and stores the result in memory." No flags.

## Unstable opcodes (document section "Unstable Opcodes")

"Out of all opcodes, just seven fall into the so called 'unstable' category ... Only two of those seven opcodes are actually unstable in the sense that they may produce a truly unpredictable result. The other five ... produce predictable results."

### 'unstable address high byte' group: SHA ($93, $9F), TAS ($9B), SHY ($9C), SHX ($9E)

"None of these opcodes affect the accumulator, the X register, the Y register, or the processor status register." Two instabilities:
1. "If the target address crosses a page boundary because of indexing, the instruction may not store at the intended address. Instead the high byte of the target address will get incremented as expected, and then ANDed with the value stored."
2. "Sometimes the actual value is stored in memory and the AND with <addrhi+1> part drops off (ex. SHY becomes true STY). This happens when the RDY line is used to stop the CPU (pulled low), i.e. either a 'bad line' or sprite DMA starts in the second last cycle of the instruction."

Document table (value stored / high byte of address written):

| Opcode | SHA (zp),y $93 | TAS abs,y $9B | SHY abs,x $9C | SHX abs,y $9E | SHA abs,y $9F |
|---|---|---|---|---|---|
| Value | A & X | A & X | Y | X | A & X |
| Cycle N (DMA relevant) | 5 | 4 | 4 | 4 | 4 |

- Page not crossed: address high byte = {H}; value written = Value & {H+1} (no DMA in cycle N), plain Value (DMA in cycle N).
- Page crossed: address high byte written to = {H+1} & Value in both DMA cases; value written = Value & {H+1} (no DMA) or Value (DMA in cycle N).
Written as in the extracted table; verify against the PDF page 48 when implementing.
- TAS: "ANDs the contents of the A and X registers ... and transfers the result to the stack pointer. It then ANDs that result with the contents of the high byte of the target address of the operand +1 and stores that final result in memory." SHA/SHX/SHY analogues.
- Explanation quoted from the document: STA abs,x "contains a fix-up which makes it always take 5 cycles"; the "guys at MOS forgot ... to make them detect STX ABY (which becomes SHX) and a few others, they are missing that fix-up so this results in a collision between the value and high address byte computation."

### 'Magic Constant' group: ANE ($8B), LAX #imm ($AB) -- "the only ones that can be considered truly unstable"

- ANE: A = (A | CONST) & X & #imm. N and Z set "according to the value of the accumulator [result]". (Document wording: "N and Z are set according to the value of the accumulator before the instruction executed" appears in the extract; UNCONFIRMED which is right: check Lorenz `aneb`.)
- LAX #imm: A,X = (A | CONST) & #imm.
- "CONST is chip- and/or temperature dependent (common values may be $ee, $00, $ff ...)." "Bit 0 and Bit 4 are 'weaker' than the other bits, and may drop to 0 in the first cycle of DMA when RDY goes low."
- "Do not use ANE with any immediate value other than 0, or when the accumulator value is $ff (both take the magic constant out of the equation)!"
- Real-world code using ANE: Ocean/Imagine tape loader (stable use), Mastertronic "burner" loader ("the high nibble of the 'magic constant' must be $4, $5, $E or $F and bit 0 must be 1 ... $EF does [work]"), Turrican 3 (expects $EF, works with $EE).
- The document gives no single mandatory value. The project's values are in [ADR-1021](../decisions/1021-the-ane-and-lxa-magic-constants-are-ef-in-the-product-and-ee-under-test.md) and [ADR-1028](../decisions/1028-lxas-magic-constant-is-ee-in-the-product.md): `$EF` for ANE and `$EE` for LXA in the product, and `$EE` for both under test, kept as `MAGIC` in [opcodes.ts](../lookups/opcodes.ts). The document sections "Emulation" under ANE and LAX #imm contain suggested implementations (not read in full here).

## Unintended memory accesses (dummy fetches/writes)

Document sections "Dummy fetches" and "Dummy writes" list the extra bus accesses per instruction class (same content as 64doc tables in `6510-cpu.md`). Highlights: RMW writes old value first ("probably the most popular usage of the dummy writes" is acknowledging VIC `$D019` with `INC/LSR $D019`); indexed read reads wrong page first; branches dummy-read PC+2 (and PC+2+offset with old high byte on page cross); stack ops dummy-read PC+1.

## Bugs and quirks

- "Interrupts do not affect Flags": a hardware interrupt pushes P but does not set up the decimal flag (D is not cleared by IRQ/NMI/BRK on NMOS).
- "The Break Flag is always set ... The reason for this is, that the B flag doesn't actually exist in the CPU - it's just the current state of the internal interrupt line ... any hardware interrupt (IRQ or NMI) pushes the B flag as 0, while any CPU instruction (BRK or PHP) pushes the B flag as 1."
- Zero-page index wrap and `JMP ($xxFF)` page-wrap: as in 64doc.

## Unintended decimal mode (summary)

- ADC decimal: pseudocode as in 64doc: N and V computed after low-nibble fixup, before high-nibble fixup; Z from the binary sum; C after fixup. "Z flag is not affected by decimal mode, it will be set if the binary operation would become zero, regardless of the BCD result."
- SBC decimal: "The only difference in SBC's operation in decimal mode from binary mode is the result-fixup." "The N and V flags are not affected by decimal mode." Z as binary, C as binary. "$00 - $01 = $99, and the carry is clear."
- ARR decimal (pseudocode in the document): `tmp = A & imm; tmp2 = (tmp | (C<<8)) >> 1; N = C; Z = (tmp2==0); V = ((tmp2 ^ tmp) & 0x40) >> 6;` low nibble fixup `if (((tmp & 0xf) + (tmp & 0x1)) > 0x5) tmp2 = (tmp2 & 0xf0) | ((tmp2 + 0x6) & 0xf);` high nibble `if (((tmp & 0xf0) + (tmp & 0x10)) > 0x50) { tmp2 = (tmp2 & 0x0f) | ((tmp2 + 0x60) & 0xf0); C = 1; } else C = 0; A = tmp2`.
- ISC and RRA "inherit" SBC/ADC decimal behaviour (ISC: INC then SBC; RRA: ROR then ADC).
- Test programs referenced: VICE `testprogs/CPU/decimalmode/*`, Lorenz-2.15 suite (`https://sourceforge.net/p/vice-emu/code/HEAD/tree/testprogs/`).

## Open items

- Per-opcode cycle columns for SAX/LAS/SHX/SHY/TAS/ANC/ALR/ARR/SBX/NOPs: derive from addressing-mode patterns; UNCONFIRMED against the PDF's garbled columns.
- Exact N/Z source for ANE/LAX #imm: UNCONFIRMED (see above).
