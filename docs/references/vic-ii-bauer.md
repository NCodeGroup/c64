# VIC-II: Christian Bauer, "The MOS 6567/6569 video controller (VIC-II) and its application in the Commodore 64"

## Source

- Author: Christian Bauer. URL: <https://www.cebix.net/VIC-Article.txt> (plain text, 2729 lines). Fetched 2026-12-06.
- Version: revised edition dated **2024-09-29** (revision history: original 1996-08-28; 2000-02-10 typo fixes; 2024-09-16 sections 2.2, 2.3, 3.3, 3.7.2 VMLI, 3.8.1 and 3.14.7 sprite Y expansion, 3.8.2, editorial revision; 2024-09-29 section 3.12 clarifies raster interrupt).
- Licence: none stated in the document (UNCONFIRMED; treat as "all rights reserved, freely readable"; quote briefly, do not copy wholesale). Section numbers below refer to the article; line references are to that text file.
- Based on measurements by Marko Makela, Andreas Boose, Pasi Ojala, Wolfgang Lorenz and Bauer. Bibliography includes M. Makela's "The memory accesses of the MOS 6569 VIC-II and MOS 8566 VIC-IIe" (1994-07-15), mirrored at <https://ist.uwaterloo.ca/~schepers/MJK/ascii/vic2-pal.txt> (not summarised here).

## What the emulator uses it for

The reference for a cycle-exact VIC-II: per-cycle bus accesses (c/g/p/s/r/i), BA/AEC stalling of the CPU, badline logic (VC/VCBASE/RC/VMLI), sprite DMA state (MC/MCBASE, DMA on/off, display on/off, Y-expansion flip-flop), border flip-flops, collision registers, light pen, raster IRQ.

## 3.2 Register map (47 registers, `$D000`-`$D02E`; repeated every 64 bytes in `$D000-$D3FF`)

"The VIC has 47 read/write registers". Table (verbatim row layout abbreviated):

| Reg | Addr | Bits 7..0 | Function |
|---|---|---|---|
| 0,2,..,14 | $D000,$D002,..,$D00E | M0X..M7X | X coordinate sprite n (low 8 bits) |
| 1,3,..,15 | $D001,..,$D00F | M0Y..M7Y | Y coordinate sprite n |
| 16 | $D010 | M7X8..M0X8 | MSBs of sprite X coordinates |
| 17 | $D011 | RST8 ECM BMM DEN RSEL YSCROLL(2..0) | Control register 1 (bit7 = bit 8 of RASTER) |
| 18 | $D012 | RASTER | Raster counter (write: compare value for raster IRQ) |
| 19 | $D013 | LPX | Light pen X |
| 20 | $D014 | LPY | Light pen Y |
| 21 | $D015 | M7E..M0E | Sprite enabled |
| 22 | $D016 | - - RES MCM CSEL XSCROLL(2..0) | Control register 2 |
| 23 | $D017 | M7YE..M0YE | Sprite Y expansion |
| 24 | $D018 | VM13 VM12 VM11 VM10 CB13 CB12 CB11 - | Memory pointers |
| 25 | $D019 | IRQ - - - ILP IMMC IMBC IRST | Interrupt register (latch) |
| 26 | $D01A | - - - - ELP EMMC EMBC ERST | Interrupt enabled |
| 27 | $D01B | M7DP..M0DP | Sprite data priority |
| 28 | $D01C | M7MC..M0MC | Sprite multicolor |
| 29 | $D01D | M7XE..M0XE | Sprite X expansion |
| 30 | $D01E | M7M..M0M | Sprite-sprite collision |
| 31 | $D01F | M7D..M0D | Sprite-data collision |
| 32 | $D020 | - - - - EC(3..0) | Border color |
| 33-36 | $D021-$D024 | B0C..B3C | Background colors 0-3 |
| 37,38 | $D025,$D026 | MM0, MM1 | Sprite multicolors 0,1 |
| 39-46 | $D027-$D02E | M0C..M7C | Sprite colors |

