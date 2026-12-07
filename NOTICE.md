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
  ported file carries it in full below the project's header.
- **Use:** the source the 6510 is ported from
  ([ADR-1017](docs/decisions/1017-the-6510-is-ported-from-peddle.md)).
- **Files from it:** none.

### VirtualC64

- **What:** a Commodore 64 emulator by Dirk W. Hoffmann. <https://github.com/dirkwhoffmann/VirtualC64>
- **Version:** v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`.
- **Licence:** its core's source files are dual-licensed, `GPL-3.0-or-later OR MPL-2.0`, by their headers; the
  project takes them under GPL-3.0-or-later. Its root `LICENSE` names MPL-2.0 for the core, MIT for Peddle and
  GPL-2.0-or-later for its copy of reSID.
- **Use:** the first source each chip is ported from, and the reference oracle the emulator's traces are compared
  with. The oracle is fetched and built by `tools/oracle/`; nothing of it is committed.
- **Files from it:** none.

### VICE

- **What:** the Versatile Commodore Emulator, by the VICE team. <https://github.com/VICE-Team/svn-mirror>, a mirror
  of <https://svn.code.sf.net/p/vice-emu/code/>
- **Version:** tag 3.10.0, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`.
- **Licence:** GPL-2.0-or-later for the source files the project may port: each of the 526 files audited at that tag
  says "either version 2 of the License, or (at your option) any later version"
  ([ADR-1019](docs/decisions/1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md)). Its
  `COPYING` is the GPL's version 2. Its files name their authors in "Written by" lines and point to `vice/README`
  for the copyright notice.
- **Use:** the second source for a chip's behaviour; its `x64sc` as a second opinion by screenshot; the debug
  cartridge's contract; the tables its files and manual publish, re-expressed in `docs/lookups/`.
- **Files from it:** none ported. `docs/lookups/vic-cycles.ts`, `docs/lookups/roms.ts`,
  `docs/lookups/cartridge-types.ts` and `docs/lookups/file-formats.ts` hold facts read from its sources and manual.

## Code the Project Compiles In

### libresidfp (reSIDfp)

- **What:** the reSIDfp SID engine, a fork of Dag Lem's reSID 0.16. Copyright Dag Lem, Antti Lankila and Leandro
  Nini. <https://github.com/libsidplayfp/libresidfp>
- **Version:** v1.3.0, commit `5393471a02a505ff43aa710148b2d35289b72c31`.
- **Licence:** GPL-2.0-or-later.
- **Use:** the SID, compiled unmodified to WebAssembly and kept under `packages/sid-wasm/vendor/libresidfp/` with its
  `COPYING` and README.
- **Files from it:** none.

### reSID

- **What:** the SID engine by Dag Lem. <https://github.com/libsidplayfp/resid>
- **Licence:** GPL-2.0-or-later, by its file headers.
- **Use:** read for the envelope, the waveforms and the filter. Not compiled in.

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

- **What:** a game for the C64 by Marcin Polewski. <https://github.com/polewskm/c64-tank-wars>
- **Version:** v1.4.0, commit `1115cffd961d1279ee3c82e32e87e30cb1fb1ecf`.
- **Licence:** MIT.
- **Use:** the first program of the site's library
  ([ADR-1013](docs/decisions/1013-library-programs-are-fetched-at-build-time-from-a-locked-manifest.md)), fetched at
  build time from its release, and an end-to-end test.
- **Files from it:** none.

## Data Copied as Facts

### Palettes: Colodore, Pepto and VICE

- **What:** the sixteen RGB values of four palettes. Colodore, <https://www.colodore.com/>; Pepto's model of the
  VIC-II's colours, <https://www.pepto.de/projects/colorvic/>; and VICE's palette files `colodore.vpl`,
  `pepto-pal.vpl`, `pepto-ntsc.vpl` and `vice.vpl`, from which the values are read.
- **Licence:** none of the three states terms for the values. They are copied as facts and credited here
  ([ADR-1020](docs/decisions/1020-the-palettes-rgb-values-are-copied-as-facts.md)).
- **Files from it:** `docs/lookups/palettes.ts`.

### ROM checksums

- **What:** the part numbers, sizes, SHA-1 and CRC32 of known dumps of Commodore's ROMs, read from VICE's sources and
  the images it ships. The images are Commodore's, and none is committed, shipped or downloaded.
- **Files from it:** `docs/lookups/roms.ts`.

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
- perfect6502 by Michael Steil, MIT, and the visual6502 simulator by Brian and Barry Silverman: read, not run.
- The VICE manual's chapter on file formats, after Peter Schepers' format documents, and the High Voltage SID
  Collection's "SID file format description".
- Commodore's datasheets of the 6510, the 6526 and the 6581.
- C64-Wiki, Wikipedia, C64 OS and "Elite on the BBC", for facts cross-checked against the sources above.

## Tools

- **wasi-sdk,** Apache-2.0: the toolchain that compiles the SID module
  ([ADR-1010](docs/decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md)). The licences of the
  libraries it links into the module are listed here by the story that first ships the module.

## Not Used

- **ty64:** it publishes no source and no licence, and nothing from it is used.
- **Commodore's ROMs:** never committed, shipped or downloaded; users supply their own
  ([ADR-1011](docs/decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)).
