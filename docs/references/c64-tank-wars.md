# C64 Tank Wars (first real-world test program)

## Sources

- https://github.com/NCodeGroup/c64-tank-wars (default branch `main`); play page https://tank-wars.ncode.io/.

## Pinned version

- Latest release `v1.4.0`, published 2026-12-06, tag `v1.4.0` -> commit `1115cffd961d1279ee3c82e32e87e30cb1fb1ecf`. Earlier releases: v1.3.1, v1.3.0, v1.2.0, v1.1.0, v1.0.0. The project moves fast: re-check the latest release before pinning in CI.

## Licence

MIT (GitHub SPDX `MIT`; `LICENSE.txt` begins "MIT License / Copyright (c) Marcin Polewski").

## Release assets (v1.4.0; sizes in bytes; sha256 from the API `digest`)

| Asset | Size | sha256 |
|---|---|---|
| `tankwars-v1.4.0.prg` (6502 assembly version) | 3166 | `9a6b4b2fd3abe49f1026e2bbbf70fd1c0102de94c839650c32ec92b8975b724f` |
| `tankwars-basic-v1.4.0.prg` (BASIC V2 version) | 3387 | `cbbf17d4e9ad1b31746763e548f8b18812b2843757c78d0fa7b374f0f40c60ff` |
| `tankwars-v1.4.0.d64` (both programs plus a BASIC menu) | 174848 | `493bbd468efd4f2938f3094abd37344ca5130c64c482d5d225ff3f85bfe2f68b` |

Asset names follow `tankwars-<tag>.prg`, `tankwars-basic-<tag>.prg`, `tankwars-<tag>.d64`. The site also serves per-version files at `https://tank-wars.ncode.io/v1/tankwars.d64`, `.../v1/tankwars.prg` and `.../v1/tankwars-basic.prg`.

## What the emulator uses it for

An end-to-end acceptance program written by the same owner: boot, load, joystick and keyboard input, VIC-II drawing, trig in BASIC (`SIN`/`COS`), PAL and NTSC.

## Behaviour facts (from the v1.4.0 release notes and README)

- Two players alternate setting barrel angle (0-180) and shot power (0-100); the shell flies under gravity; hitting the other tank wins; fire starts a new game. Control: a joystick in either port, or cursor keys with RETURN or SPACE.
- "Both run on a stock PAL or NTSC C64." Assembled with 64tass; BASIC tokenized by the project's Node.js tool.
- Autostarting the `.d64` (for example `x64sc -autostart tankwars-v1.4.0.d64`) shows a BASIC V2 menu; `LOAD"TANK WARS",8,1` loads the assembly version directly; `LOAD"TANK WARS BASIC",8` loads BASIC.
- The BASIC version and the disk menu need Commodore (or compatible) ROMs and a 1541 ROM. With MEGA65 Open ROMs only the assembly PRG runs (see `open-roms.md`); that version "keeps the KERNAL for the keyboard and the interrupt" (C64 Tank Wars' ADR-1008).
- The project's web version embeds vc64web (VirtualC64) vendored at a pinned commit (C64 Tank Wars' ADR-1007).

## Repo layout

`src/` (one folder per version, for example `src/v1/{asm,basic,menu}`), `web/`, `vendor/`, `build/`, `tools/`, `docs/decisions/`, `CHANGELOG.md`. Build: `./build/build.ps1`; test: `./build/test.ps1`.