Notes (verbatim): "The bits marked with '-' are not connected and yield '1' on reading." "The unused addresses $d02f-$d03f yield $ff on reading, a write access is ignored." "The registers $d01e and $d01f cannot be written and are automatically cleared on reading." "The RES bit (bit 5) of register $d016 has no known function on the VIC types 6567/6569." "Bit 7 in register $d011 (RST8) is bit 8 of register $d012. Together they are called 'RASTER'. A write access to these bits sets the comparison line for the raster interrupt."

Colour palette (3.3): 0 black, 1 white, 2 red, 3 cyan, 4 pink, 5 green, 6 blue, 7 yellow, 8 orange, 9 brown, 10 light red, 11 dark gray, 12 medium gray, 13 light green, 14 light blue, 15 light gray. "Older revisions (6569R1) produced five distinct levels [of luminance], while newer version increased this to nine levels." Pepto palette reference [8]: <https://www.pepto.de/projects/colorvic/> (not fetched).

## 3.4 Display geometry (verbatim tables)

```
          | Video  | # of  | Visible | Cycles/ |  Visible
   Type   | system | lines |  lines  |  line   | pixels/line
 ---------+--------+-------+---------+---------+------------
 6567R56A | NTSC-M |  262  |   234   |   64    |    411
  6567R8  | NTSC-M |  263  |   235   |   65    |    418
   6569   |  PAL-B |  312  |   284   |   63    |    403

          | First  |  Last  |              |   First    |   Last
          | vblank | vblank | First X coo. |  visible   |  visible
   Type   |  line  |  line  |  of a line   |   X coo.   |   X coo.
 ---------+--------+--------+--------------+------------+-----------
 6567R56A |   13   |   40   |  412 ($19c)  | 488 ($1e8) | 388 ($184)
  6567R8  |   13   |   40   |  412 ($19c)  | 489 ($1e9) | 396 ($18c)
   6569   |  300   |   15   |  404 ($194)  | 480 ($1e0) | 380 ($17c)
```
"8 pixels make one clock cycle". X coordinates "run up to $1ff (only $1f7 on the 6569) within a line". Raster IRQ defines the line start: "the beginning of a raster line [is] the negative edge of IRQ ... (this is also the moment in which the RASTER register is incremented). Raster line 0 is, however, an exception: In this line, IRQ and incrementing (resp. resetting) of RASTER are performed one cycle later than in the other lines."

Display window:
```
 RSEL|  Display window height   | First line  | Last line
   0 | 24 text lines/192 pixels |   55 ($37)  | 246 ($f6)
   1 | 25 text lines/200 pixels |   51 ($33)  | 250 ($fa)
 CSEL|   Display window width   | First X coo. | Last X coo.
   0 | 38 characters/304 pixels |   31 ($1f)   |  334 ($14e)
   1 | 40 characters/320 pixels |   24 ($18)   |  343 ($157)
```
XSCROLL/YSCROLL: "To align the graphics with the window, X/YSCROLL have to be set to 0 and 3 for 25 lines/40 columns, and to 7 each for 24 lines/38 columns."

## 3.5 Bad Lines

"A Bad Line Condition is given at any arbitrary clock cycle if, at the negative edge of phi0 at the beginning of the cycle, RASTER >= $30 and RASTER <= $f7 and the lower three bits of RASTER are equal to YSCROLL, and if the DEN bit was set during an arbitrary cycle of raster line $30." "You can produce or cancel a Bad Line Condition multiple times within an arbitrary raster line in the range of $30-$f7 by modifying YSCROLL." Bad lines "stun" the CPU "for 40-43 cycles".

## 2.4.3 / 3.6 Bus sharing, BA, AEC

"The VIC accesses in the first phase (phi2 low), the processor in the second phase (phi2 high). The AEC signal closely follows phi2." For c-accesses "it needs 40 additional cycles, in the second case it needs 2 cycles per sprite. BA will then go low 3 cycles before the VIC takes over the bus completely (3 cycles is the maximum number of successive write accesses of the 6510). After 3 cycles, AEC stays low during the second clock phase so that the VIC can output its addresses." CPU accesses during those 3 cycles ("X" in diagrams): "Processor may do write accesses, stops on first read (BA is low and so is RDY)".

