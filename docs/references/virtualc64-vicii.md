# VirtualC64's VIC-II (the port source of the 6569's timing core)

## Sources

- `VCCore/Components/VICII/` of https://github.com/dirkwhoffmann/VirtualC64 at the pinned commit
  `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` (`v6.2`, [virtualc64.md](virtualc64.md)), read 2026-12-08. Fetched as
  `https://raw.githubusercontent.com/dirkwhoffmann/VirtualC64/9ca323a3d51a68aa7a888ad7d948fac8b26ac89a/VCCore/Components/VICII/<file>`.
  Line numbers below are of those files at that commit. The files read and the SHA-256 of each:

    | File                             | Lines hold                                                                                                | SHA-256                                                                                                                                |
    | -------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
    | `VICII.cpp`                      | revisions, raster IRQ compare, bad line condition, BA, IRQ trigger, frame and line start, delayed actions | `1da1303ef287685a9ea75dd35a3759fce9a1a7e822b53a75a67f981dc23c8db7`                                                                     |
    | `VICII.h`                        | the state, the `delay` pipeline, `baLine`, the cycle macros                                               | `cb6ee663c03bf4f16a387bbe205d401975ac6f8caf260186d364cf7a6b187995`                                                                     |
    | `VICIICycles.cpp`                | one function per raster cycle, the access functions                                                       | `4ad1bc4648492eb7777e8b3da43763bc199c8d77d65ad70c19f8147294a34a13`                                                                     |
    | `VICIIMemory.cpp`                | register reads, register writes, `memAccess`                                                              | `0187be68df03c62163c35e8737a4792fd3232a558e529c783ccf6ad08a9a5fcc`                                                                     |
    | `VICIITable.cpp`                 | the table of cycle functions per revision                                                                 | `c089bcdabca82b2727070af71bc199ee4b7d81337b7c674a66701b34374c26a4`                                                                     |
    | `VICIITypes.h`                   | the `delay` bits                                                                                          | `21e360829caba86ee59277e7068d79bcc8c93f06e4442402dae4f7ae3e79ef29`                                                                     |
    | `VICIISprites.cpp`               | the sprites' drawing and their collisions                                                                 | `9fa25fd4aa17d13bfc2c9bbb9026134fe0ab03b01d9df6f8f160753369e60092`                                                                     |
    | `BusTypes.h`                     | fetched, not summarised                                                                                   | `fa8675be311e4ecb4e3119ebe47f1d7078c5972842616416af67c0039ee61728`                                                                     |

- The loop that calls these functions, and how the CPU reads the lines they drive, are in
  [virtualc64-c64-loop.md](virtualc64-c64-loop.md) and [virtualc64-c64-interrupts.md](virtualc64-c64-interrupts.md); this
  summary reads the same files at the same pin and adds the cycle functions those two did not read.
- `VICIIDraw.cpp`, 378 lines, SHA-256 `75e81f3cf17b9d64783b922711ecaae68900c5ec6dd4d80a58727eb4aadd00d1`, was read
  2026-12-12 from the same address at the same pin, with the calls into it of `VICIICycles.cpp`, `VICII.h`, `VICII.cpp`
  and `VICIIMemory.cpp`, for the section on the drawing functions below.
