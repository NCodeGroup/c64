# 1013. Library programs are fetched at build time from a locked manifest

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The site offers free programs to play with one click, starting with C64 Tank Wars. Its files are release assets of
another repository: at v1.4.0, `tankwars-v1.4.0.prg` (the assembly version), `tankwars-basic-v1.4.0.prg` and
`tankwars-v1.4.0.d64`, each with a SHA-256 the release publishes, under the MIT licence
([c64-tank-wars.md](../references/c64-tank-wars.md), read 2026-12-06). The site's pages load nothing from another
origin at run time ([ADR-1004](1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md)).
Which ROMs a program needs differs: the assembly version runs on the Open ROMs, while the BASIC version and the
disk's menu need Commodore's ROMs, and the disk a 1541 ROM
([open-roms.md](../references/open-roms.md)).

## Decision

1. **A library file is never committed.** `packages/web/assets.lock.json` lists each file: its id, its URL at a
   pinned release or commit, its size, its SHA-256, its SPDX licence, and its path in the site.
   `tools/fetch-assets.mjs` downloads each into a git-ignored folder under `packages/web/public/`, fails on any
   mismatch, and runs before the dev server and the build. CI caches the downloads by the lock's hash. The Open ROMs
   and their licence files are entries of the same lock
   ([ADR-1012](1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md)).
2. **The catalogue is code:** `packages/web/src/library/catalog.ts` holds, for each program, its title, author,
   licence, source link, files, and what it needs: `roms` (`any` or `commodore`), `drive` (whether it needs a true
   1541 and its ROM), the video standards it runs on and the control port it expects.
3. **A program states its needs on the page.** One that needs Commodore's ROMs says so and links the ROM manager; one
   marked `any` is proved on the Open ROMs by a test in CI.
4. **C64 Tank Wars is the first entry,** from its release at the version the lock pins: the assembly `.prg` with
   `roms: any`; the BASIC `.prg` with `roms: commodore`; the `.d64` with `roms: commodore` and `drive: true`, offered
   once E6's drive exists.
5. **A program enters the library only under a licence that allows redistribution,** named in the lock and shown on
   its page with its notice; the build collects the notices into `licenses.txt`.
6. **Moving to a later version** is a pull request that changes the lock; `tools/fetch-assets.mjs --update <id>`
   prints the entry for a release.

## Options considered

- **Commit the files under `vendor/`.** Rejected: binaries in the history for every version, where a lock line says
  the same and a hash proves it.
- **Load them from GitHub at run time.** Rejected: a cross-origin request the isolation policy would block without
  the right headers on GitHub's side, and a site that breaks when a release is deleted.
- **A git submodule.** Rejected: the files are release assets, not repository contents.
- **A lock file and a fetch at build time (chosen).**

## Consequences

- A build needs the network once per lock change; after that the cache serves it, and a preview build works offline.
- The deploy fails, instead of publishing a site with a missing game, when a pinned asset is gone or changed.
- The lock is the list `NOTICE.md` and the licences page are checked against.
- A follow-up in C64 Tank Wars' repository points its README at the game's home in the library once E4 ships it.

## References

- [The original brief](../designs/emulator-prompt.md), "A library of programs" and decision 5.
- The template's [ADR-0008](project-template/0008-external-inputs-are-pinned-and-kept-current.md).
