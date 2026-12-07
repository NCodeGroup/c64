# Roadmap

Where NCode C64 is going: a Commodore 64 emulator for the web that is exact to the cycle, built as nine epics. Each
epic's issue holds its stories and its current state; this page is the direction and the order. It is reviewed at
least once a year and when an epic closes.

## Scope

NCode C64 covers what [README.md](README.md) describes, and [the design](docs/designs/emulator-design.md) says how it
is built. A feature outside that starts as an issue, where the maintainers say whether it fits.

## Epics

The epics are in the order they start. An epic's stories are in its issue alone, never here.

| Epic | Outcome | Depends on | Issue |
| --- | --- | --- | --- |
| E1. Foundation and the CPU | The workspace, tooling and CI; the master clock, scheduler, bus and state layout; a 6510 that passes SingleStepTests and Dormann's functional test; the reference oracle comparing the CPU's trace with VirtualC64's; the benchmark | — | [#4](https://github.com/NCodeGroup/c64/issues/4) |
| E2. The C64 without pixels | The machine boots headless to READY on the user's ROMs: PLA and banking, the processor port, both CIAs, the keyboard matrix, and the VIC-II's raster and bus timing on the 6569. Lorenz's suite passes, and the oracle compares the whole machine without pixels | E1 | [#5](https://github.com/NCodeGroup/c64/issues/5) |
| E3. The VIC-II on PAL | The 6569's graphics, sprites and border, exact to the cycle; the emulator in a Worker; the WebGL2 presenter; the first page at `https://c64.ncode.io/`, which plays a `.prg`. VICE's VIC-II test programs pass | E2 | [#6](https://github.com/NCodeGroup/c64/issues/6) |
| E4. Sound and input | The SID in WebAssembly, audio that paces the machine with no crackle, the keyboard, joysticks, gamepads and touch, and a library of free programs: C64 Tank Wars plays on the site in one click | E3 | [#7](https://github.com/NCodeGroup/c64/issues/7) |
| E5. NTSC and chip revisions | The 6567R8, 6567R56A, 8565 and 8562 and the 6526A; the test programs pass on every model | E4 | [#8](https://github.com/NCodeGroup/c64/issues/8) |
| E6. The true 1541 | The drive's own 6502 and VIAs on their own clock, GCR, `.d64` and `.g64`, and serial bus timing. VICE's drive tests pass, and fast loaders and protected disks work | E2, and E4 for the page | [#9](https://github.com/NCodeGroup/c64/issues/9) |
| E7. Media | The Datasette with `.tap` and `.t64`, cartridges, the REU and GeoRAM, and the `.sid` player | E6 | [#10](https://github.com/NCodeGroup/c64/issues/10) |
| E8. Polish | Snapshots and rewind, the TV look and frame, palettes and settings, offline use, and the embedding API with a demo page | E4 | [#11](https://github.com/NCodeGroup/c64/issues/11) |
| E9. Compatibility long tail | Every VICE test program and every entry of the compatibility list passes or has a recorded reason; the page is accessible and meets its frame-time budget on the weakest target devices | E4, then every epic as it closes | [#12](https://github.com/NCodeGroup/c64/issues/12) |

E1 to E4 run in order, and E4's end is the first playable C64. After it, E5 and E6 are independent of each other,
E7 follows E6, E8 can run beside either, and E9 runs beside everything.

## Keeping the Project Healthy

- **Supply chain.** Keep external inputs pinned and current
  ([ADR-0008](docs/decisions/project-template/0008-external-inputs-are-pinned-and-kept-current.md)),
  and raise the OpenSSF Scorecard score where the repository controls it
  ([ADR-0020](docs/decisions/project-template/0020-github-projects-are-scored-by-openssf-scorecard.md)).
- **OpenSSF Best Practices.** Reach the silver level, which needs a second owner for continuity
  ([GOVERNANCE.md](GOVERNANCE.md#continuity), [docs/best-practices-badge.md](docs/best-practices-badge.md)).

## Not Planned

- **Other Commodore machines:** the VIC-20, C128, PET and Plus/4.
- **Any speed above real time:** warp mode, run-ahead and fast-forward. The machine runs at exactly its own speed.
- **Netplay, a built-in assembler, printers, modems, RS-232 and IEEE-488 drives.**
- **Shipping or downloading Commodore's ROMs:** users supply their own
  ([ADR-1011](docs/decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)).

The 1571 and 1581 drives are stretch goals with no epic.