Access types: c-access (video matrix + Color RAM, 12 bit), g-access (8 bit), p-access (sprite pointer), s-access (sprite data), refresh (5 reads/line), idle (read of `$3fff`, result discarded).

Idle/display state: "In idle state, only g-accesses occur. The access is always to address $3fff ($39ff when the ECM bit in register $d016 [sic, d011] is set)." (The article says $d016; ECM is bit 6 of $d011 per the register table: use $d011. Article inconsistency, noted.)

## 3.6.3 Raster line timing diagrams (verbatim from article)

Legend: `c` video matrix/Color RAM, `g` char gen/bitmap, `0-7` sprite pointer p-access, `s` sprite data, `r` refresh, `i` idle, `x` CPU access, `X` "Processor may do write accesses, stops on first read". "The line starts with cycle 1 and consists of 63 cycles on the 6569, 64 cycles on the 6567R56A, and 65 cycles on the 6567R8." Each cycle is two characters (phi1 then phi2); the first column is the last cycle of the previous line.

```
6569, Bad Line, no sprites:

Cycl-# 6                   1 1 1 1 1 1 1 1 1 1 2 2 2 2 2 2 2 2 2 2 3 3 3 3 3 3 3 3 3 3 4 4 4 4 4 4 4 4 4 4 5 5 5 5 5 5 5 5 5 5 6 6 6 6
       3 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 1
       __
   IRQ   ________________________________________________________________________________________________________________________________
       ________________________                                                                                      ____________________
    BA                         ______________________________________________________________________________________
        _ _ _ _ _ _ _ _ _ _ _ _ _ _ _                                                                                 _ _ _ _ _ _ _ _ _ _
   AEC _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _________________________________________________________________________________ _ _ _ _ _ _ _ _ _

   VIC i 3 i 4 i 5 i 6 i 7 i r r r r rcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcgcg i i 0 i 1 i 2 i 3
  6510  x x x x x x x x x x x x X X X                                                                                 x x x x x x x x x x

6569, no Bad Line, no sprites (shortened):

Cycl-# 6                   1 1 1 1 1 1 1 1 1 1 |5 5 5 5 5 5 5 6 6 6 6
       3 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 |3 4 5 6 7 8 9 0 1 2 3 1
   VIC i 3 i 4 i 5 i 6 i 7 i r r r r r g g g g |g g g i i 0 i 1 i 2 i 3
  6510  x x x x x x x x x x x x x x x x x x x x| x x x x x x x x x x x x

6567R56A, Bad Line, sprites 5-7 active in this line, sprite 0 in the next line (shortened):

Cycl-# 6                   1 1 1 1 1 1 1 1 1 1 |5 5 5 5 5 5 5 6 6 6 6 6
       4 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 |3 4 5 6 7 8 9 0 1 2 3 4 1
       ____                  __                |    __          __________
    BA     __________________  ________________|____  __________
   VIC i 3 i 4 i 5sss6sss7sssr r r r rcgcgcgcgc|gcgcg i i i 0sss1 i 2 i 3
  6510  x x X X X             x X X X          |     x X X X     x x x x x

6567R8, no Bad Line, sprites 2-7 active in this line, sprites 0-4 in the next line (shortened):

Cycl-# 6                   1 1 1 1 1 1 1 1 1 1 |5 5 5 5 5 5 5 6 6 6 6 6 6
       5 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 |3 4 5 6 7 8 9 0 1 2 3 4 5 1
                             __________________|________
    BA ______________________                  |        ____________________
   VIC ss3sss4sss5sss6sss7sssr r r r r g g g g |g g g i i i i 0sss1sss2sss3s
  6510                        x x x x x x x x x| x x x x X X X
```
(The `|` marks where the middle of the line is elided. IRQ/AEC/Graph./X-coo. rows omitted here for brevity: they are in the article, lines 1011-1100.)

