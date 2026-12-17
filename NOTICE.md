# Notices

NCode C64 is licensed under GPL-3.0-or-later; [LICENSE.txt](LICENSE.txt) holds the licence's text. It builds on the
work of the projects and authors below, each under its own terms. [docs/references.md](docs/references.md) has the
URL and the version or commit of every source, and
[ADR-1000](docs/decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md) and
[ADR-1009](docs/decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md) say what each licence lets the
project do and where each kind of file lives.

A plan that ports, compiles in or ships something from a source adds the files that come from it to that source's
entry here, in the same pull request. The site's build writes `licenses.txt` from this file.

## Code the Project Ports

### Peddle

- **What:** the MOS 65xx CPU emulator of VirtualC64, by Dirk W. Hoffmann. <https://github.com/dirkwhoffmann/Peddle>
- **Version:** the copy in `VCCore/Components/CPU/Peddle/` of VirtualC64 v6.2, commit
  `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`.
- **Licence:** MIT. Its files say "Copyright (C) Dirk W. Hoffmann" and "Published under the terms of the MIT
  License", and do not hold the licence's text: the text is the `LICENSE` file of Peddle's repository, and each
  ported file carries it in full below the project's header. It is quoted in full below too, since the site's
  minified bundle keeps no comment.
- **Use:** the source the 6510 is ported from
  ([ADR-1017](docs/decisions/1017-the-6510-is-ported-from-peddle.md)).
- **Files from it:** `packages/core/src/cpu/cpu.ts`.

The `LICENSE` file of Peddle's repository at commit `dc8ec1246076ee13a8235eaab689646f3fc72b06`, in full, as
`packages/core/src/cpu/cpu.ts` quotes it:

```text
MIT License

Copyright (c) 2022 Dirk Hoffmann

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### VirtualC64

- **What:** a Commodore 64 emulator by Dirk W. Hoffmann. <https://github.com/dirkwhoffmann/VirtualC64>
- **Version:** v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`.
- **Licence:** its core's source files are dual-licensed, `GPL-3.0-or-later OR MPL-2.0`, by their headers; the
  project takes them under GPL-3.0-or-later. Its root `LICENSE` names MPL-2.0 for the core, MIT for Peddle and
  GPL-2.0-or-later for its copy of reSID.
- **Use:** the first source each chip is ported from, and the reference oracle the emulator's traces are compared
  with. The oracle is fetched and built by `tools/oracle/`; nothing of it is committed.
- **Files from it:** `packages/core/src/vic/vic.ts`, whose logic is ported from `VICII.cpp`, `VICII.h`,
  `VICIICycles.cpp`, `VICIIMemory.cpp`, `VICIIDraw.cpp` and, for the sprites' pixels and their collisions, the slow path
  of `VICIISprites.cpp` of `VCCore/Components/VICII/`, used under GPL-3.0-or-later;
  `packages/core/src/memory/bank-map.ts` and `packages/core/src/memory/c64-bus.ts`, whose logic is ported from
  `Components/Memory/Memory.cpp`, `Components/CPU/CPU.cpp` and `Components/VICII/VICIIMemory.cpp` of `VCCore/`, used
  under GPL-3.0-or-later; `packages/core/src/cia/cia.ts`, but for its serial register, which follows
  VICE, `packages/core/src/cia/cia1.ts` and `packages/core/src/cia/cia2.ts`, whose logic is ported from
  `Components/CIA/CIA.cpp`, `Components/CIA/CIARegs.cpp` and `Components/CIA/TOD.cpp` of `VCCore/`, `cia2.ts` also
  following the wiring in `Components/VICII/VICIIMemory.cpp`, `Ports/SerialPort.cpp` and `Components/C64.cpp` of
  `VCCore/`, used under GPL-3.0-or-later; `tools/oracle/patches/` holds the lines its one patch changes in two of the
  core's CMake files, used under GPL-3.0-or-later
  ([ADR-1009](docs/decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md), item 2).

