# 1012. The site offers the MEGA65 Open ROMs as a free ROM profile

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

A visitor without Commodore's ROMs sees nothing run. The MEGA65 project publishes free replacements for the KERNAL,
BASIC and character ROM. The facts below are from [open-roms.md](../references/open-roms.md), read 2026-12-06.

- **Licence:** LGPL-3.0-or-later, from its `LICENSE`: "either version 3 of the License, or (at your option) any later
  version", with some BASIC files under Microsoft's MIT licence. The repository holds `COPYING` and
  `COPYING.LESSER`.
- **Version:** no tags and no releases; the commit is `ad178dbe4d48cd6a317737a8e0e7e662f7e33d32`. Its `bin/` folder
  holds the built images: `kernal_generic.rom` and `basic_generic.rom`, 8,192 bytes each, and `chargen_openroms.rom`,
  4,096 bytes. There is no 1541 ROM.
- **Its own rules:** generic BASIC goes with generic KERNAL, from one build, and is mixed with no other ROM; the
  character ROM is the exception.
- **What runs:** machine-code programs that use the KERNAL for the keyboard and interrupts run. C64 Tank Wars'
  assembly version was played to a win on PAL and NTSC under VICE with these ROMs
  ([c64-tank-wars.md](../references/c64-tank-wars.md)).
- **What does not:** BASIC programs. Open ROMs' BASIC stops with `?NOT IMPLEMENTED ERROR` at `FOR`, `NEXT`, `DATA`,
  `READ`, `GOSUB`, `RETURN`, `ON`, `DEF`, `GET`, `INPUT`, `OPEN` or `CLOSE`, and its status file lists most BASIC
  commands, numeric variables and expressions as missing. NMI handling is incomplete. Loading from a true drive
  needs a 1541 ROM, which it does not have.
- **Elsewhere:** VirtualC64's headless path installs Open ROMs itself.

## Decision

The project adopts the Open ROMs' generic set as a built-in ROM profile.

1. **The images** are `kernal_generic.rom`, `basic_generic.rom` and `chargen_openroms.rom` from the pinned commit,
   fetched at build time with their SHA-256 in the asset lock
   ([ADR-1013](1013-library-programs-are-fetched-at-build-time-from-a-locked-manifest.md)), never committed, and
   served unmodified as files of their own under `/roms/open-roms/`.
2. **Their terms travel with them:** `LICENSE`, `COPYING` and `COPYING.LESSER` are fetched from the same commit and
   served in the same folder, the site's licences page names the repository and commit as the source, and `NOTICE.md`
   credits the project and its authors.
3. **The profile is the default for a visitor with no stored ROMs,** and is always labelled as Open ROMs, never as a
   C64's own. A profile holds its KERNAL and BASIC from this set together; the ROM manager refuses to mix either with
   another ROM, and allows any character ROM.
4. **What the profile runs is stated, not guessed.** A library program is offered on it only when a test in CI runs
   that program on it to a known state. Every other program, every BASIC program and everything that loads from a
   true drive says "needs Commodore's ROMs" beside it, with a link to the ROM manager.
5. **The profile has no 1541.** With it, a `.prg` is loaded straight into memory; a disk image needs the user's drive
   ROM.
6. **Tests use it:** whole-machine tests and oracle comparisons that do not depend on Commodore's code boot this
   profile, so they run without secrets
   ([ADR-1011](1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)).

## Options considered

- **Not adopted: Commodore's ROMs only.** Rejected: the first visit ends at an upload dialog, and no whole-machine
  test runs on a fork.
- **Commit the images.** Rejected: allowed by the licence, but one rule, "ROM images are fetched, never committed",
  is simpler to keep than two.
- **Build them from source in CI.** Rejected: the toolchain is unconfirmed, and the upstream `bin/` files are what
  other projects ship.
- **Patch the missing BASIC commands.** Rejected: that is the Open ROMs project's work, and a modified ROM would be a
  third thing to explain.
- **Adopt the generic set, unmodified, with its limits stated (chosen).**

## Consequences

- A visitor plays C64 Tank Wars' assembly version in one click; its BASIC version and its disk menu wait for the
  visitor's own ROMs.
- The profile's limits are visible in the library, so a failing BASIC program is not taken for an emulator bug.
- E4's story for the profile adds the fetch, the notices, the profile and the test that proves each program it
  offers.
- With no releases upstream, moving to a later commit is a change to the lock, reviewed like a dependency update.

## References

- [The original brief](../designs/emulator-prompt.md), "Platform", "A library of programs".
- [The design](../designs/emulator-design.md), section 9.
- [ADR-1000](1000-the-project-is-licensed-under-gpl-3-0-or-later.md): The project is licensed under GPL-3.0-or-later.
