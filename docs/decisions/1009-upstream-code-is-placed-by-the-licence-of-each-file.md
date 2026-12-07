# 1009. Upstream code is placed by the licence of each file

- **Status:** Accepted (amended by 1019)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The template's header check, `.template/Test-FileHeaders.ps1`, asks every tracked source file for a
`Copyright NCode Group` line and `SPDX-License-Identifier: GPL-3.0-or-later` within its first ten lines, except under
a folder named `vendor/` or `node_modules/`, "which hold other authors' code"
([ADR-0027](project-template/0027-source-files-carry-a-copyright-and-spdx-license-header.md)). So a file's place says
whose terms it is under.

The brief's decision 12 puts every port of a VirtualC64 file under `vendor/` as MPL-2.0, and every port of a VICE
file outside it under the project's header. The source summaries, read on 2026-12-06, show otherwise:

- VirtualC64's root `LICENSE` says MPL-2.0 for the core, but its source files carry a dual header, quoted from
  `VCCore/Headless.h`: "You are free to choose between: The GNU General Public License v3 (or any later version) -
  The Mozilla Public License v2", `SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0`
  ([virtualc64.md](../references/virtualc64.md)).
- VICE's `COPYING` is GPL-2.0. "Either version 2 of the License, or (at your option) any later version" is quoted
  from the headers of `core/ciacore.c` and `viciisc/vicii-chip-model.c`
  ([cia-6526.md](../references/cia-6526.md), [vic-ii-models.md](../references/vic-ii-models.md)); for `c64/c64mem.c`
  the clause was not seen ([6510-processor-port.md](../references/6510-processor-port.md)). No summary covers the
  rest.

## Decision

A file's own header at the pinned commit decides, never the repository's licence file.

| Source file | Its header says | The port or copy lives | Its header holds |
| --- | --- | --- | --- |
| VirtualC64 core | `GPL-3.0-or-later OR MPL-2.0` | Outside `vendor/`, among the project's files | The project's two lines; then the upstream file, commit and copyright line, and "used under GPL-3.0-or-later" |
| VirtualC64 core | MPL-2.0 only | `packages/core/src/vendor/virtualc64/` | The upstream MPL-2.0 notice and SPDX line, the upstream file and commit; it stays MPL-2.0 |
| Peddle | MIT | Outside `vendor/` | The project's two lines; then the upstream file, commit, copyright line and the MIT notice in full |
| VICE | "version 2 ... or (at your option) any later version" | Outside `vendor/` | The project's two lines; then the upstream file, tag, copyright lines and that sentence |
| VICE | GPL-2.0 without "or later", or no notice | Nowhere: it is never ported | — |
| libresidfp | GPL-2.0-or-later | `packages/sid-wasm/vendor/libresidfp/`, unmodified, with its `COPYING` and README and a file naming the tag and commit | Its own |
| The project's SID wrapper, the oracle's runner | — | `packages/sid-wasm/src/`, `tools/oracle/src/` | The project's two lines |
| ty64 | No licence | Nowhere | — |

Rules that go with the table:

1. **The step that ports a file quotes the header it read,** at VirtualC64's pinned commit or VICE's pinned tag, in
   its commit message, and the ported file names the upstream file and commit. A step that finds another header than
   the plan assumed escalates.
2. **Nothing fetched is committed:** VirtualC64's checkout for the oracle, test suites, Commodore's ROMs, the Open
   ROMs, library programs and toolchains live in git-ignored caches, pinned by commit and SHA-256. The oracle's patch
   files in `tools/oracle/patches/` are changes to dual-licensed files, used under GPL-3.0-or-later.
3. **Generated headers for libresidfp,** made from its `.in` templates, stay beside it under `vendor/`.
4. **`NOTICE.md` lists every upstream source,** with its licence, version and the project files that come from it.
   The site's build writes `licenses.txt` from it, since a minified bundle keeps no comment.

## Options considered

- **The brief's rule: every VirtualC64 port under `vendor/` as MPL-2.0.** Rejected: the files offer the project's own
  licence, so a second licence inside the core, and a `vendor/` folder holding most of it, buys nothing.
- **Port VICE files on the strength of "VICE is GPL-2.0-or-later".** Rejected: `COPYING` does not say so, and a file
  without the clause cannot be relicensed.
- **Commit VirtualC64 and the test suites under `vendor/`.** Rejected: hundreds of megabytes, and the test programs'
  terms are unknown as a whole ([vice-testprogs.md](../references/vice-testprogs.md)).
- **Place each file by its own header (chosen).**

## Consequences

- Most ported code sits among the project's own, under one licence, and the header check covers it.
- A VICE port costs one header check per file. Until someone reads every header at VICE's pinned tag, which files can
  be ported is known for two files only.
- Markdown and header checks skip `vendor/`, so libresidfp's files stay byte for byte as released.
- A wrong smell: a file under `vendor/` that the project edits, or a ported file without its upstream line.

## References

- [The original brief](../designs/emulator-prompt.md), decision 12.
- [ADR-1000](1000-the-project-is-licensed-under-gpl-3-0-or-later.md),
  [ADR-1008](1008-each-chip-is-ported-from-virtualc64-first.md).