### VICE

- **What:** the Versatile Commodore Emulator, by the VICE team. <https://github.com/VICE-Team/svn-mirror>, a mirror
  of <https://svn.code.sf.net/p/vice-emu/code/>
- **Version:** tag 3.10.0, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`; `vice/src/core/ciacore.c` at tag r46514,
  commit `f29db75f4810308875cfe4b37351b03ac30c949d`.
- **Licence:** GPL-2.0-or-later for the source files the project may port: each of the 526 files audited at that tag
  says "either version 2 of the License, or (at your option) any later version"
  ([ADR-1019](docs/decisions/1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md)), and so does
  `vice/src/core/ciacore.c` at tag r46514, whose header [docs/references/vice.md](docs/references/vice.md) quotes. Its
  `COPYING` is the GPL's version 2. Its files name their authors in "Written by" lines and point to `vice/README` for
  the copyright notice, which gives VICE as a whole the same clause and is quoted in full below, as
  [docs/references/vice.md](docs/references/vice.md) also quotes it.
- **Use:** the second source for a chip's behaviour; its `x64sc` as a second opinion by screenshot; the debug
  cartridge's contract; the tables its files and manual publish, re-expressed in `docs/lookups/`.
- **Files from it:** the serial register of `packages/core/src/cia/cia.ts`, ported from `vice/src/core/ciacore.c`
  (written by Andre Fachat, with patches by Ettore Perazzoli, Andreas Boose, Alexander Bluhm and Olaf Seibert), used
  under GPL-3.0-or-later. `packages/core/src/lookups/vic-cycles.ts`, `packages/web/src/lookups/pixel-aspect.ts`,
  `packages/web/src/lookups/roms.ts`, `docs/lookups/cartridge-types.ts` and `docs/lookups/file-formats.ts` hold facts
  read from its sources and manual.

The copyright notice in `vice/README` at that tag, in full:

```text
 VICE, the Versatile Commodore Emulator

    Core Team Members:
    1999-2025 Pottendo
    2005-2025 Marco van den Heuvel
    2007-2025 Fabrizio Gennari
    2009-2025 Groepaz
    2009-2025 Errol Smith
    2009-2025 Ingo Korb
    2010-2025 Olaf Seibert
    2011-2025 Marcus Sutton
    2011-2025 Kajtar Zsolt
    2016-2025 AreaScout
    2016-2025 Bas Wassink
    2017-2025 Michael C. Martin
    2018-2025 Christopher Phillips
    2019-2025 David Hogan
    2020-2025 Empathic Qubit
    2020-2025 Roberto Muscedere
    2021-2025 June Tate-Gans
    2021-2025 Pablo Roldan

    Inactive/Ex Team Members:
    2011-2016 Stefan Haubenthal
    2015-2016 BSzili
    1999-2016 Andreas Matthies
    2007-2015 Daniel Kahlin
    2012-2014 Benjamin 'BeRo' Rosseaux
    2011-2014 Ulrich Schulz
    2011-2014 Thomas Giesel
    2008-2014 Antti S. Lankila
    2006-2014 Christian Vogelgsang
    1998-2014 Dag Lem
    2000-2011 Spiro Trikaliotis
    2007-2011 Hannu Nuotio
    1998-2010 Andreas Boose
    1998-2010 Tibor Biczo
    2007-2010 M. Kiesel
    1999-2007 Andreas Dehmel
    2003-2005 David Hansel
    2000-2004 Markus Brenner
    1999-2004 Thomas Bretz
    1997-2001 Daniel Sladic
    1996-2001 Andre Fachat
    1996-1999 Ettore Perazzoli
    1993-1994, 1997-1999 Teemu Rantanen
    1993-1996 Jouko Valta
    1993-1994 Jarkko Sonninen

    Translation Team Members:
    2009-2017 Mikkel Holm Olsen
    2000-2017 Pottendo
    2011-2017 Manuel Antonio Rodriguez Bas
    2004-2017 Paul Dube
    2006-2017 Czirkos Zoltan
    2006-2017 Karai Csaba
    2001-2017 Andrea Musuruane
    2011-2016 Jesse Lee
    2005-2017 Marco van den Heuvel
    2011-2017 Jarek Sobolewski
    2010-2017 Michael Litvinov
    2000-2017 Peter Krefting
    2008-2017 Emir Akaydin

  This program is free software; you can redistribute it and/or
  modify it under the terms of the GNU General Public License as
  published by the Free Software Foundation; either version 2 of the
  License, or (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  GNU General Public License for more details.

  You should have received a copy of the GNU General Public License
  along with this program; if not, write to the Free Software
  Foundation, Inc., 59 Temple Place, Suite 330, Boston, MA
  02111-1307  USA

 The ROM files in the `C128', `C64', `CBM-II', `DRIVES', `PET', `PLUS4'
 `PRINTER' and `VIC20' directories are Copyright C by Commodore
 Business Machines.

 The ROM files in the `C64DTV` directory are Copyright C by Commodore
 Business Machines, as well as Mammoth Toys, a division of nsi ltd.,
 Digital Concepts DC studios inc., Ironstone Partners ltd., and
 Toy:Lobster company ltd.
```

## Code the Project Compiles In

### libresidfp (reSIDfp)

- **What:** the reSIDfp SID engine, a fork of Dag Lem's reSID 0.16. Copyright Dag Lem, Antti Lankila and Leandro
  Nini. <https://github.com/libsidplayfp/libresidfp>
- **Version:** v1.3.0, commit `5393471a02a505ff43aa710148b2d35289b72c31`.
- **Licence:** GPL-2.0-or-later.
- **Use:** the SID, compiled unmodified to WebAssembly and kept under `packages/sid-wasm/vendor/libresidfp/` with its
  `COPYING`, `README.md` and `AUTHORS`. `node tools/vendor-libresidfp.mjs --update` took the files from the commit
  above, and `pnpm run lint` checks them against `packages/sid-wasm/vendor/libresidfp.lock.json`.
- **Files from it:** every file in `packages/sid-wasm/vendor/libresidfp/`: its `src/` tree, `COPYING`, `README.md` and
  `AUTHORS`; and `siddefs-fp.h` and `residfp/sidversion.h` in `packages/sid-wasm/vendor/libresidfp-generated/`, made
  from its `src/siddefs-fp.h.in` and `src/residfp/sidversion.h.in` with the values its `configure.ac` gives a release
  build.

### The wasi-sdk's libraries in the SID module

- **What:** the parts of wasi-libc (<https://github.com/WebAssembly/wasi-libc>), libc++ and libc++abi
  (<https://github.com/llvm/llvm-project>) that wasi-sdk 35 links into `packages/sid-wasm/dist/sid.wasm`: 21 members
  of `libc.a`, 2 of `libc++.a`, 6 of `libc++abi.a` and `crt1-reactor.o`, and no member of compiler-rt's builtins, by
  the link map of the module's first build, measured 2026-12-16 with wasi-sdk 35.0; no CI job measures it.
- **Version:** the release `wasi-sdk-35`, commit `cd0673eeb91c404ee808e4215dbc157ee9a5cca4`, which builds wasi-libc at
  commit `1b72a152edb329d7b8400d03d5db85ede3dd13ac` and LLVM at commit `5b10d2d74929eae78912771222c9855af97496f4`. The
  SDK's archive holds no licence file, so each text is read at those commits.
- **Licence:** by component, as each licence text says at those commits:
  - musl (`strcmp`, `tanh`, `scalbn` and the `__math_*` helpers): MIT, "Copyright © 2005-2020 Rich Felker, et al.", in
    `libc-top-half/musl/COPYRIGHT` of wasi-libc.
  - FreeBSD's msun math in musl (`sin`, `__sin`, `__cos`, `__rem_pio2`, `__rem_pio2_large`, `expm1` and `log1p`):
    "Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved." and "Permission to use, copy, modify, and
    distribute this software is freely granted, provided that this notice is preserved.", in each file's header.
  - Arm's optimized routines in musl (`exp`, `exp_data`, `pow` and `pow_data`): MIT, "Copyright (c) 2018, Arm
    Limited.", in each file's header.
  - dlmalloc (`malloc` and `free`): CC0-1.0, by Doug Lea, in `dlmalloc/src/malloc.c` of wasi-libc.
  - wasi-libc's own code (`sbrk` and `crt1-reactor.o`): Apache-2.0 WITH LLVM-exception, Apache-2.0 or MIT, at the
    licensee's choice, in `LICENSE` at the root of wasi-libc; the project takes it under Apache-2.0 WITH LLVM-exception,
    whose text LLVM's two licence files hold.
  - cloudlibc (`errno`): BSD-2-Clause, "Copyright (c) 2015-2017 Nuxi (https://nuxi.nl/) and contributors.", in
    `libc-bottom-half/cloudlibc/LICENSE` of wasi-libc.
  - libc++ (`memory.cpp`, `functional.cpp` and the templates of its headers) and libc++abi (its handlers, its type
    information, and `new` and `delete`): Apache-2.0 WITH LLVM-exception, in `libcxx/LICENSE.TXT` and
    `libcxxabi/LICENSE.TXT` of LLVM; the exception lets code embedded by compiling be redistributed without the
    licence's attribution conditions. Each file also holds the Legacy LLVM License, under which the library is dual
    licensed under the University of Illinois/NCSA Open Source License and the MIT License.
- **Use:** linked into the module by `node tools/build-sid.mjs`; none of their code is committed. The site's build
  writes their licence texts into `licenses.txt`, after this file, from the copies that Files from it names.
- **Files from it:** `packages/sid-wasm/vendor/wasi-sdk-licenses/`, which holds four licence texts as they are at the
  commits above: `musl-COPYRIGHT`, wasi-libc's `libc-top-half/musl/COPYRIGHT`, musl's MIT License, which also names the
  Sun Microsystems and Arm Limited copyrights of its math code; `cloudlibc-LICENSE`, wasi-libc's
  `libc-bottom-half/cloudlibc/LICENSE`, the BSD-2-Clause; and `libcxx-LICENSE.TXT` and `libcxxabi-LICENSE.TXT`, LLVM's
  `libcxx/LICENSE.TXT` and `libcxxabi/LICENSE.TXT`, the Apache-2.0 WITH LLVM-exception. `test/web/vite-config.test.ts`
  checks each against its SHA-256 at those commits.

### reSID

- **What:** the SID engine by Dag Lem. <https://github.com/libsidplayfp/resid>
- **Licence:** GPL-2.0-or-later, by its file headers.
- **Use:** read for the envelope, the waveforms and the filter. Not compiled in.

## Packages the Page Bundles

The page's build bundles these packages into its JavaScript and writes `third-party-licenses.md` beside it, which
names each bundled package with its version and holds its licence text. `packages/web/package.json` pins the ones the
page names; `pnpm-lock.yaml` pins the rest.

- **React and React DOM** 19.3.1, MIT, Copyright Meta Platforms, Inc. and affiliates, with `scheduler` and `react-is`,
  MIT: the page's components. <https://github.com/facebook/react>
- **MUI Material** 9.6.0, MIT, Copyright Call-Em-All, with `@mui/system`, `@mui/utils`, `@mui/private-theming` and
  `@mui/styled-engine`, MIT: the page's controls and theme. <https://github.com/mui/material-ui>
- **Emotion**, `@emotion/react` 11.14.0 and `@emotion/styled` 11.14.1, MIT, Copyright Emotion team and other
  contributors, with the Emotion packages they use, MIT: the styles MUI writes. <https://github.com/emotion-js/emotion>
- **`@babel/runtime`, `clsx` and `stylis`,** MIT, and **`hoist-non-react-statics`,** BSD-3-Clause, Copyright Yahoo!
  Inc.: helpers MUI and Emotion use.

## Files the Site Ships

### MEGA65 Open ROMs

- **What:** free replacements for the C64's KERNAL, BASIC and character ROMs. Copyright Paul Gardner-Stephen, 2019,
  and Roman Standzikowski (FeralChild64), 2019-2021. <https://github.com/MEGA65/open-roms>
- **Version:** commit `ad178dbe4d48cd6a317737a8e0e7e662f7e33d32`.
- **Licence:** LGPL-3.0-or-later; some BASIC files are under the MIT License, Copyright (c) Microsoft Corporation,
  as those files note.
- **Use:** the built-in free ROM profile
  ([ADR-1012](docs/decisions/1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md)): its generic
  KERNAL, BASIC and character images, fetched at build time and shipped as separate files beside the site, with their
  licence texts and a link to their source.
- **Files from it:** none.

### C64 Tank Wars

- **What:** a game for the C64 by Marcin Polewski. <https://github.com/NCodeGroup/c64-tank-wars>
- **Version:** v1.4.0, commit `1115cffd961d1279ee3c82e32e87e30cb1fb1ecf`.
- **Licence:** MIT.
- **Use:** the first program of the site's library
  ([ADR-1013](docs/decisions/1013-library-programs-are-fetched-at-build-time-from-a-locked-manifest.md)), fetched at
  build time from its release, and an end-to-end test.
- **Files from it:** none.

### NCode Brand

- **What:** NCode's look, by NCode Group: the data of its MUI theme, its stylesheet of fonts and its two typefaces.
  <https://github.com/NCodeGroup/brand>
- **Version:** the release v0.28.0, whose archive `brand-0.28.0.tar.gz`, SHA-256
  `4e90ce707b9dee21498b875ccd8ade9487ff9099c1802ef55fccaa133bd2a65a`, carries an attestation that its `publish.yml`
  built it for the tag.
- **Licence:** the theme's data, the stylesheet and `vendor-brand.mjs` are Apache-2.0, Copyright NCode Group, as the
  release's `LICENSE.txt` and `COPYRIGHT.txt` say. Instrument Sans, Copyright 2022 The Instrument Sans Project
  Authors, and Martian Mono, Copyright 2020 The Martian Mono Project Authors, are under the SIL Open Font License 1.1,
  whose texts are vendored beside the fonts and shipped beside them in the build's `assets/`. The names NCode and NCode
  Group are trademarks of NCode Group, which the files' licences do not cover.
- **Use:** the page's theme and typefaces, never the C64's screen
  ([ADR-0095](docs/decisions/project-template/0095-a-web-frontend-uses-typescript-react-and-mui-and-a-documentation-site-uses-starlight.md),
  item 3). `vendor-brand.mjs` took the files from the release once it verified the archive's attestation, and
  `pnpm run lint` checks them against `brand.lock.json`; another release is taken with
  `node packages/web/vendor/brand/vendor-brand.mjs --update <version> --lock packages/web/vendor/brand/brand.lock.json`.
- **Files from it:** every file in `packages/web/vendor/brand/` but `brand.lock.json`: `vendor-brand.mjs`,
  `LICENSE.txt` and `COPYRIGHT.txt`; `mui/instrument.json` and `css/fonts.css`, Apache-2.0; and the six `.woff2` files
  in `fonts/`, OFL-1.1, with `fonts/OFL-Instrument-Sans.txt` and `fonts/OFL-Martian-Mono.txt`.

## Data Copied as Facts

### Palettes: Colodore, Pepto and VICE

- **What:** the sixteen RGB values of four palettes. Colodore, <https://www.colodore.com/>; Pepto's model of the
  VIC-II's colours, <https://www.pepto.de/projects/colorvic/>; and VICE's palette files `colodore.vpl`,
  `pepto-pal.vpl`, `pepto-ntsc.vpl` and `vice.vpl`, from which the values are read.
- **Licence:** none of the three states terms for the values. They are copied as facts and credited here
  ([ADR-1020](docs/decisions/1020-the-palettes-rgb-values-are-copied-as-facts.md)).
- **Files from it:** `packages/web/src/lookups/palettes.ts`.

### ROM checksums

- **What:** the part numbers, sizes, SHA-1 and CRC32 of known dumps of Commodore's ROMs, read from VICE's sources and
  the images it ships, and checked against the ROM definitions of MAME (<https://github.com/mamedev/mame>, tag
  `mame0289`), whose `c64.cpp` and `c1541.cpp` are BSD-3-Clause, copyright Curt Coder. Only the hashes are used, as
  facts. The images are Commodore's, and none is committed, shipped or downloaded.
- **Files from it:** `packages/web/src/lookups/roms.ts`.

## Test Suites the Project Runs

Each is fetched at a pinned commit by a script and checked against SHA-256 hashes; none is committed or
redistributed.

| Suite | Author | Licence | Pin |
| --- | --- | --- | --- |
| [SingleStepTests 65x02](https://github.com/SingleStepTests/65x02), set `6502/v1` | Thomas Harte and others | MIT | `2f6980a2d95757486c7bee24355c360e40e2a224` |
| [6502 functional test](https://github.com/Klaus2m5/6502_65C02_functional_tests) | Klaus Dormann | GPL-3.0-or-later | `7954e2dbb49c469ea286070bf46cdd71aeb29e4b` |
| C64 Emulator Test Suite 2.15, in [VICE-testprogs](https://github.com/libsidplayfp/VICE-testprogs) | Wolfgang Lorenz | Public domain, by its own headers | `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` |
| [VICE's test programs](https://sourceforge.net/p/vice-emu/code/HEAD/tree/testprogs/), through the mirror [VICE-testprogs](https://github.com/libsidplayfp/VICE-testprogs) | The VICE team and the programs' authors | No licence file; each program has its own header or none | `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` |

## Documents the Design Rests On

Read, cited and quoted a sentence at a time; no table or passage is copied whole, and the lookups hold their facts
re-expressed. [docs/references.md](docs/references.md) lists each with its version and terms.

- John West and Marko Makela, "Documentation for the NMOS 65xx/85xx Instruction Set" (64doc).
- groepaz/solution, "NMOS 6510 Unintended Opcodes - no more secrets".
- Christian Bauer, "The MOS 6567/6569 video controller (VIC-II) and its application in the Commodore 64".
- Thomas Giesel, "The C64 PLA Dissected", CC BY-SA 3.0.
- Wolfgang Lorenz, "A Software Model of the CIA6526".
- Sheldon Leemon, *Mapping the Commodore 64*.
- The NESdev wiki and the Visual6502 wiki, on the 6502's interrupts.
- perfect6502 by Michael Steil, MIT: read, and run once outside the repository to show RDY during reset; no file of it
  is in the repository.
- The visual6502 simulator by Brian and Barry Silverman: read, not run.
- The VICE manual's chapter on file formats, after Peter Schepers' format documents, and the High Voltage SID
  Collection's "SID file format description".
- Commodore's datasheets of the 6510, the 6526 and the 6581.
- C64-Wiki, Wikipedia, C64 OS and "Elite on the BBC", for facts cross-checked against the sources above.

## Tools

- **wasi-sdk** 35, Apache-2.0: the toolchain that compiles the SID module
  ([ADR-1010](docs/decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md)), fetched by
  `node tools/fetch-toolchains.mjs` from the release archive for the machine that `tools/toolchains.lock.json` pins,
  and never committed. The libraries it links into the module are under Code the Project Compiles In.

## Not Used

- **ty64:** it publishes no source and no licence, and nothing from it is used.
- **Commodore's ROMs:** never committed, shipped or downloaded; users supply their own
  ([ADR-1011](docs/decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)).
