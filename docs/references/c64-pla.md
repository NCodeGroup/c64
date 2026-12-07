# The C64 PLA (906114-01 / 82S100): inputs, outputs, product terms

## Source

- Title: "The C64 PLA Dissected", Thomas 'skoe' Giesel, **Revision 1.1, December 24, 2012** (revision 1.0 initial; 1.1 minor review changes). PDF copy: <https://mirrors.nic.funet.fi/pub/cbm/documents/chipdata/c64_pla_dissected_r1.1_a4ds.pdf> (2.9 MB, fetched 2026-12-06). Official page per the document: <http://skoe.de/docs/c64-dissected/pla/> (not re-fetched).
- Licence (verbatim): "The text and all figures are licenced under Creative Commons Attribution-ShareAlike 3.0 Unported (CC BY-SA 3.0)." The realPLA design files are also CC licensed. The PLA logic is "based on the JEDEC file by Raymond Jett of arcadecomponents.com" (read from a real C64 PLA).
- Prior work credited: William Levak (The Transactor, 1986), Jens Schoenfeld, Marko Makela, Andreas Boose (1994-95), Mark Smith.

## What the emulator uses it for

The exact bus-decode logic that decides, per access (CPU or VIC), whether RAM, BASIC, KERNAL, CHARROM, I/O, cartridge ROML/ROMH or nothing answers, as a function of LORAM, HIRAM, CHAREN, GAME, EXROM, A15..A12, R/W, BA, AEC, VA14 (CPU read/write view and VIC view, Ultimax, the BA/dummy-read redirect). `c64-memory-map.md` tabulates the result.

## PLA connections (section 2.4; schematic #251138)