My decoding of the 6569 Bad-Line row (pairs of characters per cycle starting at cycle 63 of the previous line), UNCONFIRMED against an independent source: p-accesses for sprites 3,4,5,6,7 at cycles 1,3,5,7,9; refresh `r` at cycles 11-15 (5 reads); first c-access in the second half of cycle 15; g-accesses cycles 16-55; sprite 0,1,2,3 p-accesses at cycles 58,60,62 and 1 (next line) with s-accesses in the cycles after each p when DMA is on. Planner: re-derive from the verbatim diagram, and cross-check with Makela's vic2-pal.txt.

Column "X coo." in the diagram gives each cycle's X coordinates; for 6569 cycle 1 starts at X=$194 (404) per the geometry table.

## 3.7 Display unit: VC, VCBASE, RC, VMLI (verbatim rules)

"VC (video counter) is a 10-bit counter ... VCBASE ... 10-bit data register ... RC (row counter) is a 3-bit counter." VMLI is a 40-bit shift register ("treating it as an ordinary 6-bit counter with a reset input" for simplicity).

1. "Once somewhere outside of the range of raster lines $30-$f7 ... VCBASE is reset to zero. This is presumably done in raster line 0".
2. "In the first phase of cycle 14 of each line, VC is loaded from VCBASE (VCBASE->VC) and VMLI is cleared. If there is a Bad Line Condition in this phase, RC is also reset to zero."
3. "If there is a Bad Line Condition in cycles 12-54, BA is set low and the c-accesses are started. Once started, one c-access is done in the second phase of every clock cycle in the range 15-54. The read data is stored in the video matrix/color line at the position specified by VMLI."
4. "VC and VMLI are incremented after each g-access in display state."
5. "In the first phase of cycle 58, the VIC checks if RC=7. If so, the video logic goes to idle state and VCBASE is loaded from VC (VC->VCBASE). If the video logic is still in display state (which is always the case if there is a Bad Line Condition), then RC is incremented."

State: "The transition from idle to display state occurs as soon as there is a Bad Line Condition. The transition from display to idle state occurs in cycle 58 of a line if the RC contains the value 7 and there is no Bad Line Condition." Idle graphics: g-access at `$3fff` (`$39ff` with ECM) displayed with video-matrix data = 0.

Address formulas (14-bit VIC address; D7..D0 = c-access data low byte):
- c-access (all modes): `VM13 VM12 VM11 VM10 VC9..VC0`.
- g-access standard/multicolor text (ECM=0, BMM=0): `CB13 CB12 CB11 D7..D0 RC2 RC1 RC0`.
- ECM text and "invalid text" (ECM=1,BMM=0): `CB13 CB12 CB11 0 0 D5..D0 RC2..RC0`.
- bitmap (BMM=1, ECM=0): `CB13 VC9..VC0 RC2..RC0`.
- invalid bitmap 1/2 (ECM=1,BMM=1): `CB13 VC9 VC8 0 0 VC5..VC0 RC2..RC0`.
- idle g-access: all ones (`$3fff`), ECM=1: `1 1 1 0 0 1 1 1 1 1 1 1 1 1` (`$39ff`).
Data interpretation per mode (colour of "1" pixels from c-data bits 8-11 in standard text, etc.) is in sections 3.7.3.1-3.7.3.9; the three invalid modes output black ("the color black").
"The sequencer outputs the graphics data ... as long as the vertical border flip-flop is reset"; there is a "delay of 12 pixels" between g-access and display (3.6.1).

## 3.7.3 Graphics data sequencer, and the modes of 3.7.3.1 to 3.7.3.9

Read 2026-12-12 from the URL under Source: 2,729 lines, SHA-256 `ed558b2480638b153d0ead4726b8b675e4a0b945f2ab4d37c17a3d892cf00828`. Line numbers are that file's.

