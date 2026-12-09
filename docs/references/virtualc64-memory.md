# VirtualC64's memory, PLA banking and processor port (the port source of the C64's bus)

## Sources

- `VCCore/` of https://github.com/dirkwhoffmann/VirtualC64 at the pinned commit
  `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` (`v6.2`, [virtualc64.md](virtualc64.md)), read 2026-12-08. Fetched as
  `https://raw.githubusercontent.com/dirkwhoffmann/VirtualC64/9ca323a3d51a68aa7a888ad7d948fac8b26ac89a/VCCore/<file>`.
  Line numbers below are of those files at that commit. The files read and the SHA-256 of each:

  | File | Lines hold | SHA-256 |
  | --- | --- | --- |
  | `Components/Memory/Memory.cpp` | the bank map, power-on, `peek`, `poke`, `peekIO`, `pokeIO` | `c844cd6c97c102fd04af073db41e8dcb63898586fe0c646799a03f9dd8f0b6a2` |
  | `Components/Memory/Memory.h` | `ram`, `colorRam`, `rom`, what a reset keeps | `413be00f1992e6f09758c74f6bc5df728e6b49e876e71a2b266c3716f36f74f7` |
  | `Components/CPU/CPU.cpp` | `writePort`, `writePortDir`, `externalPortBits` | `f0a2bcb9a065d6de300db750cfb5f9246dd1910c52cf22035a77566067b81b19` |
  | `Components/CPU/CPU.h` | the discharge cycles, what a reset clears | `b21751717447490b09638b1bbe7d9bd12554efa4b11726987ab015fd47da1f41` |
  | `Components/CPU/CPUBase.cpp` | `_didReset` | `6455f994d3d50a6cc47a389ece4501e01e841f5111b7b499246a4ab36cc4ceaa` |
  | `Components/CPU/Peddle/PeddleExec_cpp.h` | `Peddle::reset` | `edc60821d73e91f892e425e31a33602d8f682558684acc1397f77f5bb76111ec` |
  | `Components/CPU/Peddle/PeddleMemory_cpp.h` | `readPort` | `75dcd3e36e2e77c9367aea63d95bab9b03105317a5f2a0db1e21b471c867b07e` |
  | `Components/VICII/VICIIMemory.cpp` | `setUltimax`, `memAccess` | `0187be68df03c62163c35e8737a4792fd3232a558e529c783ccf6ad08a9a5fcc` |
  | `Ports/ExpansionPort.cpp` | the expansion port with no cartridge | `41a2891ccfb886c8c38e0b4d2bb2248d65590f3028c4bfcd5b51d4fe82bb14a9` |
  | `Components/C64.cpp` | `C64::random` | `a7c2853a506410cbce544089d61239f240a80931db650ea5d155d3066bf5bd1d` |
  | `Infrastructure/Defaults.cpp` | the default RAM pattern | `4ff724b4c00beb7e52c913f4df1dd9489f7b4ee0c28eed925c26712c2c58296c` |
  | `Infrastructure/CoreComponent.cpp`, `Infrastructure/Serializable.h` | how a reset clears a component | `f2ebdd4f5931d6326972a5d2a1ee6e3b30482a444d17b02d9d0ae23c116159bc`, `8e1614cd14130cc3064ab49163dfe35bf15ef1858a3c5eff7dcdd4248b511f93` |

## Licence and headers

Every file above but the two `Peddle` files opens with the same header, lines 1 to 10 of `Memory.cpp`: "This file is
part of VirtualC64", "Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de", "This FILE is dual-licensed. You are free
to choose between: - The GNU General Public License v3 (or any later version) - The Mozilla Public License v2" and
`SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0`. The two `Peddle` files say "Published under the terms of the
MIT License". The bus takes logic from the dual-licensed files only, under GPL-3.0-or-later
([ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)); from the `Peddle` files it
takes two facts, the port's read rule and its value after a power-on reset.

## The bank map (`Memory.cpp`, lines 25 to 100)

The constructor builds `bankMap[32][16]`, the source of each 4 KB page for each configuration. The index is "x ==
(EXROM, GAME, CHAREN, HIRAM, LORAM)" (line 27), each bit 1 when its line is high. Page 0 is always `PP`, the processor
port; pages 1 to 7 take column 0 of `map[x]`, pages 8 and 9 column 1, `$A` and `$B` column 2, `$C` column 3, `$D` column
4, and `$E` and `$F` column 5. The 32 rows, lines 36 to 72, one letter per column: `R` RAM, `L` `CRTLO`, `H` `CRTHI`,
`B` BASIC, `C` `CHAR`, `K` KERNAL, `I` `IO`, `N` `NONE`.

