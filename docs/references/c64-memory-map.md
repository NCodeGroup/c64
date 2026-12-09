# C64 memory map and banking (CPU view, VIC view, GAME/EXROM, I/O area)

## Sources (fetched 2026-12-06)

1. **"The C64 PLA Dissected"** r1.1 (2012-12-24, CC BY-SA 3.0): equations; see `c64-pla.md`. The CPU/VIC tables below are *derived from those equations* by a small evaluation script and cross-checked with the prose of its Appendix A (the PDF's table layout was lost in text extraction).
2. **64doc "Memory Management"** (West/Makela, 1994-06-03), <https://ftp.funet.fi/pub/cbm/documents/chipdata/64doc>: ASCII memory-config table (based on the Programmer's Reference Guide pp. 263-267 "with some errors and inaccuracies corrected").
3. **Sheldon Leemon, *Mapping the Commodore 64*** (COMPUTE! Publications, 1984; "Copyright 1984, COMPUTE! Publications, Inc. All rights reserved"), OCR full text at <https://archive.org/details/Compute_s_Mapping_the_Commodore_64> (fetched `..._djvu.txt`). In copyright: quote briefly only. The OCR text has errors (e.g. "$AOOO"). Known to contain errors; two discrepancies with the sources above are noted below.
4. Bauer VIC article section 2.4 (see `vic-ii-bauer.md`).

## What the emulator uses it for

Building the CPU's 64 KB read/write page tables from `$01`/`$00` and the cartridge lines, the VIC's 4x16 KB view with Char ROM at `$1000-$1FFF`, and I/O-area decoding and mirroring.

## Control inputs

- Bits P0 (LORAM), P1 (HIRAM), P2 (CHAREN) of the 6510 port at `$01` (see `6510-processor-port.md`; default `$37`, DDR `$2F`); `#GAME`, `#EXROM` from the cartridge port ("Each line has a pull-up resistor, so the lines are '1' by default" 64doc).
- 64doc's naming of configurations: four-digit binary titles are "-LORAM, -HIRAM, -GAME and -EXROM"; the PLA document calls the same quartet "LHGX". Both treat the level (1 = high) of the signal, so `$01 = $37` with no cartridge is `LHGX = 1111`.
- CHAREN: "CHAREN only chooses between I/O and the character generator ROM" (code198x summary of the Programmer's Reference Guide, <https://code198x.com/vault/hardware/6510/>, secondary; the PLA equations agree): with LORAM=HIRAM=0 (RAM everywhere) CHAREN has no effect.

## CPU read view (derived from PLA equations; AEC low, BA high, R/W=1)

Rows are LHGX = LORAM HIRAM GAME EXROM; columns are the 4 KB pages. `-` = nothing mapped ("floating data bus"). In Ultimax (`xx01`: GAME=0, EXROM=1) LORAM/HIRAM have no effect (rows 1001, 0001, 0101, 1101 are identical).

CHAREN = 1:
```
LHGX $0 $1 $2 $3 $4 $5 $6 $7 $8 $9 $A $B $C $D $E $F
1111 ram ram ram ram ram ram ram ram ram ram BASIC BASIC ram I/O KERNAL KERNAL
1110 ram ram ram ram ram ram ram ram ROML ROML BASIC BASIC ram I/O KERNAL KERNAL
1101 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
1100 ram ram ram ram ram ram ram ram ROML ROML ROMH ROMH ram I/O KERNAL KERNAL
1011 ram ram ram ram ram ram ram ram ram ram ram ram ram I/O ram ram
1010 ram ram ram ram ram ram ram ram ram ram ram ram ram I/O ram ram
1001 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
1000 ram ram ram ram ram ram ram ram ram ram ram ram ram I/O ram ram
0111 ram ram ram ram ram ram ram ram ram ram ram ram ram I/O KERNAL KERNAL
0110 ram ram ram ram ram ram ram ram ram ram ram ram ram I/O KERNAL KERNAL
0101 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
0100 ram ram ram ram ram ram ram ram ram ram ROMH ROMH ram I/O KERNAL KERNAL
0011 ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram
0010 ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram
0001 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
0000 ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram
```

CHAREN = 0:
```
LHGX $0 $1 $2 $3 $4 $5 $6 $7 $8 $9 $A $B $C $D $E $F
1111 ram ram ram ram ram ram ram ram ram ram BASIC BASIC ram CHARROM KERNAL KERNAL
1110 ram ram ram ram ram ram ram ram ROML ROML BASIC BASIC ram CHARROM KERNAL KERNAL
1101 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
1100 ram ram ram ram ram ram ram ram ROML ROML ROMH ROMH ram CHARROM KERNAL KERNAL
1011 ram ram ram ram ram ram ram ram ram ram ram ram ram CHARROM ram ram
1010 ram ram ram ram ram ram ram ram ram ram ram ram ram CHARROM ram ram
1001 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
1000 ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram
0111 ram ram ram ram ram ram ram ram ram ram ram ram ram CHARROM KERNAL KERNAL
0110 ram ram ram ram ram ram ram ram ram ram ram ram ram CHARROM KERNAL KERNAL
0101 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
0100 ram ram ram ram ram ram ram ram ram ram ROMH ROMH ram CHARROM KERNAL KERNAL
0011 ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram
0010 ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram
0001 ram - - - - - - - ROML ROML - - - I/O ROMH ROMH
0000 ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram ram
```

Check against Appendix A text: `LHGX = 1111` is "$01 = #$37 ... BASIC, I/O and KERNAL are visible. With #CHAREN = 0 ($01 = #$33), CHARROM (read) and RAM (write) are mapped instead of I/O." `011x`: BASIC banked out ($36), 8K cart also out. `1000`: "I/O is visible ... #CHAREN = 0 can be used to hide the I/O space, but it does not bank in CHARROM." `101x`: BASIC and KERNAL out, I/O visible (CHARROM with CHAREN=0). `001x` / `00x0`: "everything banked out ... Only RAM is visible ... #CHAREN has no effect". `1100` (16K cart, $37): ROML $8000-$9FFF, ROMH $A000-$BFFF, I/O, KERNAL. `0100` (16K, $36): ROMH $A000-$BFFF visible, ROML out. `1110` (8K cart, $37): ROML, BASIC, I/O, KERNAL. The page columns are CPU 4 KB pages.

Two notes on the derived rows: (a) in `1101`/`1001`/`0101`/`0001` (Ultimax, LORAM/HIRAM irrelevant) the PLA gives I/O at `$D000` independent of CHAREN, ROML at `$8000-$9FFF`, ROMH at `$E000-$FFFF`, RAM only in `$0000-$0FFF`; (b) the table shows the CPU *read* view with BA high.

## CPU write view (derived; R/W = 0, BA irrelevant)

Writes to BASIC/KERNAL/CHARROM/ROML/ROMH areas go to the RAM underneath ("A write access to a ROM area will change the byte in the RAM lying 'under' the ROM" - Bauer 2.4.1). From the equations: `$D000-$DFFF` write selects I/O whenever the read view shows I/O, and also when CHAREN=1 and (LORAM or HIRAM) is set; with CHAREN=0 the write goes to RAM (that is what CHARROM-on-read means). In `0011`/`0010`/`0000` (no I/O) the write goes to RAM. In Ultimax (`xx01`) writes to `$8000-$9FFF` and `$E000-$FFFF` are "forwarded to the cartridge" (PLA doc: "Write accesses to ROML or ROMH address space are forwarded to the cartridge, they have no effect on usual ROM based cartridges") and `$D000-$DFFF` writes go to I/O; the other holes are unmapped (`-`).

BA-low dummy-read redirect: a CPU *read* in `$D000-$DFFF` while BA is low selects RAM, not I/O (p9/p11/p13/p15/p17 need BA); writes in that phase still reach I/O.

## VIC view (derived; AEC high; VA14/VA15 from CIA2 port A bits 0/1 (inverted))

- Non-Ultimax (`#GAME, #EXROM = 1x or 00`, Appendix A.10): VADDR `$1000-$1FFF` is CHARROM when `#VA14 = 1` (i.e. VIC banks 0 and 2: `$1000-$1FFF`, `$9000-$9FFF` in CPU address terms); otherwise RAM. All other VIC addresses read RAM. This is independent of LORAM/HIRAM/CHAREN (p6/p7 do not use them). Matches Bauer 2.4.2 ("The Char ROM is mapped in at the VIC addresses $1000-$1fff in banks 0 and 2").
- Ultimax (`GAME=0, EXROM=1`): "The VIC sees RAM in `$0000-$2FFF`, ROMH at VADDR `$3000-$3FFF` (term p23 comment: "VADDR $3000..$3FFF, $7000..$7FFF, $B000..$BFFF or $E000..$EFFF", i.e. the same 4 KB slot in every VIC bank); no CHARROM (p6 requires GAME=1)" (derived; Appendix A.11 prints `$0000-$2000 ram, $3000 ROMH`). Address lines A12-A15 are pulled up by RP4 when the VIC has the bus; "an external cartridge can override them (Appendix A.12)".
- Colour RAM: always read by the VIC on the upper 4 data bits, addressed by the lower 10 address bits, in all banks (Bauer 2.4.2).

## 64doc's memory table (for cross-check; same data in older form)

64doc columns (titles = -LORAM -HIRAM -GAME -EXROM): default 1111; 101x; 1000; 011x; 001x / 00x0; 1110; 0100; 1100; Ultimax xx01. It lists $D000-$DFFF as `IO/C` ("I/O or Char ROM depending on CHAREN"), `IO/RAM` for 1000, `RAM` for 00x0/001x, and `I/O` for Ultimax. Its prose: "Even though the memory banking has been implemented with a 82S100 Programmable Logic Array, there is only one control line that seems to behave logically at first sight, the -CHAREN line." The 64doc table is an ASCII drawing; the derived table above supersedes it.

## I/O area `$D000-$DFFF` layout (Bauer 2.4.1, Leemon)

```
$D000-$D3FF VIC-II registers (47 used; "mirrored every 64 bytes in the area $d000-$d3ff" - Bauer)
$D400-$D7FF SID (29 registers; "every 32-byte area in this 1K block is a mirror of every other" - Leemon, "SID Register Images")
$D800-$DBFF Color RAM (1 KB, low 4 bits only; upper 4 bits open "produce 'random' values on reading" - Bauer)
$DC00-$DCFF CIA 1 ("every 16-byte area in this 256-byte block is a mirror of every other" - Leemon)
$DD00-$DDFF CIA 2 (same mirroring)
$DE00-$DEFF I/O 1 (expansion, open)
$DF00-$DFFF I/O 2 (expansion, open)
```
Reads of open areas: "Reading from open addresses fetches the last byte read by the VIC on many C64s" (Bauer; not reproducible on all machines). Leemon: "The missing addresses either consist of images of the hardware registers, or cannot be addressed in this configuration." Color RAM values at `$D800-$DBE7` (1000 bytes used; 40x25).

## Zero page ports

`$00` DDR, `$01` data register: see `6510-processor-port.md`. Reads of `$00/$01` return the CPU port, not RAM; writes also write RAM under them (the RAM byte comes from the VIC's last phi1 read).

## Leemon ("Mapping the Commodore 64") on locations 0 and 1: discrepancies to be aware of

Quoted/paraphrased (copyright, short): "$0 D6510 6510 On-Chip I/O DATA Direction Register ... On the 64, only Bits 0-5 are significant. On power-up, this register is set to 239 ($EF), which indicates that all bits, except for Bit 4 (which senses the cassette switch), are set up for Output." and "$1 R6510 ... Bit 5: Cassette Motor Control. A 1 turns the motor on, a 0 turns it off ... Bits 6-7: Not connected - no function presently defined." These conflict with 64doc ("The default value of the DDR register is $2F ... P5 Cassette motor control (0 = motor spins)"). 64doc's values ($2F, motor on = 0) agree with the 6510 datasheet's role of bit 4 as input and with the C64 service manual per c64os ("motor on when P5 goes low"); treat Leemon's `$EF` and "1 turns the motor on" as errors in the book (the Kernal sets `$2F`; the "$EF" would also set bits 6,7 as outputs): UNCONFIRMED for the power-up DDR before the Kernal runs. Leemon's description of CHAREN: "Selects character ROM or I/O devices. 1=I/O, 0=ROM" agrees with the PLA.

## BASIC's pointers and the keyboard buffer

Read on 2026-12-08: C64-Wiki, "Memory (BASIC)", https://www.c64-wiki.com/wiki/Memory_(BASIC), and "631-640",
https://www.c64-wiki.com/wiki/631-640.

- `$2B`/`$2C`, TXTTAB, is the BASIC program's start, normally `$0801`. `$2D`/`$2E`, VARTAB, is the start of the
  variables: it "is set automatically one byte after the end of program code each time a program is LOADed or a
  line of code entered". `$2F`/`$30`, ARYTAB, and `$31`/`$32`, STREND, bound the arrays, and "RUN also starts with
  releasing variable (and array) values".
- `$0277` to `$0280`, KEYD, is the KERNAL's keyboard buffer: "When a key is pressed, the new character is placed
  in memory at position 631+PEEK(198), then the content of address 198 is incremented", and the KERNAL takes the
  character at 631 first. The page's example puts 13, RETURN, into it.
- A run on 2026-12-08 put a program at `$0801`, VARTAB one past it, `$52 $55 $4E $0D` (R, U, N and RETURN) at
  `$0277` and 4 at `$C6` after READY, on Commodore's ROMs and on the Open ROMs: BASIC ran the program.

## Open items

- Cartridge-port DMA (`#DMA`) and the effect of expansion `#IO1/#IO2` selects: not in these sources.
- The mirrored behaviour of CIA/SID writes in emulation (full-register aliasing) is stated only by Leemon (1984, OCR text): UNCONFIRMED against hardware docs.
- `$01` bits 6-7 and the open data bus: see `6510-processor-port.md`.