- The delay between a g-access and its pixels (3.6.3, lines 909 and 910): "the read graphics data is not immediately displayed on the screen (there is in fact a delay of 12 pixels)". The article names no reference point for the 12 pixels beyond that sentence (UNCONFIRMED which edge of the access they count from).
- The modes (3.7.3, lines 1255 to 1259): the mode is "selected by the bits ECM (Extended Color Mode), BMM (Bit Map Mode) and MCM (Multi Color Mode) in the registers $d011 and $d016. Of the eight possible bit combinations, three are "invalid" and generate the same output: the color black. The idle state is a bit special in that no c-accesses occur in it and the sequencer uses "0" bits for the video matrix data."
- Where the sequencer outputs (lines 1261 to 1265): "The sequencer outputs the graphics data in every raster line in the area of the display column as long as the vertical border flip-flop is reset (see section 3.9.). Outside of the display column and if the flip-flop is set, the last current background color is displayed (this area is normally covered by the border)."
- The shift register and XSCROLL (lines 1265 to 1272): "The heart of the sequencer is an 8-bit shift register that is shifted by 1 bit for every pixel, and reloaded with new graphics data after each g-access. With XSCROLL from register $d016 the reloading can be delayed by 0-7 pixels, thus shifting the display up to 7 pixels to the right. If XSCROLL is increased in the middle of a line, the sequencer produces additional background color pixels. If it is decreased, the display of the next set of 8 pixels starts early, aborting the currently displayed character."
- Standard text mode, ECM/BMM/MCM=0/0/0 (3.7.3.1, lines 1301 to 1304): "each bit in the character generator directly corresponds to one pixel on the screen. The foreground color is given by the color nybble from the video matrix for each character, the background color is set globally with register $d021." The c-access data table gives bits 8 to 11 as "Color of "1" pixels" and bits 7 to 0 as the character pointer D7 to D0.
- Standard bitmap mode, ECM/BMM/MCM=0/1/0 (3.7.3.3, lines 1408 to 1426): "the VIC forms an 8×8 pixel block on the screen from 8 successive bytes of the bitmap", and "each bit in the bitmap directly corresponds to one pixel on the screen. Foreground and background color can be arbitrarily set for each 8×8 pixel block." The c-access data table gives bits 8 to 11 as unused, bits 7 to 4 as "Color of "1" pixels" and bits 3 to 0 as "Color of "0" pixels".
- Multicolour text mode, ECM/BMM/MCM=0/0/1 (3.7.3.2, lines 1350 to 1355): "If bit 11 of the c-data is zero, the character is displayed as in standard text mode with only the colors 0-7 available for the foreground. If bit 11 is set, two adjacent bits each of the dot matrix form one pixel. In this way, the resolution of a character is effectively reduced to 4×8 pixels, with each pixel being twice as wide so the total width of the characters remains the same." The c-access data table (lines 1373 to 1378) gives bit 11 as "MC flag", bits 10 to 8 as "Color of "11" pixels" and bits 7 to 0 as D7 to D0; the g-access data table (lines 1392 to 1406) gives, for MC flag 0, ""0": Background color 0 ($d021)" and ""1": Color from bits 8-10 of c-data", and for MC flag 1 ""00": Background color 0 ($d021)", ""01": Background color 1 ($d022)", ""10": Background color 2 ($d023)" and ""11": Color from bits 8-10 of c-data". Lines 1356 to 1358: "not only the bit combination "00" but also "01" is regarded as "background" for the purposes of sprite priority and collision detection."
- Multicolour bitmap mode, ECM/BMM/MCM=0/1/1 (3.7.3.4, lines 1471 to 1476): "this mode also forms (twice as wide) pixels by combining two adjacent bits each. So the resolution is reduced to 160×200 pixels. The bit combination "01" is also treated as "background" for the sprite priority and collision detection, as in multicolor text mode." The g-access data table (lines 1509 to 1518) gives ""00": Background color 0 ($d021)", ""01": Color from bits 4-7 of c-data", ""10": Color from bits 0-3 of c-data" and ""11": Color from bits 8-11 of c-data".
- ECM text mode, ECM/BMM/MCM=1/0/0 (3.7.3.5, lines 1523 to 1526): "This text mode is the same as the standard text mode, but it allows the selection of one of four background colors for every single character. The selection is made with the upper two bits of the character pointer. This, however, reduces the available character set from 256 to 64 characters." The c-access data table (lines 1540 to 1545) gives bits 11 to 8 as "Color of "1" pixels", bits 7 and 6 as "Back.col. selection" and bits 5 to 0 as D5 to D0; the g-access address table (lines 1551 to 1555) holds 0 in address bits 9 and 10; the g-access data table (lines 1559 to 1570) gives ""0": Depending on bits 6/7 of c-data", "00: Background color 0 ($d021)" to "11: Background color 3 ($d024)", and ""1": Color from bits 8-11 of c-data".
- Idle state (3.7.3.9, lines 1739 to 1742): "In idle state, the VIC reads the graphics data from address $3fff ($39ff if the ECM bit is set) and displays it in the selected graphics mode, but with the video matrix data, normally read in the c-accesses, being all "0" bits. So the byte at address $3fff/$39ff is output repeatedly." With all 12 bits of the c-data 0, a "1" pixel of standard text mode is colour 0, black, and both colours of standard bitmap mode are black.
- Invalid text mode, ECM/BMM/MCM=1/0/1 (3.7.3.6, lines 1575 to 1585): "Setting the ECM and MCM bits simultaneously doesn't select one of the "official" graphics modes of the VIC but creates only black pixels. Nevertheless, the graphics data sequencer internally generates valid graphics data that can trigger sprite collisions even in this mode. By using sprite collisions you can also read out the generated data (but you cannot see anything; the screen is black). You can, however, only distinguish foreground and background pixels as you cannot get color information from sprite collisions." "The generated graphics is similar to that of the multicolor text mode, but the character set is limited to 64 characters as in ECM mode." The c-access data table (lines 1599 to 1604) gives bit 11 as "MC flag", bits 10 to 6 as unused and bits 5 to 0 as D5 to D0; the g-access address table (lines 1610 to 1614) holds 0 in address bits 9 and 10; the g-access data table (lines 1618 to 1632) gives, for MC flag 0, ""0": Black (background)" and ""1": Black (foreground)", and for MC flag 1 ""00": Black (background)", ""01": Black (background)", ""10": Black (foreground)" and ""11": Black (foreground)".
- Invalid bitmap mode 1, ECM/BMM/MCM=1/1/0 (3.7.3.7, lines 1637 to 1643): "This mode also only displays a black screen, but the pixels can still be read out with the sprite collision trick." "The structure of the graphics is basically as in standard bitmap mode, but the bits 9 and 10 of the g-addresses are always zero due to the set ECM bit and so the graphics are, roughly said, made up of four "sections" each of which is repeated four times." The c-access data table (lines 1657 to 1661) gives bits 11 to 0 as unused; the g-access address table (lines 1667 to 1671) gives `CB13 VC9 VC8 0 0 VC5..VC0 RC2..RC0`; the g-access data table (lines 1675 to 1682) gives ""0": Black (background)" and ""1": Black (foreground)".
- Invalid bitmap mode 2, ECM/BMM/MCM=1/1/1 (3.7.3.8, lines 1687 to 1693): "The last invalid mode also creates a black screen that can be "scanned" with sprite-graphics collisions." "The structure of the graphics is basically as in multicolor bitmap mode, but the bits 9 and 10 of the g-addresses are always zero due to the set ECM bit, with the same results as in the first invalid bitmap mode. As usual, the bit combination "01" is part of the background." The c-access data table (lines 1707 to 1711) gives bits 11 to 0 as unused; the g-access address table (lines 1717 to 1721) is the one of 3.7.3.7; the g-access data table (lines 1725 to 1734) gives ""00": Black (background)", ""01": Black (background)", ""10": Black (foreground)" and ""11": Black (foreground)".
- The invalid modes and the sprites' priority (3.8.2, lines 2106 to 2110): "If you choose one of the invalid video modes only the sprites will be visible (fore- and background graphics will all become black, see sections 3.7.3.6.-3.7.3.8.), but by setting the sprites to appear behind the foreground graphics, the foreground graphics will actually become visible as black pixels overlaying the sprite image."