Inputs (I0..I15): `#CAS` (I0, from VIC-II); `#LORAM` (I1), `#HIRAM` (I2), `#CHAREN` (I3) from the 6510 port bits 0..2 ("pulled up by R43, R44 and R45"; after reset the CPU sets them to input so they read 1); `#VA14` (I4, from CIA2 via the 74LS258 address multiplexer; "Note that these two video address bits do not appear on the global C64 address bus"); A15..A12 (I5..I8; "pulled up by RP4 during VIC-II cycles when AEC is low"; they are "also evaluated in the PLA in Ultimax mode when AEC is low"); `BA` (I9); `#AEC` (I10; "an inverted version of AEC ... high whenever the VIC-II is going to control the address bus"); `R/#W` (I11, pulled up by R51); `#EXROM`, `#GAME` (I12, I13; pulled up by RP4); `VA13`, `VA12` (I14, I15, from the VIC-II).
Outputs (F0..F7): `#CASRAM` (F0), `#BASIC` (F1), `#KERNAL` (F2), `#CHARROM` (F3), `#GRW` (F4? the document lists #GRW, #IO, #ROML, #ROMH after F3: pin numbers F4..F7 in that order UNCONFIRMED), `#IO`, `#ROML`, `#ROMH`.

BA/dummy read rule (appendix A intro, verbatim): "If write accesses by the CPU address the I/O area during this phase [VIC halting CPU, 3 cycles], the PLA selects the I/O chips accordingly. But to make sure that the (dummy) read cycles in this phase will never accidentally acknowledge an interrupt, the PLA redirects them to RAM. The signals BA and R/#W are used to identify this situation." (Terms p9, p11, p13, p15, p17 require `BA`; p10, p12, p14, p16, p18 are the write terms.)

PLA revisions (2.3): "Very early C64s contain a PLA which was labeled REV2 7E17. This version is said to have a different logic implemented. Unfortunately no binary or JEDEC dump was available ... The next version was REV3 8411 ... The logic in all of them was identical with REV3, so this was the final revision." Chip types: Signetics 82S100, Fairchild 93459, MOS 7700/8700 (906114-01).

## Product terms (verbatim logic from section 2.7; VHDL as printed)

Signal names: `n_x` means #x (active low). `rd` is R/#W high. `n_aec` = #AEC.

```
p0  <= n_loram and n_hiram and a15 and not a14 and a13 and not n_aec and rd and n_game;      -- BASIC $A000-$BFFF
p1  <= n_hiram and a15 and a14 and a13 and not n_aec and rd and n_game;                       -- KERNAL $E000-$FFFF, cart none/8k
p2  <= n_hiram and a15 and a14 and a13 and not n_aec and rd and not n_exrom and not n_game;   -- KERNAL, cart 16k
p3  <= n_hiram  and not n_charen and a15 and a14 and not a13 and a12 and not n_aec and rd and n_game;               -- CHARROM $D000-$DFFF
p4  <= n_loram  and not n_charen and a15 and a14 and not a13 and a12 and not n_aec and rd and n_game;
p5  <= n_hiram  and not n_charen and a15 and a14 and not a13 and a12 and not n_aec and rd and not n_exrom and not n_game;
p6  <= n_va14 and not va13 and va12 and n_aec and n_game;                                     -- VIC sees CHARROM at VADDR $1000-$1FFF/$9000-$9FFF
p7  <= n_va14 and not va13 and va12 and n_aec and not n_exrom and not n_game;
p8  <= n_cas and a15 and a14 and not a13 and a12 and not n_aec and not rd;                    -- unused ("same as p31 with CAS inverted")
-- #IO: with d = a15 and a14 and not a13 and a12 and not n_aec
p9  <= n_hiram and n_charen and d and ba and rd and n_game;           p10 <= n_hiram and n_charen and d and not rd and n_game;
p11 <= n_loram and n_charen and d and ba and rd and n_game;           p12 <= n_loram and n_charen and d and not rd and n_game;
p13 <= n_hiram and n_charen and d and ba and rd and not n_exrom and not n_game;   p14 <= n_hiram and n_charen and d and not rd and not n_exrom and not n_game;
p15 <= n_loram and n_charen and d and ba and rd and not n_exrom and not n_game;   p16 <= n_loram and n_charen and d and not rd and not n_exrom and not n_game;
p17 <= d and ba and rd and n_exrom and not n_game;                    p18 <= d and not rd and n_exrom and not n_game;      -- Ultimax I/O
p19 <= n_loram and n_hiram and a15 and not a14 and not a13 and not n_aec and rd and not n_exrom;  -- ROML $8000-$9FFF
p20 <= a15 and not a14 and not a13 and not n_aec and n_exrom and not n_game;                        -- ROML, Ultimax (read or write)
p21 <= n_hiram and a15 and not a14 and a13 and not n_aec and rd and not n_exrom and not n_game;    -- ROMH $A000-$BFFF
p22 <= a15 and a14 and a13 and not n_aec and n_exrom and not n_game;                                -- ROMH $E000-$FFFF Ultimax
p23 <= va13 and va12 and n_aec and n_exrom and not n_game;                                          -- ROMH seen by VIC: VADDR $3000/$7000/$B000/$E000.. Ultimax
p24 <= not a15 and not a14 and a12 and n_exrom and not n_game;      -- Ultimax: hide RAM $1000-$1FFF, $3000-$3FFF
p25 <= not a15 and not a14 and a13 and n_exrom and not n_game;      -- $2000-$3FFF
p26 <= not a15 and a14 and n_exrom and not n_game;                  -- $4000-$7FFF
p27 <= a15 and not a14 and a13 and n_exrom and not n_game;          -- $A000-$BFFF
p28 <= a15 and a14 and not a13 and not a12 and n_exrom and not n_game;   -- $C000-$CFFF
p29 <= not n_cas;   -- unused         p30 <= n_cas;   -- forwards #CAS: #CASRAM high when #CAS high
p31 <= not n_cas and a15 and a14 and not a13 and a12 and not n_aec and not rd;   -- #GRW (colour RAM write pulse)
```
(The extracted text of p17's header lines was interleaved with the comment; the equation above is reconstructed as the document intends, consistent with p18: UNCONFIRMED against the PDF page 13.)

Sum terms (verbatim):
```
n_casram  <= p0 or p1 or p2 or p3 or p4 or p5 or p6 or p7 or p9 or p10 or p11 or p12 or p13 or p14 or p15 or p16 or p17 or p18
             or p19 or p20 or p21 or p22 or p23 or p24 or p25 or p26 or p27 or p28 or p30;
n_basic   <= not p0;                    n_kernal <= not (p1 or p2);       n_charrom <= not (p3 or p4 or p5 or p6 or p7);
n_grw     <= not p31;                   n_io     <= not (p9 or p10 or p11 or p12 or p13 or p14 or p15 or p16 or p17 or p18);
n_roml    <= not (p19 or p20);          n_romh   <= not (p21 or p22 or p23);
```
"#CASRAM ... Whenever a memory access has to address a different chip or port than the internal DRAM, the PLA disables the #CASRAM output, i.e. it remains high." When #CASRAM stays high, "the DRAM access is rendered ineffective, or more precisely it turns to a RAS-only refresh cycle."

Notes from the text: the Ultimax configuration "hides most of the DRAM permanently to emulate the 4 KiByte contained in an original Commodore MAX Machine" (terms p24-p28; RAM stays visible only at $0000-$0FFF and $D000-$DFFF is I/O); CHAREN does not appear in the Ultimax I/O terms (p17, p18); "p8 ... unused", "p29 unused".

## What the product terms imply (self-derived; cross-checked against Appendix A text)

I evaluated the equations above programmatically for every (LORAM, HIRAM, GAME, EXROM, CHAREN) with AEC low, BA high, R/W = 1 and for the VIC view; results are in `c64-memory-map.md` and agree with the prose of Appendix A ("$01 = #$37": BASIC, I/O, KERNAL; "LHGX = 1000: ... I/O is visible ... #CHAREN = 0 can be used to hide the I/O space, but it does not bank in CHARROM"; "LHGX = 001x or 00x0: everything banked out"; Ultimax: "Only 4k RAM, ROML, I/O and ROMH are visible to the CPU. ROMH is mapped to $E000"; "$01 does not change the memory configuration in this mode").

Hardware section highlights (not needed for logic): timing/electrical requirements for #CASRAM (section 3.3), PLA package pin assignment (DIP-28: I0-I15, F0-F7, #CE pin 19), realPLA replacement design (chapter 5): UNCONFIRMED details not extracted here.

## Open items

- The appendix memory-map tables were mangled in text extraction; the derived tables in `c64-memory-map.md` are from the equations, not copied.
- Output pin names F4..F7 mapping: UNCONFIRMED.
- Timing/propagation behaviour of the PLA (relevant only to analog hardware): not summarised.
