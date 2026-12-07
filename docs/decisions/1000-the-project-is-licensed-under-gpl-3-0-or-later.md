# 1000. The project is licensed under GPL-3.0-or-later

- **Status:** Accepted (amended by 1019)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

An emulator that is exact to the cycle is built on other people's work: a SID engine, reference emulators to port
from, test suites, and a free ROM set. Each comes under its own terms, read on 2026-12-06 and recorded in the source
summaries:

| Source | Terms | Summary |
| --- | --- | --- |
| VirtualC64's core, `VCCore/` at v6.2 | Root `LICENSE`: MPL-2.0. File headers: `GPL-3.0-or-later OR MPL-2.0`, the reader's choice | [virtualc64.md](../references/virtualc64.md) |
| Peddle, VirtualC64's CPU | MIT | [peddle.md](../references/peddle.md) |
| libresidfp v1.3.0, the reSIDfp engine | GPL-2.0-or-later, from its README | [resid-fp.md](../references/resid-fp.md) |
| VICE | `COPYING` is GPL-2.0; "or any later version" is confirmed only in the headers of single files | [vice.md](../references/vice.md) |
| MEGA65 Open ROMs | LGPL-3.0-or-later, some BASIC files MIT | [open-roms.md](../references/open-roms.md) |
| C64 Tank Wars | MIT | [c64-tank-wars.md](../references/c64-tank-wars.md) |
| SingleStepTests 65x02, perfect6502 | MIT | [singlestep-tests.md](../references/singlestep-tests.md), [visual6502.md](../references/visual6502.md) |
| Dormann's functional test | GPL-3.0, "or any later version" in the source header | [dormann-functional-test.md](../references/dormann-functional-test.md) |
| Lorenz's suite | Public domain, by its own headers | [lorenz-suite.md](../references/lorenz-suite.md) |
| VICE's test programs | No licence file in the mirror | [vice-testprogs.md](../references/vice-testprogs.md) |
| wasi-sdk | Apache-2.0 | [resid-fp.md](../references/resid-fp.md) |
| ty64 | No licence and no published source | [ty64.md](../references/ty64.md) |

The template writes the licence the project answers: `.copier-answers.yml` says `GPL-3.0-or-later`, `LICENSE.txt` is
the GPL's version 3, and the header check asks every source file for that SPDX line
([ADR-0027](project-template/0027-source-files-carry-a-copyright-and-spdx-license-header.md)).

## Decision

NCode C64 is licensed under GPL-3.0-or-later. `LICENSE.txt` is the only licence file, and `NOTICE.md` credits every
upstream source with its licence, version and link.

What that licence lets the project do with each source:

1. **VirtualC64's core:** a file whose header offers `GPL-3.0-or-later OR MPL-2.0` is taken under GPL-3.0-or-later,
   the project's own licence.
2. **Peddle:** MIT code is included in a GPL work with its notice kept.
3. **libresidfp:** "version 2 or any later version" lets the SID module, which combines it with the project's wrapper,
   be distributed under version 3 or later.
4. **VICE:** only a file whose own header says "either version 2 of the License, or (at your option) any later
   version" can be ported. GPL-2.0 alone asks that the whole work be under version 2, which a GPL-3.0-or-later project
   cannot offer, so a file without those words is never ported.
5. **Open ROMs:** LGPL-3.0-or-later images are distributed as separate files beside the site, with their licence
   texts and a link to their source.
6. **Test suites and Commodore's ROMs:** inputs to tests, fetched or supplied, never part of the repository or the
   site.
7. **ty64:** nothing. Without a licence no right to copy exists, and no source is published.

[ADR-1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md) says where each kind of file lives and what
its header holds.

## Options considered

- **MIT or Apache-2.0, the template's default.** Rejected: libresidfp cannot be combined into a work under either, so
  the SID would be written from scratch, and no VirtualC64 or VICE file could be ported outside a separate MPL folder.
- **MPL-2.0.** Rejected for the same reason: the SID module with libresidfp is GPL either way.
- **GPL-2.0-or-later.** Rejected: it gains only VICE files without "or later", if any exist, and loses the simple
  reading of VirtualC64's `GPL-3.0-or-later` option and of Open ROMs' LGPL-3.0.
- **AGPL-3.0-or-later.** Rejected: the site has no server side whose source a visitor would otherwise miss.
- **GPL-3.0-or-later (chosen):** every source the design needs is compatible with it, file by file.

## Consequences

- The deployed site conveys the program, so it offers the source: its About page links the repository at the commit
  the build was made from, and a `licenses.txt` built from `NOTICE.md` holds the licence texts.
- A page that embeds the emulator through its iframe runs it as a separate program; the embedding client library is
  GPL-3.0-or-later like everything else.
- NCode's brand files are not the project's to license; E8 keeps them in a folder of their own with their own terms.
- Before the SID module ships, E4's kickoff story lists the licences of the wasi-sdk libraries linked into it in
  `NOTICE.md`; the summary confirms only the SDK's own Apache-2.0.
- A wrong smell: a ported file whose step doesn't quote the upstream header it relies on.

## References

- [The original brief](../designs/emulator-prompt.md), "Architecture: decided", decision 1.
- [ADR-1008](1008-each-chip-is-ported-from-virtualc64-first.md),
  [ADR-1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md),
  [ADR-1012](1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md).
- The template's [ADR-0024](project-template/0024-a-project-is-licensed-under-apache-2-0-unless-it-answers-otherwise.md).