## 3.8 Sprites (rules, verbatim essentials; cycle numbers valid for 6569)

Sprite pointer: p-access address `VM13..VM10 1 1 1 1 1 1 1 [sprite number 3 bits]` (i.e. video matrix base + $3F8 + n); s-access address `MP7..MP0 MC5..MC0`.

1. "The advance line flip-flop is set as long as the corresponding MxYE bit in register $d017 is cleared."
2. "In the first phases of cycle 55 and 56, the VIC checks for every sprite if the corresponding MxE bit in register $d015 is set and the Y coordinate of the sprite (odd registers) matches the lower 8 bits of RASTER. If this is the case and the DMA for the sprite is still off, the DMA is switched on, MCBASE is cleared, and the advance line flip-flop is set."
3. "If the MxYE bit of a sprite is set in the second phase of cycle 56 and the DMA for that sprite is on, then the advance line flip-flop is inverted."
4. "In the first phase of cycle 58, the MC of every sprite is loaded from its corresponding MCBASE (MCBASE->MC) and the VIC checks if the DMA for the sprite is turned on and the Y coordinate of the sprite matches the lower 8 bits of RASTER. If this is the case, the display of the sprite is turned on. Otherwise, if the DMA for the sprite is turned off, then its display is also turned off."
5. "If the DMA for a sprite is turned on, three s-accesses are performed in sequence ... The p-accesses are always done, even if the sprite is turned off. ... MC is incremented by one after each s-access."
6. Shift register: "shifted left by one bit with every pixel as soon as the current X coordinate of the raster beam has matched the X coordinate of the sprite"; X expansion shifts every second pixel; multicolor uses bit pairs (`00` transparent, `01` MM0 `$d025`, `10` sprite colour, `11` MM1 `$d026`).
7. "In the first phase of cycle 16, the VIC checks for each sprite if its advance line flip-flop is set. If so, MCBASE is loaded from its corresponding MC (MC->MCBASE) ... After that, the VIC checks if MCBASE is equal to 63 and turns off the DMA of the sprite if this is the case."
7a. Special case (sprite crunch): "if the CPU has cleared one of the MxYE bits in cycle 15 and the advance line flip-flop of the corresponding sprite was not set, then the flip-flop is set and in the next cycle (16) the VIC sets MCBASE not to MC but to: `MCBASE = ((101010 & (MCBASE & MC)) | (010101 & (MCBASE | MC))`" (binary masks). The C64-Wiki notes the crunch shifts MC(BASE) "in a slightly different manner than stated in the document" (+2 in cycle 15, +1 in cycle 16); a possible correction to read: <https://www.c64-wiki.com/wiki/VIC>. UNCONFIRMED which is exact.
- "the sprite Y coordinates stored in the registers must be 1 less than the desired Y position of the first sprite line." Sprites at X `$1f8`-`$1ff` are invisible on 6569; "to place a sprite one pixel to the left of X position 0 it has to be at X position $1f7."

