# References

Every source the design, the lookups and the tests rest on: where it is, which version was read, under which terms,
and what the project uses it for. Each row links the summary in [references/](references/) that quotes it; a design
document or a plan cites the summary, never its own memory of the source.

All were read on 2026-12-06. "Open" in the last column is a licence question nobody has answered; the list at
[the end](#open-licence-questions) says what each one blocks. A fact a summary marks UNCONFIRMED is named where a
design document or [the lookups](lookups/README.md) uses it.

Where a summary pins the files it read by their SHA-256 or line count, as
[virtualc64-memory.md](references/virtualc64-memory.md) does, and the host refuses a scripted fetch, such as with a
Cloudflare challenge page in place of the file, the summary reads the same file from a mirror or the release archive,
such as the `VICE-Team/svn-mirror` repository on GitHub for VICE, checks the hash or line count there, and says which
copy it read and from where. A value no copy confirms is marked UNCONFIRMED.

In a Claude Code cloud session, `gh api repos/<owner>/<repo>` is refused for a public repository the session has no
attachment to, such as `mist64/c64ref` or `mist64/cbmsrc`, with HTTP 403 and "GitHub access to this repository is not
enabled for this session" (seen 2026-12-13); `git clone https://github.com/<owner>/<repo>.git` through the session's
proxy works, so a summary reads such a source from a clone in a scratch folder outside the repository and pins the
commit it gives.

## The CPU

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| Commodore Semiconductor Group, "6510 Microprocessor with I/O" datasheet | <http://archive.6502.org/datasheets/mos_6510_mpu.pdf> | No revision or date printed | Commodore's; no open licence | The port, reset, the vectors | [6510-cpu.md](references/6510-cpu.md) | Quoted briefly only |
| John West and Marko Makela, "Documentation for the NMOS 65xx/85xx Instruction Set" (64doc) | <https://ftp.funet.fi/pub/cbm/documents/chipdata/64doc> | `$Id: 64doc,v 1.8 1994/06/03` | "See README for copyright notice"; the README was not read | The bus access of every cycle, the opcode matrix, decimal mode, interrupts, the port | [6510-cpu.md](references/6510-cpu.md), [6510-interrupt-timing.md](references/6510-interrupt-timing.md), [6510-processor-port.md](references/6510-processor-port.md), [c64-memory-map.md](references/c64-memory-map.md) | Open (1) |
| groepaz/solution, "NMOS 6510 Unintended Opcodes - no more secrets" | <https://csdb.dk/release/?id=238036> | v0.98, 2023-12-24 | "free as in free beer. All rights reversed."; no formal licence | Every undocumented opcode, the unstable ones, JAM, the B flag | [6510-unintended-opcodes.md](references/6510-unintended-opcodes.md) | Open (1) |
| NESdev wiki, "CPU interrupts" | <https://nesdev.org/wiki/CPU_interrupts> | The page as fetched | None seen on the page | Edge and level detection, the poll, the branch delay, hijacking | [6510-interrupt-timing.md](references/6510-interrupt-timing.md) | Open (1) |
| Visual6502 wiki, "6502 Timing of Interrupt Handling" and "6502 Interrupt Recognition Stages and Tolerances" | <https://nesdev.org/wiki/Visual6502wiki/6502_Timing_of_Interrupt_Handling>, <https://nesdev.org/wiki/Visual6502wiki/6502_Interrupt_Recognition_Stages_and_Tolerances> | The pages as fetched | None seen | The same, from the transistor level | [6510-interrupt-timing.md](references/6510-interrupt-timing.md) | Open (1) |
| perfect6502, Michael Steil | <https://github.com/mist64/perfect6502> | `09fc542877a84318291aa42dab143a3e2c3db974` | MIT | A transistor-level 6502 to read, and run once outside the repository to show RDY during reset; no test runs it | [visual6502.md](references/visual6502.md) | — |
| visual6502 simulator, Brian and Barry Silverman | <https://github.com/trebonian/visual6502> | `d8ecc129b34e0eaf320e0400fcf33329475bdb1e` | Per file; `chipsim.js` is MIT-style, the data files were not checked | To read only | [visual6502.md](references/visual6502.md) | Not used in code |
| Peddle, Dirk W. Hoffmann | <https://github.com/dirkwhoffmann/Peddle>; the copy ported is `VCCore/Components/CPU/Peddle/` of VirtualC64 | VirtualC64 v6.2, `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` | MIT | The CPU's port source ([the CPU design](designs/cpu.md), D1) | [peddle.md](references/peddle.md) | — |
| 6510 processor port: VICE `c64mem.c` and `c64.h`; code198x, "6510: The C64's Custom Core" | <https://github.com/VICE-Team/svn-mirror/tree/main/vice/src/c64>, <https://code198x.com/vault/hardware/6510/> | VICE: the commit was not recorded | `c64mem.c`: GPL-2.0-or-later by its header at tag 3.10.0 ([vice.md](references/vice.md)); `c64.h` is outside that audit | The fading bits 6 and 7 | [6510-processor-port.md](references/6510-processor-port.md) | — |

## The reference emulators

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| VirtualC64, Dirk W. Hoffmann | <https://github.com/dirkwhoffmann/VirtualC64> | v6.2, `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` | Core files: `GPL-3.0-or-later OR MPL-2.0` by their headers; the root `LICENSE` says MPL-2.0; its reSID is GPL-2.0-or-later | The oracle, and the first port source of every chip; the order of its per-cycle loop and its interrupt and ready lines (read 2026-12-07), with its expansion port's and cartridges' pulls (read 2026-12-12); its VIC-II (read 2026-12-08); its memory, PLA banking and processor port (read 2026-12-08); its CIA and time-of-day clock (read 2026-12-08) | [virtualc64.md](references/virtualc64.md), [virtualc64-c64-loop.md](references/virtualc64-c64-loop.md), [virtualc64-c64-interrupts.md](references/virtualc64-c64-interrupts.md), [virtualc64-vicii.md](references/virtualc64-vicii.md), [virtualc64-memory.md](references/virtualc64-memory.md), [virtualc64-cia.md](references/virtualc64-cia.md) | Each port step quotes its file's header (ADR-1009) |
| VICE | <https://github.com/VICE-Team/svn-mirror> (mirror of <https://svn.code.sf.net/p/vice-emu/code/>) | Tag 3.10.0, `4d283a2e7dd59b7e378524878e81ecc7826b700c`; paths first read at r46514, `f29db75f4810308875cfe4b37351b03ac30c949d`, and re-checked at the tag 2026-12-08 | `COPYING` is GPL version 2; the 526 source files audited at the tag all say "either version 2 of the License, or (at your option) any later version" | The second port source; `x64sc` for differential screenshots; the debug cartridge's contract | [vice.md](references/vice.md) | Open (2) |
| ty64 | <https://ty64.krissz.hu/> | None published | None stated; no source published | Nothing: a public example only | [ty64.md](references/ty64.md) | Nothing is used |

## The VIC-II, clocks and video

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| Christian Bauer, "The MOS 6567/6569 video controller (VIC-II) and its application in the Commodore 64" | <https://www.cebix.net/VIC-Article.txt> | Revised edition of 2024-09-29 | None stated | The VIC-II's rules: accesses, bad lines, sprites, borders, interrupts; the clocks | [vic-ii-bauer.md](references/vic-ii-bauer.md), [clocks-and-video-standards.md](references/clocks-and-video-standards.md) | Open (1) |
| VICE `viciisc`: `vicii-chip-model.c`, `vicii-draw-cycle.c`, `vicii-cycle.c`, `vicii-resources.c`, `vicii-fetch.c` | <https://github.com/VICE-Team/svn-mirror/tree/main/vice/src/viciisc> | Tag 3.10.0, `4d283a2e7dd59b7e378524878e81ecc7826b700c`, read 2026-12-08, and `vicii-draw-cycle.c` and `vicii-fetch.c` again 2026-12-13; first read on branch `main` | GPL-2.0-or-later by the files' headers | The per-cycle tables of each model, which equal the lookup at the tag; what `viciisc` does with them in each cycle; the grey dots; the pixel at which a write to `$D011` or `$D016` shows, a held pair's colour and ECM in the g-access | [vic-ii-models.md](references/vic-ii-models.md) | — |
| C64-Wiki, "VIC" | <https://www.c64-wiki.com/wiki/VIC> | The page as fetched | Not seen | Revisions, the grey dots | [vic-ii-models.md](references/vic-ii-models.md) | Facts only |
| Wikipedia, "MOS Technology VIC-II" | <https://en.wikipedia.org/wiki/MOS_Technology_VIC-II> | The page as fetched | CC BY-SA 4.0 by Wikipedia's convention; the line was not seen | Revisions and process | [vic-ii-models.md](references/vic-ii-models.md) | Facts only |
| VICE `c64.h` and the manual's TAP table | <https://github.com/VICE-Team/svn-mirror> | Head `72b2ec50a890083ab94f228015bf18904d01298d`; `vice.texi` at `b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025` | `COPYING` is GPL version 2; `c64.h` is outside the audit of [vice.md](references/vice.md); the manual's text has no stated licence | Cycles per second, per line and per frame | [clocks-and-video-standards.md](references/clocks-and-video-standards.md) | Facts only |
| VICE `viciisc/vicii.c` and `arch/gtk3/opengl_renderer.c` | <https://github.com/VICE-Team/svn-mirror/blob/4d283a2e7dd59b7e378524878e81ecc7826b700c/vice/src/viciisc/vicii.c> | Tag 3.10.0, `4d283a2e7dd59b7e378524878e81ecc7826b700c`; read 2026-12-13 | GPL-2.0-or-later by their headers; `opengl_renderer.c` is under `src/arch/`, outside the audit of [vice.md](references/vice.md), and only its arithmetic is read | The pixel aspect ratio of each video standard, a pixel's width over its height | [pixel-aspect-ratio.md](references/pixel-aspect-ratio.md) | Facts only |
| Chris Pirazzi, "Programmer's Guide to Video Systems" | <https://lurkertech.com/lg/video-systems/> | The page as served 2026-12-13, last modified 2023-10-06 | "All text and images copyright 1999-2023 Chris Pirazzi unless otherwise indicated" | The lines a frame, the field rate and the square-pixel sampling of 480i/60 M and 576i/50 | [pixel-aspect-ratio.md](references/pixel-aspect-ratio.md) | Quoted briefly only |
| Wikipedia, "PAL" | <https://en.wikipedia.org/wiki/PAL> | The wikitext as fetched 2026-12-13 | CC BY-SA 4.0 by Wikipedia's convention; the line was not seen | The scan of PAL-N: 625 lines, 50 fields a second | [pixel-aspect-ratio.md](references/pixel-aspect-ratio.md) | Facts only |
| Retrocomputing Stack Exchange, "VIC-II Border Flip Flop Comparison Values" and "Visible resolution of C64 video output, including borders", answers by Justme, Omar and Lorraine, Raffzahn and JimmyB | <https://retrocomputing.stackexchange.com/questions/31232/vic-ii-border-flip-flop-comparison-values>, <https://retrocomputing.stackexchange.com/questions/7128/visible-resolution-of-c64-video-output-including-borders> | Answer 31233 created 2025-02-05; answers 7131 and 7132 as last edited 2018-07-30 and 2019-02-09, and 7142; read 2026-12-13 through the Stack Exchange API | CC BY-SA 4.0 by Stack Exchange's convention; the line was not seen | The widths the sources give for the 6569's visible picture | [vic-ii-visible-width.md](references/vic-ii-visible-width.md) | Facts only |
| MJoergen, "C64MEGA65", `doc/graphics.md` | <https://github.com/MJoergen/C64MEGA65/blob/cc94ac843b2ed38107a07d29d19c3c23bace4605/doc/graphics.md> | `cc94ac843b2ed38107a07d29d19c3c23bace4605`, committed 2024-01-15; read 2026-12-13 | GPL-3.0 by its `LICENSE` | An FPGA core's measured output width, and the figures it cites from codebase64 | [vic-ii-visible-width.md](references/vic-ii-visible-width.md) | Facts only |
| Forum64, "Maximal darstellbarer Bereich des (PAL) VIC-II" and "Monitor-Geometrie einstellen mit Borderpolizei (PAL)" | <https://www.forum64.de/index.php?thread/154473>, <https://www.forum64.de/index.php?thread/155345> | Search snippets of 2026-12-13 only; the site answers a scripted fetch with a Cloudflare challenge | Not seen | A monitor measurement of the visible width, read from snippets and UNCONFIRMED | [vic-ii-visible-width.md](references/vic-ii-visible-width.md) | Facts only |
| Retrocomputing Stack Exchange, "Are pixels on the Commodore 64 square?", answers by TeaRex and Tommy | <https://retrocomputing.stackexchange.com/questions/13870/are-pixels-on-the-commodore-64-square> | Answer 30011 at revision 7 of 2025-11-05 and answer 13872 as last edited 2020-02-20; read 2026-12-13 through the Stack Exchange API | CC BY-SA 4.0 by Stack Exchange's convention; the line was not seen | A second source for the PAL and NTSC pixel aspect ratios; a screen's lock to the line's sync | [pixel-aspect-ratio.md](references/pixel-aspect-ratio.md) | Facts only |
| VICE's test programs: the captures and photographs of `VICII/videomode`, `VICII/split-tests/modesplit` and `VICII/vicii_timing` | <https://github.com/libsidplayfp/VICE-testprogs/tree/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/VICII> | `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` (SVN r46309); read 2026-12-14 | No licence file; the readmes state none | How the references of the three programs were made, what the captures of a 6569R1, a 6569R5 and an 8565R2 and the photographs show, and the captures measured where the core's screen differs from the references | [vice-vicii-captures.md](references/vice-vicii-captures.md) | Open (5) |

## The PLA and memory

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| Thomas Giesel, "The C64 PLA Dissected" | <https://mirrors.nic.funet.fi/pub/cbm/documents/chipdata/c64_pla_dissected_r1.1_a4ds.pdf> | Revision 1.1, 2012-12-24 | CC BY-SA 3.0 | The PLA's product terms, the BA rule for dummy reads | [c64-pla.md](references/c64-pla.md), [c64-memory-map.md](references/c64-memory-map.md) | Attribution in `NOTICE.md`; the equations are re-expressed, not copied |
| Sheldon Leemon, *Mapping the Commodore 64* | <https://archive.org/details/Compute_s_Mapping_the_Commodore_64> | COMPUTE! Publications, 1984 | "All rights reserved" | Memory locations, to cross-check | [c64-memory-map.md](references/c64-memory-map.md) | Quoted briefly only |

## The CIA and the keyboard

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| MOS, "6526 Complex Interface Adapter (CIA)" datasheet, recreated by Markku Alen | <http://archive.6502.org/datasheets/mos_6526_cia_recreated.pdf> | 2001-02-22 | Commodore's; no open licence | Registers, reset, timers | [cia-6526.md](references/cia-6526.md) | Quoted briefly only |
| Wolfgang Lorenz, "A Software Model of the CIA6526" | <https://ist.uwaterloo.ca/~schepers/MJK/cia6526.html> | Version 2.15, May 1997 | None stated | The timer pipeline and the interrupt delay | [cia-6526.md](references/cia-6526.md) | Open (1) |
| VICE `core/ciacore.c` | <https://github.com/VICE-Team/svn-mirror/tree/main/vice/src/core> | The commit was not recorded | GPL-2.0-or-later by its header | The 6526 and 6526A models | [cia-6526.md](references/cia-6526.md) | — |
| comp.sys.cbm, "SX-64 6526 vs 6526A"; Wikipedia, "MOS Technology CIA"; C64-Wiki, "CIA" | <https://groups.google.com/g/comp.sys.cbm/c/8ARNvBMjlls>, <https://en.wikipedia.org/wiki/MOS_Technology_CIA>, <https://www.c64-wiki.com/wiki/CIA> | The pages as fetched | Not seen | Anecdote and register summary | [cia-6526.md](references/cia-6526.md) | Facts only |
| C64-Wiki, "Keyboard" | <https://www.c64-wiki.com/wiki/Keyboard> | The page as fetched | Not seen | The keyboard matrix | [c64-keyboard-matrix.md](references/c64-keyboard-matrix.md) | Facts only |
| C64 OS, "How the Keyboard Works"; Elite on the BBC, "Reading the Commodore 64 keyboard matrix" | <https://c64os.com/post/howthekeyboardworks>, <https://elite.bbcelite.com/deep_dives/reading_the_commodore_64_keyboard_matrix.html> | The pages as fetched | Not seen | Pull-ups and ghosting | [c64-keyboard-matrix.md](references/c64-keyboard-matrix.md) | Facts only |
| VICE `c64/c64cia1.c`; VirtualC64 `Keyboard.cpp` and `CIA1::computePA` and `computePB` | <https://github.com/VICE-Team/svn-mirror/blob/4d283a2e7dd59b7e378524878e81ecc7826b700c/vice/src/c64/c64cia1.c>, <https://github.com/dirkwhoffmann/virtualc64/blob/9ca323a3d51a68aa7a888ad7d948fac8b26ac89a/VCCore/Peripherals/Keyboard/Keyboard.cpp> | VICE tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`; VirtualC64 v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`; read 2026-12-08 | GPL-2.0-or-later; GPL-3.0-or-later OR MPL-2.0; by their headers | The matrix solver and ghosting, the joystick lines, SHIFT LOCK and RESTORE | [c64-keyboard-matrix.md](references/c64-keyboard-matrix.md) | — |
| VICE test program `CIA/ciaports` | <https://sourceforge.net/p/vice-emu/code/37416/tree/testprogs/CIA/ciaports/> | Subversion revision r37416, 2020-01-30; read 2026-12-08 | None stated in the files | Both of CIA 1's ports as outputs against the keyboard matrix | [c64-keyboard-matrix.md](references/c64-keyboard-matrix.md) | Facts only |
| C64-Wiki, "Screen RAM"; sta.c64.org, "Commodore 64 screen codes" | <https://www.c64-wiki.com/wiki/Screen_RAM>, <https://sta.c64.org/cbm64scr_orig.html> | The pages as fetched; read 2026-12-08 | Not seen | Where screen RAM is and the glyph of each screen code, which the boot tests read | [c64-screen.md](references/c64-screen.md) | Facts only |
| C64-Wiki, "Memory (BASIC)" and "631-640" | <https://www.c64-wiki.com/wiki/Memory_(BASIC)>, <https://www.c64-wiki.com/wiki/631-640> | The pages as fetched; read 2026-12-08 | Not seen | BASIC's VARTAB and the keyboard buffer, which VICE's harness sets | [c64-memory-map.md](references/c64-memory-map.md) | Facts only |

## The SID

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| MOS, "6581 Sound Interface Device (SID)" datasheet | <http://archive.6502.org/datasheets/mos_6581_sid.pdf> | No revision or date printed | Commodore's; no open licence | Registers | [sid-6581-8580.md](references/sid-6581-8580.md) | Quoted briefly only |
| reSID, Dag Lem | <https://github.com/libsidplayfp/resid> | `3bf8eff22bc81743d2d5fa089eaf2414bf3ed6e4` | GPL-2.0-or-later by its file headers | Read for the envelope, waveforms and filter | [sid-6581-8580.md](references/sid-6581-8580.md) | Not compiled in |
| libresidfp, the reSIDfp engine | <https://github.com/libsidplayfp/libresidfp> | v1.3.0, `5393471a02a505ff43aa710148b2d35289b72c31` | GPL-2.0-or-later | The SID, compiled to WebAssembly unmodified | [resid-fp.md](references/resid-fp.md) | — |
| libsidplayfp | <https://github.com/libsidplayfp/libsidplayfp> | v3.2.0, `0ec6e4a4bc66dde05fb79e3d47cae988cb7d7030` | GPL-2.0-or-later | Read for its builder; not used | [resid-fp.md](references/resid-fp.md) | — |
| wasi-sdk | <https://github.com/WebAssembly/wasi-sdk> | `wasi-sdk-35`, `cd0673eeb91c404ee808e4215dbc157ee9a5cca4`, released 2026-12-11, read 2026-12-16 | Apache-2.0 | The SID module's toolchain, pinned in `tools/toolchains.lock.json` ([ADR-1010](decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md)) | [resid-fp.md](references/resid-fp.md) | Open (3) |
| Wikipedia, "MOS Technology 6581" | <https://en.wikipedia.org/wiki/MOS_Technology_6581> | The page as fetched | CC BY-SA by Wikipedia's convention | The models' differences | [sid-6581-8580.md](references/sid-6581-8580.md) | Facts only |

## Palettes and ROMs

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| VICE palette files: `colodore.vpl`, `pepto-pal.vpl`, `pepto-ntsc.vpl`, `vice.vpl` | <https://github.com/VICE-Team/svn-mirror/tree/main/vice/data/C64> | Head `72b2ec50a890083ab94f228015bf18904d01298d` | No header in the files | The sixteen RGB values of each palette, copied as facts | [palettes.md](references/palettes.md) | Open (4) |
| Colodore | <https://www.colodore.com/> | The page as fetched | None stated | The default palette's model | [palettes.md](references/palettes.md) | Open (4) |
| Pepto's article on the VIC-II's colours | <https://www.pepto.de/projects/colorvic/> | The page as fetched | None stated | The Pepto palettes' model | [palettes.md](references/palettes.md) | Open (4) |
| The ROM images VICE ships, and `vice/src/c64/c64rom.h` | <https://github.com/VICE-Team/svn-mirror/tree/main/vice/data> | Head `72b2ec50a890083ab94f228015bf18904d01298d` | The images are Commodore's; only their hashes are used | Part numbers, sizes, SHA-1 and CRC32 of known dumps | [rom-checksums.md](references/rom-checksums.md) | No image is committed or shipped |
| MAME's ROM definitions: `src/mame/commodore/c64.cpp` and `src/devices/bus/cbmiec/c1541.cpp` | <https://github.com/mamedev/mame> | Tag `mame0289`, `f34f02505e32c1993c6a782b6814232cbfc74e36`, read 2026-12-13 | BSD-3-Clause by both files' headers; only their hashes are used | The second source of the SHA-1 and CRC32 of known dumps, and the halves of the 1541 and 1540 files | [rom-checksums.md](references/rom-checksums.md) | Facts only |
| MEGA65 Open ROMs | <https://github.com/MEGA65/open-roms> | `ad178dbe4d48cd6a317737a8e0e7e662f7e33d32`; `bin/kernal_generic.rom` and `src/kernal/init/e5a0.vicii_init.s` again 2026-12-13 | LGPL-3.0-or-later; some BASIC files MIT | The free ROM profile ([ADR-1012](decisions/1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md)); the VIC-II's registers after its start | [open-roms.md](references/open-roms.md) | — |
| Michael Steil, c64ref: commented disassemblies of Commodore's BASIC and KERNAL | <https://github.com/mist64/c64ref> | `d9e288a9024d756e3216adc8ad6cba972fcb164e`, read 2026-12-13 | BSD-2-Clause by its `LICENSE`; each listing's comments are those of the authors it names | The bytes KERNAL 901227-03 writes to the VIC-II's registers as it starts | [open-roms.md](references/open-roms.md) | Facts only |

## File formats

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| The VICE manual, "The emulator file formats" (after Peter Schepers' format documents) | `vice/doc/vice.texi` in <https://github.com/VICE-Team/svn-mirror>; rendered at <https://vice-emu.sourceforge.io/vice_17.html> | `b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025` | The manual's text has no stated licence | `.d64`, `.g64`, `.tap`, `.t64`, `.crt` and its type numbers, `.p00` | [formats-disk.md](references/formats-disk.md), [formats-tape.md](references/formats-tape.md), [formats-crt.md](references/formats-crt.md), [formats-prg-p00.md](references/formats-prg-p00.md) | Layouts are re-expressed, not copied |
| High Voltage SID Collection, "SID FILE FORMAT DESCRIPTION (V1-V5)" | <https://www.hvsc.c64.org/download/C64Music/DOCUMENTS/SID_file_format.txt> | Last updated 2026-10-09 | None stated | `.sid`, PSID and RSID | [formats-sid.md](references/formats-sid.md) | Layouts are re-expressed, not copied |

## Test suites and programs

| Source | URL | Version or commit | Licence | Used for | Summary | Open |
| --- | --- | --- | --- | --- | --- | --- |
| SingleStepTests 65x02, Thomas Harte and others | <https://github.com/SingleStepTests/65x02> | `2f6980a2d95757486c7bee24355c360e40e2a224`, set `6502/v1` | MIT | Every opcode, every bus cycle | [singlestep-tests.md](references/singlestep-tests.md) | Fetched, never committed |
| Klaus Dormann, 6502 functional test | <https://github.com/Klaus2m5/6502_65C02_functional_tests> | `7954e2dbb49c469ea286070bf46cdd71aeb29e4b`; the binary's SHA-256 is `fa12bfc761e6f9057e4cc01a665a7b800ff01ae91f598af1e39a1201d01953fd` | GPL-3.0-or-later | The documented opcodes as one program | [dormann-functional-test.md](references/dormann-functional-test.md) | Fetched, never committed |
| Wolfgang Lorenz, C64 Emulator Test Suite | `general/Lorenz-2.15/` of <https://github.com/libsidplayfp/VICE-testprogs> | 2.15, at `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` | Public domain by its own headers | The CPU, the port, banking and the CIAs on the whole machine | [lorenz-suite.md](references/lorenz-suite.md) | Fetched, never committed |
| VICE's test programs | <https://sourceforge.net/p/vice-emu/code/HEAD/tree/testprogs/>; pinned through the mirror <https://github.com/libsidplayfp/VICE-testprogs> | `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` (SVN r46309) | No licence file; each program has its own header or none | Every chip's acceptance tests | [vice-testprogs.md](references/vice-testprogs.md) | Open (5) |
| VICE `src/autostart.c` | <https://github.com/VICE-Team/svn-mirror/blob/3.10.0/vice/src/autostart.c> | Tag `3.10.0`, `4d283a2e7dd59b7e378524878e81ecc7826b700c`; read 2026-12-08 | GPL-2.0-or-later by its header | The run command autostart feeds into the keyboard buffer | [vice-testprogs.md](references/vice-testprogs.md) | — |
| C64 Tank Wars, Marcin Polewski | <https://github.com/NCodeGroup/c64-tank-wars> | v1.4.0, `1115cffd961d1279ee3c82e32e87e30cb1fb1ecf` | MIT | The first library program and an end-to-end test | [c64-tank-wars.md](references/c64-tank-wars.md) | — |

## Open licence questions

1. **Documents with no stated licence:** 64doc, "No More Secrets", the NESdev and Visual6502 wiki pages, Bauer's
   article and Lorenz's CIA model. The project reads them, cites them and quotes a sentence at a time; it copies no
   table or passage whole, and the lookups hold facts re-expressed. Nothing waits on an answer; 64doc's README, which
   its header points to for its copyright notice, is worth reading when someone next fetches the document.
2. **VICE files outside the audit.** The audit in [vice.md](references/vice.md) covers 526 `.c`, `.h`, `.cc` and
   `.cpp` files under `vice/src/` at tag 3.10.0, in the groups a port could draw on, and found the "or any later
   version" clause in every one. It did not read any file under `src/arch/` or any data file. `vice/README`, which
   holds the copyright notice the headers point to, gives VICE as a whole the same clause;
   [vice.md](references/vice.md) and `NOTICE.md` quote it in full.
   [ADR-1019](decisions/1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md) lets the audit meet
   the per-file check for the paths it covers; a file outside it has its own header read first.
3. **The libraries wasi-sdk links into the SID module.** The SDK is Apache-2.0; the licences of its libc and libc++
   are listed in `NOTICE.md` by E4's kickoff story before the module ships
   ([ADR-1000](decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md)).
4. **The palettes' values.** Colodore's site allows downloading its palette "in PNG format" for use "in pixel apps of
   your choice", Pepto's article states no terms, and VICE's `.vpl` files have no header. Marcin decided that the
   sixteen RGB values of each palette are copied as facts and credited in `NOTICE.md`;
   [ADR-1020](decisions/1020-the-palettes-rgb-values-are-copied-as-facts.md) is the record of that decision. No source
   has granted the terms, so the question stays listed here.
5. **VICE's test programs as a collection.** The mirror has no licence file. The project fetches the programs at a
   pinned commit to run them and redistributes none
   ([ADR-1014](decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)).