| Index | Rows |
| --- | --- |
| 0 to 7 | `RRRRRR`, `RRRRRR`, `RRHRCK`, `RLHRCK`, `RRRRRR`, `RRRRIR`, `RRHRIK`, `RLHRIK` |
| 8 to 15 | `RRRRRR`, `RRRRCR`, `RRRRCK`, `RLBRCK`, `RRRRRR`, `RRRRIR`, `RRRRIK`, `RLBRIK` |
| 16 to 23 | `NLNNIH`, eight times |
| 24 to 31 | `RRRRRR`, `RRRRCR`, `RRRRCK`, `RRBRCK`, `RRRRRR`, `RRRRIR`, `RRRRIK`, `RRBRIK` |

Each row equals the table [c64-memory-map.md](c64-memory-map.md) derives from the PLA's product terms, for both values
of CHAREN, read at the configuration's LORAM, HIRAM, GAME and EXROM.

`updatePeekPokeLookupTables` (lines 209 to 227) computes the index as `(cpu.readPort() & 0x07) | exrom | game`, with
`game` 0x08 and `exrom` 0x10 when the line is high, sets Ultimax as `exrom && !game`, and copies the row into both
`peekSrc` and `pokeTarget`: reads and writes use the same row. `CPU::writePort` and `CPU::writePortDir` call it after
every write to `$01` or `$00`, so the next access sees the new banking.

## Reads (`Memory.cpp`, `peek`, lines 229 to 269, and `peekIO`, lines 302 to 352)

- `RAM`: `ram[addr]`. `BASIC`, `CHAR`, `KERNAL`: `rom[addr]`, one 64 KB array with each image at its own address.
- `PP`: `ram[addr]` from `$02`; `readPortDir()` at `$00` and `readPort()` at `$01`.
- `CRTLO`, `CRTHI`: `expansionPort.peek(addr)`, which returns 0 without a cartridge (`ExpansionPort.cpp`, lines 63 to
  66).