Priority (3.8.2): sprite 0 highest, 7 lowest. MCM=0: bg "0", fg "1"; MCM=1: bg "00","01", fg "10","11" (also valid for idle-state graphics). MxDP=1 puts sprite behind foreground; "foreground graphics pixels which overlap non-transparent sprite pixels 'inherit' the priority of the sprite". Border has highest priority.

Collisions: sprite-sprite when two sequencers output non-transparent pixels (sets MxM in `$d01e`, "can also happen somewhere outside of the visible screen area"); sprite-data when a sprite pixel and a foreground pixel coincide (`$d01f`); "bits remain set until the register is read ... cleared automatically by the read access". If the vertical border flip-flop is set "there are no collisions of sprites with graphics data". Interrupts only for the first collision (register was 0 before).

## 3.9 Border unit

"Main border flip-flop" and "vertical border flip-flop". Comparison values:

```
       |   CSEL=0   |   CSEL=1        |        RSEL=0 | RSEL=1
 Left  |  31 ($1f)  |  24 ($18)       |  Top    55 ($37) | 51 ($33)
 Right | 335 ($14f) | 344 ($158)      |  Bottom 247 ($f7)| 251 ($fb)
```
Rules: 1) X reaches right value -> main FF set. 2) Y reaches bottom value in cycle 63 -> vertical FF set. 3) Y reaches top value in cycle 63 and DEN set -> vertical FF reset. 4) X reaches left value and Y reaches bottom -> vertical FF set. 5) X reaches left and Y reaches top and DEN set -> vertical FF reset. 6) "When the X coordinate reaches the left comparison value and the vertical border flip-flop is not set, the main flip-flop is reset." "The comparisons only match if the values are reached precisely." (Right comparison values in this table are 335/344 whereas the display-window table above lists last X coordinates $14e/$157: article lists both; the border compare uses 335 ($14f) / 344 ($158).)