- `VICII.cpp`, `VICII.h`, `VICIICycles.cpp` and `VICIIMemory.cpp` were read again 2026-12-13, at the same pin and with
  the SHA-256 above, for the light pen, with `VCCore/Components/CIA/CIA.cpp`, SHA-256
  `45e240606fd623f30ec8269556e0cd03cf496f13f0fcc76471ef151a154904a8`, for `CIA1::updatePB`, and VICE's
  `vice/src/viciisc/vicii-lightpen.c` at tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`
  ([vice.md](vice.md)), SHA-256 `13df6db43bddfc563a759043335952192d119c6e2aaab029267e2c0af15e2d80`, for the section on
  the light pen below.
- `VICIISprites.cpp`, 353 lines, was read 2026-12-13 at the same pin and with the SHA-256 above, with the sprites' state
  and functions of the four files above, line 58 of `VICIITypes.h` and `VCCore/Infrastructure/TimeDelayed.h`, SHA-256
  `af91f8b1f4a4ffc8382da69f7542224abc7db78663d4a4dec1dc3d3c5b648720`, for the section on the sprites below.
- `VICII.h` and `VICII.cpp` were read again 2026-12-13, at the same pin and with the SHA-256 above, for the section on
  the frame's texture below, with these files of `VCCore/`: `Components/VICII/Texture.h`, SHA-256
  `cd30d567fba861a97427d122abb652dd18dfc820dca17dfd6f4659c50ab9ac93`; `Infrastructure/Constants.h`,
  `45d5d16fcf3f30713b6c4c100e0d9c43e2bb81be2c031dc08879be1583f8f6b7`; `Ports/VideoPort.cpp`,
  `e2a4cf6bb7fbe491858b80e32eba1a5478c6316ed412f14143f50ec7bef07548`; and `Components/C64.cpp`,
  `a7c2853a506410cbce544089d61239f240a80931db650ea5d155d3066bf5bd1d`.

## Licence and headers

Every file above opens with the same ten lines (lines 1 to 10):

> This file is part of VirtualC64
> Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
> This FILE is dual-licensed. You are free to choose between: - The GNU General Public License v3 (or any later version) - The Mozilla Public License v2
> SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0

`BusTypes.h`, `VICII.cpp`, `VICII.h`, `VICIICycles.cpp`, `VICIIMemory.cpp`, `VICIISprites.cpp`, `VICIITable.cpp` and
`VICIITypes.h` were each read: the clause is on line 5 and the SPDX line on line 10 of every one.

Which is GPL-compatible: the GPL-3.0-or-later option is the project's own licence, so a port is taken under it and
lives outside `vendor/` with the project's two header lines, then the upstream file, the commit and the copyright line,
and "used under GPL-3.0-or-later" ([ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md),
first row of its table). No file here is MPL-2.0 only, so none goes under `packages/core/src/vendor/virtualc64/`. The
MPL-2.0 option is not used. VICE's `viciisc` files are the second source only by [ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md)
decision 2; their headers say "either version 2 of the License, or (at your option) any later version"
([vice.md](vice.md), the audit at tag `3.10.0`: 30 `viciisc` files, all `OR_LATER`).

## The cycle functions, `VICIICycles.cpp`

- The order inside every cycle function is the comment of lines 22 to 31: "Previous cycle | Phi2.5 Fetch (previous
  cycle)"; "Current cycle Phi 1 phase | Phi1.1 Frame logic, Phi1.2 Draw, Phi1.3 Fetch"; "Current cycle Phi 2 phase |
  Phi2.1 Scanline interrupt, Phi2.2 Sprite logic, Phi2.3 VC/RC logic, Phi2.4 BA logic". The second-phase fetch of cycle
  `n` (a c-access or an s-access) is made in `n`'s own function for the c-access (`if (badLine) cAccess` at lines 424,
  450, 473, 497, 519) and at the start of the next function for a sprite (`sAccess3` at line 42 and `sAccess1` at line 80,
  "Phi2.5 Fetch (previous cycle)").
- One function per cycle: `cycle1` (line 37) to `cycle65` (line 800), the middle `cycle19to54` (line 503). PAL runs
  `cycle1` to `cycle63`; `VICIITable.cpp` lines 20 to 75 fills the table of cycle functions: 6569 and 8565 use 1 to 63
  with `PAL_CYCLE`; the 6567R56A uses the PAL versions for cycles 1 to 11 and the NTSC ones for 12 to 64; the 6567R8 and
  8562 use 1 to 65. Inside a function, `PAL { }` and `NTSC { }` choose the revision's statements (`if constexpr`,
  lines 33 and 34).
- BA is set last in each function by `BA_LINE(x)` (`VICII.h` line 1542, `updateBA`): `BA_LINE(spriteDmaOnOff & (SPR3 |
SPR4))` in cycle 1 (line 63) and so on for the sprite cycles, `BA_LINE(badLine)` in cycles 12 to 54 (lines 352, 370, 401,
  421, 447, 470, 494, 516), `BA_LINE(false)` in cycle 11 (line 325), `BA_LINE(spriteDmaOnOff & SPR0)` in cycles 55 and 56
  on PAL (lines 541, 566) and `(SPR0 | SPR1)` in cycles 57 and 58 (lines 588, 631). The cycle-to-sprite sets agree with
  [vic-ii-models.md](vic-ii-models.md)'s `BA=` column for the 6569.
- `cycle14` (line 376), Phi2.3: `vc = vcBase; vmli = 0; if (badLine) rc = 0;` (lines 395 to 398), quoting Bauer rule 2 as
  "In der ersten Phase von Zyklus 14".
- `cycle16` (line 431), Phi2.2: `turnSpriteDmaOff()` (line 444; MCBASE <- MC, lookup mark `MCBASE<-MC`). `cycle55` (line 525) and
  `cycle56` (line 548): `turnSpriteDmaOn()` (lines 538 and 562); `cycle56` also `toggleExpansionFlipflop()` (line 563). `cycle58` (line 595):
  `turnSpritesOnOrOff()`, then `if (rc == 7) { displayState = badLine; vcBase = vc; }` and `if (displayState) rc = (rc + 1)
& 7;` (lines 618 to 628).
- Accesses (lines 826 to 1100): `rAccess` (line 896) reads `0x3F00 | refreshCounter--`; `iAccess` (line 906) reads `0x3FFF`;
  `cAccess` (line 916) reads `VM13VM12VM11VM10() << 6 | vc` when `BApulledDownForAtLeastThreeCycles()` (line 919), else
  `dataBusPhi2 = 0xFF` and `colorLine[vmli] = mem.ram[cpu.reg.pc] & 0x0F` (lines 952 to 954, quoting Bauer: "In the first
  three cycles after BA went low, the VIC reads $ff as character pointers and as color information the lower 4 bits of
  the opcode after the access to $d011"); `gAccess` (line 959) reads in display state the address of
  `gAccessAddr65x`/`gAccessAddr85x` (lines 1015 to 1051) and increments `vc` and `vmli` (`vc = (vc + 1) & 0x3FF`, `vmli =