- `NONE`: `vic.getDataBusPhi1()`, the byte of the VIC-II's last first-phase access.
- `IO`, by `(addr >> 8) & 0xF`: 0 to 3 `vic.peek(addr & 0x003F)`; 4 to 7 the SID; 8 to `$B`
  `(colorRam[addr - 0xD800] & 0x0F) | (vic.getDataBusPhi1() & 0xF0)` (line 330); `$C` `cia1.peek(addr & 0x000F)`; `$D`
  `cia2.peek(addr & 0x000F)`; `$E` and `$F` `expansionPort.peekIO1` and `peekIO2`, which return
  `vic.getDataBusPhi1()` without a cartridge (`ExpansionPort.cpp`, lines 75 to 97, quoting Bauer: "Lesen von offenen
  Adressen liefert nämlich auf vielen C64 das zuletzt vom VIC gelesene Byte zurück").

So the oracle's open bus is its `dataBusPhi1` in three places: a `NONE` page, I/O 1 and I/O 2 without a cartridge, and
the upper four bits of a colour RAM read.

## Writes (`Memory.cpp`, `poke`, lines 453 to 494, and `pokeIO`, lines 529 to 591)

- `RAM`, `BASIC`, `CHAR`, `KERNAL`: `ram[addr] = value`, the RAM under a ROM.
- `PP`: `ram[addr]` from `$02`; `writePortDir` at `$00` and `writePort` at `$01`.
- `CRTLO`, `CRTHI`: `expansionPort.poke`, which without a cartridge writes `mem.ram[addr]` unless the machine is in
  Ultimax mode, and then drops the write (`ExpansionPort.cpp`, lines 106 to 113).
- `NONE`: nothing.
- `IO`: 0 to 3 `vic.poke(addr & 0x003F, value)`; 8 to `$B`
  `colorRam[addr - 0xD800] = (value & 0x0F) | (c64.random() & 0xF0)` (line 564), an upper nibble no read returns; the
  SID, the CIAs and I/O 1 and 2 their own chips.

## The processor port (`CPU.cpp`, lines 30 to 98; `PeddleMemory_cpp.h`, lines 142 to 146)

- Read: `$00` returns `reg.pport.direction`; `$01` returns
  `(reg.pport.data & reg.pport.direction) | (externalPortBits() & ~reg.pport.direction)`.
- `externalPortBits()` is `bit7 | bit6 | bit4 | bit3 | 0x07`: bits 0 to 2 "driven by a pull-up resistor"; bit 4 is 1
  unless the Datasette's PLAY key is down; bit 5 0, "driven by a pull-down resistor"; bits 3, 6 and 7 are 1 while
  `dischargeCycleBit<n> > cpu.clock`, "acts a a capacitor".
- `writePort(val)`: stores the data register, sets the Datasette's motor when bit 5 is an output, then
  `mem.ram[0x0001] = vic.getDataBusPhi1()` ("When writing to the port register, the last VICII byte appears"), then
  updates the banking.
- `writePortDir(val)`: each of bits 3, 6 and 7 that `val` makes an output gets `dischargeCycle = 0`; each that changes
  from output to input while its data bit is 1 gets `UINT64_MAX` for bit 3, which never discharges, and
  `cpu.clock + dischargeCyclesVICE` for bits 6 and 7. Then it stores the direction register,
  `mem.ram[0x0000] = vic.getDataBusPhi1()`, and updates the banking. A write to `$01` never changes a discharge cycle.
- `dischargeCyclesVICE` is 350,000 (`CPU.h`, line 69); `dischargeCyclesHOXS`, 246,312, is not used.

## Power-on and reset

- A reset first clears, to 0, every field a component's `serialize` lists before `if (isSoftResetter(worker)) return;`
  (`CoreComponent.cpp`, lines 243 to 255; `Serializable.h`, lines 656 to 677), then calls `_didReset(hard)`.
- The CPU lists `reg`, with `reg.pport.data` and `reg.pport.direction`, and the three discharge cycles before that line
  (`CPU.h`, lines 120 to 163), so every reset leaves the direction register, the data register and the charge at 0.
  `_didReset` runs `Peddle::reset()` on a power-on reset only (`CPUBase.cpp`, lines 162 to 173), which sets
  `reg = { }` and `reg.pport.data = 0xFF` (`PeddleExec_cpp.h`, lines 340 and 341).
- So after a power-on reset `$00` reads `$00` and the data register holds `$FF`, and after a soft reset both hold
  `$00`. Either way every line is an input and `$01` reads `externalPortBits()` with no charge and no PLAY key: `$17`.
- `Memory` lists `ram` and `colorRam` after that line (`Memory.h`, lines 116 to 123): a soft reset keeps them. A
  power-on reset fills `ram` with `config.ramPattern` and `colorRam` with `seed = c64.random(seed)` from `seed = 0`,
  one byte per address (`Memory.cpp`, lines 103 to 118). `C64::random(seed)` is the linear congruential generator
  `(1664525 * seed + 1013904223) mod 2^32` (`C64.cpp`, lines 2614 to 2624); the byte is its low eight bits: `$5F`,
  `$32`, `$E9`, `$34`, `$03`, `$86`, `$2D`, `$A8` for the first eight addresses.

## The RAM patterns (`Memory.cpp`, `eraseWithPattern`, lines 142 to 206)

The comment says the pattern differs across C64 models, that "By default, VirtualC64 utilizes the same patters as
VICE", which makes the four tests of VICE's `C64/raminitpattern` pass, and that the CCS pattern fails
`darkstarbbstest`. The default is `RamPattern::VICE` (`Defaults.cpp`, line 129).

- `VICE`: byte `i` is `$FF` when `(i & 0x6) == 0x2 || (i & 0x6) == 0x4`, else `$00`: `$00 $00 $FF $FF $FF $FF $00
  $00` repeated. Then every byte whose address has bit 14 set is inverted, `ram[i] ^= (i & 0x4000) ? 0xFF : 0x00`:
  `$4000-$7FFF` and `$C000-$FFFF`. The comment says "the 2nd and 3rd 16K bank are inverted"; the code inverts the
  second and the fourth. The project's bus, `C64Bus.powerOn()` in `packages/core/src/memory/c64-bus.ts`, and its test
  in `test/memory/c64-bus.test.ts` follow the code, not the comment.
- `CCS`: `(i & 0x40) ? 0x00 : 0xFF`, 64 bytes of `$FF` and 64 of `$00`.
- `ZEROES`, `ONES`: every byte `$00` or `$FF`. `RANDOM`: `std::mt19937` seeded from `std::random_device`, so not
  repeatable.

## The VIC-II's view (`VICIIMemory.cpp`, lines 20 to 64 and 618 to 639)

`memAccess(addr)` reads at `bankAddr | addr`, `addr` 14 bits and `bankAddr` the bank's base, `~cia2.getPA() & 0x03`
times 16 KB (line 122). Outside Ultimax, pages 1 and 9 are `CHAR` and read `mem.rom[0xC000 + addr]`, the character
ROM's byte at `$D000 + (addr & 0xFFF)`; every other page is RAM. In Ultimax, pages 3, 7, `$B` and `$F` are `CRTHI` and
read `expansionPort.peek(addrBus | 0xF000)`, 0 without a cartridge; every other page is RAM.

## What this summary did not read

The SID's and the CIAs' `peek` and `poke`, the cartridges' `peekRomL` and their kin, the Datasette, and
`VICII::switchBank`'s delay for the custom-IC glue logic of later boards: their own stories read them.
