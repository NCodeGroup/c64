# 1011. Commodore's ROMs come from the user, a local folder or CI secrets

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

A C64 needs a KERNAL, a BASIC and a character ROM, and a 1541 its DOS ROM. Commodore's images are under copyright, and
the terms under which other emulators redistribute them are unconfirmed
([rom-checksums.md](../references/rom-checksums.md)). The project is public, its tests must prove behaviour on the
real ROMs, and forks and Dependabot's pull requests have no access to a repository's secrets. A GitHub Actions secret
holds at most 48 KB (the brief, "One-time setup", step 4, read 2026-12-06).

## Decision

1. **Commodore's ROMs are never committed, shipped, or downloaded** by the repository, the site or a script.
2. **In the browser** the user supplies the images. The ROM manager stores them in the origin's private file system,
   or IndexedDB, identifies each by SHA-1 against the table of known dumps, shows its part number, and warns about an
   unknown dump or a mismatched set without blocking it. Nothing is uploaded
   ([the design](../designs/emulator-design.md), section 9).
3. **In an embed** the host page passes the images in; they are held in memory only.
4. **Locally,** tests and the oracle read `kernal.bin`, `basic.bin`, `chargen.bin` and `dos1541.bin` from the folder
   the `C64_ROMS` environment variable names, outside every repository. Where it is unset, tests that need them are
   skipped with a message.
5. **In CI,** the same tests decode four secrets, `C64_ROM_KERNAL`, `C64_ROM_BASIC`, `C64_ROM_CHARGEN` and
   `C64_ROM_1541`, each one image as base64, into a temporary folder and point `C64_ROMS` at it. Where the secrets
   are missing the tests are skipped, never failed. They run in a job of their own, in a workflow of the project's
   own, so the template's `ci.yml` stays as the template merges it.
6. **A test that reads ROMs first checks their SHA-1** against the table and names the revision it ran on, so a
   result is never from an unknown image.
7. **Everything that can run without Commodore's ROMs does:** the CPU suites need none, and whole-machine tests that
   do not depend on Commodore's code boot the Open ROMs
   ([ADR-1012](1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md)), so they run on every push,
   forks included.
8. **Done-when commands** that need ROMs run one small test program, within about two minutes; the full suites run in
   CI.

## Options considered

- **Commit the ROMs, as VICE ships them.** Rejected: the right to do so is unconfirmed.
- **Download them in CI from a mirror.** Rejected: the same question, moved to a script.
- **One secret holding an archive of all four.** Rejected: the four images as base64 exceed the 48 KB a secret holds.
- **Test only on the Open ROMs.** Rejected: Lorenz's suite needs Commodore's KERNAL
  ([lorenz-suite.md](../references/lorenz-suite.md)), and compatibility means Commodore's ROMs.
- **The user's ROMs in the browser, a folder locally, secrets in CI (chosen).**

## Consequences

- Marcin adds the four secrets before E2's first test that needs them, and sets `C64_ROMS` on his machine.
- A fork's CI is green without the ROM tests; the maintainer's run on the pull request's branch in the repository
  carries them.
- The template's coverage gate ([ADR-0026](project-template/0026-tests-gate-coverage-at-the-gold-thresholds-and-a-release-waits-for-them.md))
  is met by tests that need no secret, so code reached only by a ROM test is a smell.
- The hashes of BASIC, the character ROM and the drive ROMs have one source only; an image that differs is reported
  as unknown, not as wrong.

## References

- [The original brief](../designs/emulator-prompt.md), "Platform" and "Verifying it".