## 3.10 DEN, 3.11 Light pen, 3.12 IRQ, 3.13 refresh

- DEN: "A Bad Line Condition can only occur if the DEN bit has been set for at least one cycle somewhere in raster line $30"; clearing DEN deactivates the vertical-border reset.
- Light pen (3.11, lines 2224 to 2250 of the file section 3.7.3 names): "On a negative edge of the LP input, the current position of the raster beam is latched in the registers LPX ($d013) and LPY ($d014). LPX contains the upper 8 bits (of 9) of the X position and LPY the lower 8 bits (likewise of 9) of the Y position. So the horizontal resolution of the light pen is limited to 2 pixels." "Only one negative edge on LP is recognized per frame. If multiple edges occur on LP, all following ones are ignored. The trigger is not released until the start of the next frame." "As the LP input of the VIC is connected to the keyboard matrix, like the lines of the joystick ports, it can also be controlled by software. This is done via bit 4 of port B of CIA A ($dc01/$dc03)." "The values you get from the LPX register can be calculated from the sprite coordinates of the timing diagrams in section 3.6.3. The reference point is the end of the cycle in which the LP line is triggered. For example, if you trigger LP in cycle 20, you get the value $1e in LPX, corresponding to the sprite coordinate $03c (LPX contains the upper 8 bits of the 9 bit X coordinate)." "The VIC is also able to trigger an interrupt on a negative edge of the LP pin (see next section), likewise only once per frame." Section 3.12 (lines 2266 to 2268) holds for the light pen's bit as for the others: "If at least one latch bit and the corresponding bit in the enable register is set, the VIC holds the IRQ line low and thereby triggers an interrupt in the processor." The article does not say when in the frame the trigger is released, nor what a line held low at that moment does; [the VirtualC64 summary](virtualc64-vicii.md), "The light pen", gives the oracle's answer.
- IRQ: four sources: bit0 RST raster compare "done in cycle 1 of every line (for line 0, in cycle 2). It is possible to trigger an interrupt immediately by writing to $d011/$d012, but the interrupt can never occur more than once per raster line"; bit1 MBC (sprite-data collision); bit2 MMC (sprite-sprite); bit3 LP. Latch `$d019` bit n set on event, cleared by writing 1; bit 7 "reflects the inverted state of the IRQ output of the VIC". Enable in `$d01a`.
- DRAM refresh: "five read accesses in every raster line"; 8-bit counter REF "reset to $ff in raster line 0 and decremented by 1 after each refresh access"; address `1 1 1 1 1 1 REF7..REF0` (so `$3fff,$3ffe,...` in line 0).

## Memory maps (2.4)

6510 map with `CHAREN`; VIC sees 16 KB banks selected by "the inverted bits 0 and 1 of port A of CIA 2"; "The Char ROM is mapped in at the VIC addresses $1000-$1fff in banks 0 and 2"; Color RAM is addressed by the lower 10 bits of the VIC address bus and is available in all banks; "The upper 4 bits [of Color RAM reads by the CPU] are open and produce 'random' values on reading ... Reading from open addresses fetches the last byte read by the VIC on many C64s."

## Open items (UNCONFIRMED)

- Full per-cycle p/s sprite assignment for 6567R56A/R8: only shown through partial example diagrams; derive/verify from Makela's timing document.
- VMLI-multi-bit "VSP" and other 3.14 effects were not summarised; read section 3.14 when needed.