(vmli + 1) & 0x3F`, lines 989 and 990), in idle state `0x3FFF` (`0x39FF` with ECM, lines 997 to 999); `pAccess` (line 1076, address `VM13VM12VM11VM10() << 6 | 0x03F8 | sprite`, line 1081); `sAccess1`, `sAccess2` and
  `sAccess3` (lines 826, 850, 877) read `spritePtr[sprite] | mc[sprite]` only while the sprite's DMA is on, else
  `0x3FFF` in the middle one.
- `END_CYCLE` (`VICII.h` line 1533): `dataBusPhi2 = 0xFF; xCounter += 8; bufferoffset += 8; if (delay)
processDelayedActions();`. The byte of each first-phase access is stored in `dataBusPhi1` (`VICII.h` line 684) by
  `rAccess`, `iAccess`, `gAccess`, `pAccess` and the middle sprite access; `dataBusPhi2` (line 690) holds the second-phase byte
  and is `0xFF` between cycles. How the CPU's open-bus read reaches `dataBusPhi1` is in `Memory.cpp`, not read.

## The display unit, `VICIICycles.cpp`, `VICII.cpp` and `VICIIMemory.cpp`

Read 2026-12-08 at the same pin, for phase 2 of [vic-ii.md](../designs/vic-ii.md).

- `cAccess` (line 916), with the bus held: `videoMatrix[vmli] = memAccess(VM13VM12VM11VM10() << 6 | vc)` and
  `colorLine[vmli] = mem.colorRam[vc] & 0x0F` (lines 922 to 926). `cycle15` to `cycle54` call it after
  `BA_LINE(badLine)` as `if (badLine) cAccess()` (lines 421 to 424 and 516 to 519).
- `gAccessAddr(bmm, ecm)` (line 1051): `CB13() << 10 | vc << 3 | rc` with BMM, else
  `CB13CB12CB11() << 10 | videoMatrix[vmli] << 3 | rc`, then `addr &= 0xF9FF` with ECM (lines 1059 to 1070).
  `CB13()` is `memSelect & 0x08`, `CB13CB12CB11()` is `memSelect & 0x0E` and `VM13VM12VM11VM10()` is
  `memSelect & 0xF0` (`VICII.h` lines 1323 to 1329). A write to `$D018` sets `memSelect` and returns before the
  register pipeline (`VICIIMemory.cpp` lines 552 to 555).
- `gAccessAddr65x` (line 1024), the 6569's: `gAccessAddr(oldBmm | newBmm, newEcm)`, with `newBmm` and `newEcm` from
  `reg.current.ctrl1` and `oldBmm` from `reg.delayed.ctrl1`; when BMM has changed and the new address is in the
  character ROM and the old one is not, the address is `(newAddr & 0x3F00) | (oldAddr & 0x00FF)`, "seen in VICE",
  with the test case `VICII/split-tests/modesplit.prg` (lines 1026 to 1047). Every register write except `$D012`,
  `$D013`, `$D014`, `$D018`, `$D019`, `$D01A`, `$D01E` and `$D01F` sets `VICUpdateRegisters` (`VICIIMemory.cpp`
  line 615), and `processDelayedActions()` copies `reg.current` to `reg.delayed` at the end of the next cycle
  function (`VICII.cpp` lines 760 to 761), so the two BMM bits differ only in the cycle after a write that changes
  BMM.
- The display state: a bad line at the start of a line (`VICII.cpp` line 814) or after a `$D011` write
  (`VICIIMemory.cpp` lines 506 to 508) sets `VICSetDisplayState`, and `processDelayedActions()` does
  `displayState |= badLine` (`VICII.cpp` lines 757 to 759) at the end of the cycle function, after its g-access. A
  write in cycle `c` lands after the function of `c`, so its bad line gives display state from the end of `c + 1`.

## Raster counter, compare and IRQ, `VICII.cpp`

- `yCounter` is a `u32` (`VICII.h` line 398). `beginScanline()` (line 786), called from `cycle1` (line 39): `if
(!yCounterOverflow()) yCounter++;` (line 808), `if (line == 0x30) DENwasSetInLine30 = DENbit();` (line 811) and
  `badLine = badLineCondition()`, setting `VICSetDisplayState` in `delay` when true (line 814). `yCounterOverflow()`
  (`VICII.h` line 1255) is `scanline() == (isPAL ? 0 : 238)`: PAL resets `yCounter` in cycle 2 of line 0 (`cycle2`,
  lines 84 to 87: `yCounter = 0; checkForRasterIrq();`), NTSC in cycle 2 of line 238.
- `checkForRasterIrq()` (line 326): `counter = isLastCycleInLine(c64.rasterCycle) ? yCounter + 1 : yCounter`;
  `match = rasterIrqLine == counter`; a positive edge (`match && !lineMatchesIrqLine`) calls `triggerIrq(1)`;
  `lineMatchesIrqLine = match` (lines 329 to 343). `isLastCycleInLine(cycle)` is `cycle >= getCyclesPerLine()`
  (line 253). It is called in `cycle1` Phi2.1 (line 60), in `cycle2` on the first line (line 86) and from the `$D011` and
  `$D012` writes.
- `triggerIrq(source)` (line 449): `irr |= source; delay |= VICUpdateIrqLine;`. `processDelayedActions()` (line 745) at the
  end of the cycle: `if (delay & VICUpdateIrqLine) { if (irr & imr) cpu.pullDownIrqLine(INTSRC_VIC); else
cpu.releaseIrqLine(INTSRC_VIC); }`, then `delay = (delay << 1) & VICClearanceMask` (line 782). The bits are in
  `VICIITypes.h` lines 63 to 80: `VICUpdateIrqLine` bit 0, `VICLpTransition` 1, `VICUpdateRegisters` 3, `VICSetDisplayState` 5.
  So an event raised in a cycle's function pulls the line at that same cycle's end (`END_CYCLE`), and the CPU's step of the
  same cycle follows ([virtualc64-c64-interrupts.md](virtualc64-c64-interrupts.md)).
- `badLineCondition()` (line 415) is `yCounter >= 0x30 && yCounter <= 0xf7 && (yCounter & 7) == (ctrl1 & 7) &&
DENwasSetInLine30`. It is evaluated at the start of the line (`beginScanline`) and again at each `$D011` write.
- BA: `baLine` is `TimeDelayed<u16,3>` (`VICII.h` line 664). `updateBA(value)` (line 431) acts only when `value` differs from
  `baLine.current()`: nonzero writes `baLine` and `cpu.pullDownRdyLine(INTSRC_VIC)`, zero clears and
  `cpu.releaseRdyLine(INTSRC_VIC)`. `BApulledDownForAtLeastThreeCycles()` (`VICII.h` line 1360) is `baLine.delayed()`, the
  3-cycle delay that gates a c-access or an s-access (lines 919, 834, 859, 883).
- `beginFrame()` (line 677): `refreshCounter = 0xFF;` (line 687) and `vcBase = 0;` (line 694), quoting Bauer. `DENwasSetInLine30` is not cleared there.

## Register reads and writes, `VICIIMemory.cpp`

- Reads (`peek` line 126): `$D011` is `(ctrl1 & 0x7f) | (yCounter > 0xFF ? 0x80 : 0)` (line 172); `$D012` is `yCounter &
0xff` (line 177); `$D019` is `(irr & imr) ? (irr | 0xF0) : (irr | 0x70)` (line 213); `$D01A` is `imr | 0xF0` (line 218). The
  same in `spypeek` (line 308) at lines 349 to 386.
- Writes (`poke` line 455; its first statement `dataBusPhi2 = value;`, line 460):
    - `$D011` (line 496): `ctrl1 = value`; display mode recomputed; `if (c64.scanline == 0x30 && (value & 0x10))
DENwasSetInLine30 = true;`; `if (badLine = badLineCondition(); badLine) delay |= VICSetDisplayState;` (`badLine` is recomputed at the write; no
      other place in the file read clears it before the next line's `beginScanline`); the comparison values are recomputed; `rasterIrqLine = (rasterIrqLine & 0x00FF) | ((value & 0x80) << 1);
checkForRasterIrq();` all immediately, in the CPU's cycle.
    - `$D012` (line 516): `rasterIrqLine = (rasterIrqLine & 0xFF00) | value; checkForRasterIrq();` immediately.
    - `$D019` (line 557): `irr &= (~value) & 0x0F; delay |= VICUpdateIrqLine;` the line is updated at the end of the next
      cycle function, which is the VIC-II's step of the cycle after the write.
    - `$D01A` (line 564): `imr = value & 0x0F; delay |= VICUpdateIrqLine;` likewise.
    - Registers that feed the pixel pipeline set `delay |= VICUpdateRegisters` (line 615) and are copied to `reg.delayed` at
      the end of the next cycle.

## Reset, `VICII.h` and `VICII.cpp`

- `serialize` (`VICII.h` lines 904 to 976) lists the fields a reset writes. Its first statement is
  `if (isSoftResetter(worker)) return;` (line 906), so a soft reset, the machine's reset line, leaves every field of
  the VIC-II as it is. A hard reset, power-on, runs the worker over the registers (`reg.current`, `reg.delayed`),
  `rasterIrqLine`, `irr`, `imr`, `refreshCounter`, `xCounter`, `yCounter`, `vc`, `vcBase`, `rc`, the video matrix and
  colour line, `lineMatchesIrqLine`, `badLine`, `DENwasSetInLine30`, `displayState`, the sprite state,
  `dataBusPhi1`, `dataBusPhi2`, `baLine` and `delay`, up to `if (isResetter(worker)) return;` (line 976). The
  worker's class was not read; by its use here it clears a field.
- `_didReset(bool hard)` (`VICII.cpp` lines 51 to 79) then sets, for a hard reset only: `mcbase[i] = is656x ? 0x3F :
0x00`, `yCounter = (u32)getLinesPerFrame();` (line 61), `expansionFF = 0xFF` and the four comparison values of the
  frame. So after power-on the counter holds 312 on the 6569, until `cycle2` of the first line sets it to 0.
- Where `c64.rasterCycle` and `c64.scanline` start is the `C64` class's, not read here.

## The drawing functions, `VICIIDraw.cpp`

- **When a cycle draws.** A cycle function runs its first-phase parts in the order "Phi1.1 Frame logic", "Phi1.2 Draw",
  "Phi1.3 Fetch". The draw part is the macro `DRAW`, `drawCanvas(); drawBorder();` unless the line is a vertical
  blanking line, in the functions of cycles 14 to 61 (`VICIICycles.cpp` lines 383 to 706). The function of cycle 18 has
  `DRAW17` (line 487) and that of cycle 56 `DRAW55` (line 555), which call `drawBorder17()` and `drawBorder55()` in
  place of `drawBorder()`, and that of cycle 59 `DRAW59` (line 647), which is `DRAW` under another name (`VICII.h` lines
  1528 to 1531). The other cycles draw no canvas. On the 6569 a vertical blanking line is one below 16 or from 300 on
  (`VICII.cpp` lines 259 to 273).
- **Which pixels a cycle draws.** Eight, at the X coordinates `8 * (n - 15)` to `8 * (n - 15) + 7` for the function of
  cycle `n`: the function of cycle 17 compares the left border at X 24 and that of cycle 18 at X 31, and `sr.canLoad =
  true` in the function of cycle 18 (line 486) lets the first character load at X 24, the left edge of the 40-column
  window. The lookup gives the X coordinate at the start of cycle 16 as `$014`, so a cycle function draws the pixels 12
  behind the X coordinate its cycle starts at. The comments that name a "SpriteX" in those functions are 8 pixels off
  that reading; the comparisons' arguments are what this summary follows.
- **The g-access's result.** `gAccessResult` is a `TimeDelayed<u32,2>` (`VICII.h` line 715). `gAccess` writes it in
  display state with the byte read, the colour nibble `colorLine[vmli]` and the character `videoMatrix[vmli]` packed
  into one word (`VICIICycles.cpp` line 983), and in idle state with the byte alone (line 1006). The draw part runs
  before the fetch part, so the function of cycle `n` loads what the g-access of cycle `n - 2` read.
- **The load.** `loadShiftRegister` (`VICIIDraw.cpp` lines 364 to 376) copies the delayed result into the shift register
  and the latched character and colour at the pixel whose number, 0 to 7, equals `reg.delayed.xscroll`, and only when
  `!flipflops.delayed.vertical && sr.canLoad`. `sr.canLoad` is set in the function of cycle 18 (`VICIICycles.cpp` line
  486) and cleared after the draw of cycle 57 (line 582), so 40 characters load, in cycles 18 to 57.
- **The register pipeline.** `poke` sets `delay |= VICUpdateRegisters` for every register but `$D012` to `$D014`,
  `$D018` to `$D01A`, `$D01E` and `$D01F` (`VICIIMemory.cpp` line 615), and `processDelayedActions` (`VICII.cpp` lines
  745 to 784) then copies `reg.delayed = reg.current` at the end of the cycle function after the write. That function's
  draw part therefore has the value before the write in `reg.delayed` and the value written in `reg.current`.
- **The eight pixels after a write,** `drawCanvasSlowPath` (lines 199 to 273), on the 656x: pixel 0 is drawn with the
  delayed colour registers and pixels 1 to 7 with the current ones; from pixel 4 the mode bits of `$D011` are
  `reg.delayed.ctrl1 | reg.current.ctrl1` and those of `$D016` are the current ones; from pixel 6 the mode bits of
  `$D011` are the current ones; the multicolour flip-flop is reset at pixel 7 on a rising MCM. XSCROLL is
  `reg.delayed.xscroll` for all eight.
- **The border,** `drawBorder` (lines 19 to 30): where `flipflops.delayed.main` is set, pixel 0 is the delayed border
  colour and pixels 1 to 7 the current one.
- **The colours** of the two standard modes in `drawCanvasPixel`: in standard text a set bit is the latched colour
  nibble and a clear bit background colour 0; in standard bitmap a set bit is the high nibble of the latched character
  and a clear bit its low nibble.
- **BMM in the g-access's address,** `gAccessAddr65x` (`VICIICycles.cpp` lines 1024 to 1047): the address is
  `gAccessAddr(oldBmm | newBmm, newEcm)`, with the delayed and the current `$D011`; and when BMM differs between the
  two, the new address is in the character ROM and the old one is not, it is `(newAddr & 0x3F00) | (oldAddr & 0x00FF)`,
  which a comment says was seen in VICE and names `VICII/split-tests/modesplit`. `isCharRomAddr` (`VICIIMemory.cpp`
  lines 684 to 688) is `addr = (addr | bankAddr) >> 12; return addr == 1 || addr == 9;`: true where the address with the
  bank's base, `bankAddr`, is `$1000` to `$1FFF` or `$9000` to `$9FFF`, the character ROM's place in banks 0 and 2, and
  it does not test Ultimax. `gAccessAddr` builds `oldAddr` and `newAddr` with their own ECM, whose mask `0xF9FF` clears
  address bits 9 and 10 alone, so it changes neither the test of the character ROM nor the low eight bits the mix takes.
- **The expansion flip-flop.** `toggleExpansionFlipflop() { expansionFF ^= reg.current.sprExpandY; }` (`VICII.h` line
  1446) is called in the function of cycle 56 in its part "Phi2.2" (`VICIICycles.cpp` line 563), which runs before the
  CPU's access of that cycle, so a write to `$D017` in cycle 56 is not seen by it.

- **The fast path,** `drawCanvasFastPath` (lines 75 to 197), runs where no register write is pending, `drawCanvas`
  (lines 64 to 72) taking the slow path otherwise: one loop of eight pixels for each of the five valid modes of
  `reg.delayed.mode`, each loading the shift register at the pixel `reg.delayed.xscroll` and toggling `sr.mcFlop` after
  every pixel; the three invalid modes take the slow path (lines 191 to 195). Its colours are those of `drawCanvasPixel`
  below.
- **One pixel,** `drawCanvasPixel` (lines 276 to 362): it loads the shift register at the pixel `reg.delayed.xscroll`,
  then takes `mcBit = sr.latchedCol & 0x8`, `multicolorDisplayMode = (mode & 0x10) && ((mode & 0x20) || mcBit)` and
  `generateMulticolorPixel = (d016 & 0x10) && ((mode & 0x20) || mcBit)`, with the mode bits ECM `0x40`, BMM `0x20` and
  MCM `0x10` of `mode` and the `$D016` of the argument `d016`. Where it generates a multicolour pixel, `if (sr.mcFlop)
  sr.colorbits = (sr.data >> 6) >> (multicolorDisplayMode ? 0 : 1)`: two bits at every other pixel, held for the pixel
  after; elsewhere `sr.colorbits = (sr.data >> 7) << (multicolorDisplayMode ? 1 : 0)`. Then `sr.data <<= 1; sr.mcFlop =
  !sr.mcFlop;` (lines 288 to 306).
- **The colour** is the switch on `(mode | mcBit) >> 1 | sr.colorbits` (lines 311 to 351): `0x00` to `0x07`, standard
  text, and `0x08` to `0x0B`, multicolour text with the MC flag clear, are background colour 0 for a clear bit and
  `sr.latchedCol` for a set one; `0x0C` to `0x0F`, multicolour text with the flag set, are background colours 0, 1 and 2
  and `sr.latchedCol & 0x07`; `0x10` to `0x17`, standard bitmap, are the low nibble of `sr.latchedChr` for a clear bit
  and its high nibble for a set one; `0x18` to `0x1F`, multicolour bitmap, are background colour 0, the high nibble of
  `sr.latchedChr`, its low nibble and `sr.latchedCol` for the pairs `00`, `01`, `10` and `11`; `0x20` to `0x27`, ECM
  text, are `reg.delayed.colors[BG_0 + (sr.latchedChr >> 6)]` for a clear bit and `sr.latchedCol` for a set one; every
  other value, the three invalid modes, is colour 0 (`default`, line 350). A pixel is foreground where
  `multicolorDisplayMode ? (sr.colorbits & 0x2) : sr.colorbits` (line 354), which the sprites' priority reads.
- **The multicolour flip-flop,** `sr.mcFlop`, is set by every load (`loadShiftRegister`, line 374) and cleared before
  pixel 7 of the slow path on a rising edge of MCM in `$D016` (lines 263 to 266); `sr.colorbits` carries the last
  pixel's bits into the next cycle. In the slow path (lines 200 to 273), MCM of the current `$D016` enters `mode`, and
  with it the colour switch, at pixel 4 (line 239), while the `d016` that decides `generateMulticolorPixel` stays the
  delayed register's until pixel 7 (line 265), before that pixel's load.
- **The g-access in ECM,** `gAccessAddr` (`VICIICycles.cpp` lines 1051 to 1073), holds address lines 9 and 10 low where
  ECM is set, `if (ecm) addr &= 0xF9FF;` (line 1070), as Bauer's 3.7.3.5 address table gives.

Not read: the sprites' drawing, which their stories read.

## The light pen, `VICII.cpp`, `VICIICycles.cpp` and `CIA.cpp`

- `CIA1::updatePB` (`CIA.cpp` lines 674 to 680) computes port B and calls `vic.setLP(GET_BIT(PB, 4) != 0)`: LP follows
  bit 4 of CIA 1's port B, as the CIA drives it and the keyboard and joystick lines pull it.
- `setLP(value)` (`VICII.cpp` lines 493 to 502) returns where the line keeps its level, sets `VICLpTransition`, bit 1 of
  `delay` (`VICIITypes.h` line 64), on a falling edge, and stores `lpLine = value`. The CPU's access of cycle `c` comes
  after the VIC-II's function of `c` and its `processDelayedActions`, so the bit is first seen at the end of the
  function of cycle `c + 1`, which calls `checkForLightpenIrq()` (lines 766 to 768) with `c64.rasterCycle` at `c + 1`.
- `checkForLightpenIrq()` (lines 504 to 526) returns where `lpIrqHasOccurred` is set, and in the last line of the PAL
  frame, `yCounter == 311`, unless the cycle is 1; it then latches `latchedLPX = (u8)(lightpenX() / 2)` and `latchedLPY
  = (u8)(lightpenY())`, `yCounter`'s low eight bits, calls `triggerIrq(8)` unless the revision delays light pen
  interrupts, which the 6569 R3 does not (`.delayedLpIrqs = false`, `VICII.h` line 192), and sets `lpIrqHasOccurred`.
- `lightpenX()` (lines 457 to 485) is `4 + (cycle < 14 ? 392 + (8 * cycle) : (cycle - 14) * 8)` on the 6569 R1 and R3,
  with `cycle = c64.rasterCycle`. Halved, it is the X coordinate that `packages/core/src/lookups/vic-cycles.ts` gives
  the 6569's cycle `cycle`, shifted right by one, for each of the 63 cycles: a write of PB4 in cycle 20 latches in cycle
  21, whose X coordinate is `$03c`, and LPX is `$1e`, Bauer's example (3.11). `$D013` and `$D014` read `latchedLPX` and
  `latchedLPY` (`VICIIMemory.cpp` lines 180 to 188); the `poke` of either changes nothing.
- **The frame's start.** `beginScanline()` calls `beginFrame()` in line 0 (lines 791 to 795), which clears
  `lpIrqHasOccurred` (line 696); `cycle2` then calls `checkForLightpenIrqAtStartOfFrame()` in line 0 where `!lpLine`
  (`VICIICycles.cpp` lines 75 to 77), which latches LPX 209 and LPY 0 on the PAL chips, "values according to VICE 3.1",
  calls `triggerIrq(8)` and sets `lpIrqHasOccurred` (`VICII.cpp` lines 528 to 560). So LP held low across the frame's
  start triggers in cycle 2 of line 0 once a frame, with no new edge.
- **The interrupt line.** `triggerIrq(source)` (lines 449 to 455) sets `irr |= source` and `VICUpdateIrqLine`, bit 0 of
  `delay`. From `checkForLightpenIrq()`, inside `processDelayedActions()`, it comes after that function's own check of
  `VICUpdateIrqLine` (lines 747 to 753) and before `delay = (delay << 1) & VICClearanceMask` (line 782), which clears
  bits 0 to 8 after the shift (`VICIITypes.h` lines 72 to 81): the oracle sets ILP in `$D019` but does not pull the IRQ
  line for it, which follows at the next event that updates the line. From `checkForLightpenIrqAtStartOfFrame()`, in the
  cycle function, it pulls the line at that cycle's end as a raster interrupt does.
- **VICE** (`vicii-lightpen.c`): `vicii_set_light_pen` delays a trigger from the CIA by one cycle and sets
  `x_extra_bits`, 1 on a chip without colour latency, which `vicii_trigger_light_pen_internal` adds to the halved X
  coordinate (lines 38 to 47 and 78); that function sets `triggered` before its check of the last line (lines 62 to 73),
  so an edge there after the line's first cycle uses up the frame's trigger; its retrigger at the frame's start latches
  X `0xd1`, 209, on a chip of 63 cycles a line (lines 81 to 98); and it sets the interrupt with
  `vicii_irq_lightpen_set()` (lines 105 to 107), in another file this summary did not read. This summary did not compare
  VICE's X coordinate with the oracle's; VICE's `VICII/lp-trigger` programs check it.

## The frame's texture, `VICII.h` and `VICII.cpp`

- **The textures.** The VIC-II holds a ring `emuTex[NUM_TEXTURES]` (`VICII.h` lines 740 and 756) of `Texture`s, each 520
  by 312 `u32` texels (`Constants.h` lines 106 and 103, `Texture.h` lines 20 and 52). A pixel is stored in the active
  one as `rgbaTable[color]` (`COLORIZE`, `VICII.h` lines 1605 and 1606), one of the 16 RGBA colours that the public
  `getColor(isize nr)` returns (lines 743 and 1135).
- **The last finished frame.** `C64::endFrame()` adds 1 to `C64::frame` and calls `vic.endFrame()` (`C64.cpp` lines 1306
  to 1310), which, unless the frame ran headless (`VICII.cpp` line 715), makes the next texture the active one:
  `activeBuffer = (activeBuffer + 1) % NUM_TEXTURES` (line 729). `getStableBuffer(isize offset = 0)` returns the texture
  before the active one (lines 282 to 285). It is declared under `private:` (`VICII.h` lines 1141 and 1145), and
  `VideoPort`, a friend (line 155), returns it from `getTexture()` only `if (isPoweredOn())` (`VideoPort.cpp` lines 106
  to 123).
- **The window.** The cycle functions draw only in cycles 14 to 61 of lines 16 to 299 ("The drawing functions" above):
  the window that `PAL::FIRST_VISIBLE_LINE`, 16, `PAL::FIRST_VISIBLE_PIXEL`, 104, and `PAL::VISIBLE_PIXELS`, 384, name
  (`Constants.h` lines 55, 49 and 50), of `numVisibleLines()` lines (`VICII.h` line 1117), 284 for each PAL revision
  (lines 178, 190 and 202).

## The sprites, `VICII.cpp`, `VICIICycles.cpp`, `VICIIMemory.cpp` and `VICIISprites.cpp`

- **State.** `SpriteSR` (`VICII.h` lines 92 to 115) holds a sprite's 24-bit shift register `data`, the bytes `chunk1` to
  `chunk3`, `mcFlop`, `expFlop` and `colBits`. Lines 486 to 498 and 595 to 624 hold `spriteSr[8]`, `spriteSrActive`, the
  two collision registers, `mc[8]`, `mcbase[8]`, `spritePtr[8]`, `spriteDisplay`, `spriteDisplayDelayed`,
  `spriteDmaOnOff`, `expansionFF` and `cleared_bits_in_d017`. A hard reset sets `mcbase[i]` to `0x3F` on the 656x
  (`VICII.cpp` line 58).
- **The marks** (`VICII.cpp`). `turnSpriteDmaOff()` (lines 589 to 616), in `cycle16`, takes each sprite whose bit of
  `expansionFF` is set, its DMA on or off: `mcbase[i] = mc[i]`, or `(0b101010 & (mcbase[i] & mc[i])) | (0b010101 &
  (mcbase[i] | mc[i]))` where its bit of `cleared_bits_in_d017` is set, which `cycle15` clears (`VICIICycles.cpp` line
  426); it clears the DMA bit where `mcbase[i] == 63`. `turnSpriteDmaOn()` (lines 619 to 636), in `cycle55` and
  `cycle56`, takes `risingEdges = ~spriteDmaOnOff & (reg.current.sprEnable & compareSpriteY())`, where
  `compareSpriteY()` (lines 577 to 586) compares each `sprY[i]` with `yCounter & 0xFF`: it sets `mcbase[i] = 0` for each
  and ORs them into `spriteDmaOnOff` and `expansionFF`. `turnSpritesOnOrOff()` (lines 639 to 653), in `cycle58`, sets
  `mc[i] = mcbase[i]` for every sprite, ORs `reg.current.sprEnable & compareSpriteY()` into `spriteDisplay` and ANDs it
  with `spriteDmaOnOff`.
- **The accesses** (`VICIICycles.cpp`). `pAccess` stores the pointer always (line 1082). `sAccess1` (line 826) runs at
  the start of the function of the cycle after the p-access: with the DMA on it reads `spritePtr[sprite] | mc[sprite]`
  into `dataBusPhi2` only `if (BApulledDownForAtLeastThreeCycles())` (line 834) and increments `mc` modulo 64 either
  way; then `chunk1 = dataBusPhi2`, DMA on or off. `sAccess2` (line 850) reads into `dataBusPhi1` and increments `mc`
  with the DMA on, reads `0x3FFF` without, and sets `chunk2`. `sAccess3` (line 877), at the start of the next function,
  does as `sAccess1` without the BA test and sets `chunk3`. A byte that is not read is `dataBusPhi2` as `END_CYCLE` or
  the CPU's access to a VIC-II register left it (`peek` line 301, `poke` line 460).
- **The third cycle of BA low.** `baLine.delayed()` (`TimeDelayed.h` lines 137 to 144) returns the value written last
  once the CPU's clock (`VICII.cpp` line 40) is 3 or more past the write, which `updateBA` makes in the function of the
  first cycle of BA low. So it is not 0 from the function three cycles later: the fourth cycle of BA low for `cAccess`,
  made in its own cycle's function, and the third for `sAccess1`, made in the function of the cycle after the p-access.
  Bauer has "After 3 cycles, AEC stays low during the second clock phase" ([vic-ii-bauer.md](vic-ii-bauer.md), 2.4.3),
  and VICE counts "3 cycles before allowing any Phi2 accesses" ([vic-ii-models.md](vic-ii-models.md)).
- **The registers** (`VICIIMemory.cpp`). `peek` of `$D01E` and of `$D01F` returns the collision register and sets its
  bit of `delay` (lines 236 to 246); `processDelayedActions()` then clears the register (`VICII.cpp` lines 774 to 779),
  at the end of the function of the cycle after the read. `spypeek` sets no bit (lines 400 to 406), and `poke` returns
  at once for both (lines 584 to 587). `poke` of `$D017` (lines 541 to 550) is `reg.current.sprExpandY = value;
  cleared_bits_in_d017 = (~value) & (~expansionFF);`, then `expansionFF |= ~value;`.
- **Drawing and collisions** (`VICIISprites.cpp`). `drawSpritesSlowPath()` calls `updateSpriteShiftRegisters()` (line
  181), which loads `data` from the three chunks for the sprite of `isSecondDMAcycle` (`VICII.cpp` lines 655 to 674).
  `checkCollisions()` (lines 325 to 351) sets a sprite-background collision only where the pixel's `zBuffer` has bit
  `0x10`, which a foreground pixel of the graphics alone sets (`DEPTH_FG`, `VICIITypes.h` line 58). Section 18 of
  [vic-ii.md](../designs/vic-ii.md) ports `drawSpritesSlowPath()` (lines 145 to 232), `drawSpritePixel()` (lines 235 to
  322) and `SET_SPRITE_PIXEL` (`VICII.h` lines 1627 to 1632), read 2026-12-13.

## What this summary did not read

- The cycle functions' bodies for the sprite cycles 59 to 65, `drawSpritesFastPath` and `drawSpriteNr` of
  `VICIISprites.cpp`, and `Memory.cpp`'s use of `dataBusPhi1` for an open-bus read.
- Whether `VICII::cycle1` runs at the first or the last cycle of a line relative to the C64's `rasterCycle` counter beyond
  the loop of [virtualc64-c64-loop.md](virtualc64-c64-loop.md): `endScanline()` sets `rasterCycle = 1`, and `cycle1` is the
  function at index 1.
