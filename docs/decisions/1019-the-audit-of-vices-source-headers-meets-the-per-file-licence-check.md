# 1019. The audit of VICE's source headers meets the per-file licence check

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski
- **Amends:** 1000, 1009

## Context

VICE's `COPYING` is the GPL's version 2, and a GPL-3.0-or-later project can port only a file whose own header says
"either version 2 of the License, or (at your option) any later version".
[ADR-1000](1000-the-project-is-licensed-under-gpl-3-0-or-later.md), item 4, and
[ADR-1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md) therefore gate each port on its file's header,
and ADR-1009 counts two files as known.

[vice.md](../references/vice.md), under "Licence clause per file (tag 3.10.0)", records an audit read on 2026-12-06:
the first 3,000 bytes of each of 526 `.c`, `.h`, `.cc` and `.cpp` files under `vice/src/` at tag 3.10.0, commit
`4d283a2e7dd59b7e378524878e81ecc7826b700c`, in the groups a port could draw on: the 6510 core, the CIA and VIA
cores, the C64's memory, PLA and CIA wiring, both VIC-II implementations, the drive, GCR, the IEC bus, disk images,
the virtual drive, tape, the SID wrappers, reSID and the cartridges. Every one carries the clause. The audit did not
read `vice/README`, which holds the copyright notice the headers point to, any file under `src/arch/`, or any data
file.

## Decision

1. **A port from a path the audit covers meets the per-file check.** A plan names such a file as a port source
   without reading its header again, and the step that ports it does not quote the header in its commit message.
2. **The step still names the upstream file and the tag and commit,** and the ported file keeps VICE's notice below
   the project's two header lines: the line "This file is part of VICE, the Versatile Commodore Emulator. See README
   for copyright notice.", the file's "Written by" lines, and the "either version 2 ... or (at your option) any later
   version" sentence, copied from the file as fetched. A reSID file keeps its own copyright line instead.
3. **The step escalates** when the file it fetches does not hold that sentence.
4. **A file outside the audit is read first:** a path the summary's table does not list, or any path at another tag.
   Its header is quoted as ADR-1009's rule 1 says, and the summary's table gains its row in the same change.
5. **Data files are not covered:** palette files, ROM images and the manual are not source files, and each is used
   only as its own record says.

## Options considered

- **Read and quote the header at every port step.** Rejected: the audit read those headers at the same tag, and a
  second reading of the same bytes adds a step to every VICE port without adding evidence.
- **Treat all of VICE as GPL-2.0-or-later.** Rejected: `COPYING` does not say so, and the audit stops at the groups
  it lists.
- **The audit meets the check for the paths it covers (chosen).**

## Consequences

- VICE is a usable second source for every chip in the audited groups, as
  [ADR-1008](1008-each-chip-is-ported-from-virtualc64-first.md), item 2, intends.
- The audit holds for tag 3.10.0. A port from a later VICE reads its file's header, since a header can change.
- `NOTICE.md` names VICE's authors through each ported file's "Written by" lines; the copyright notice in
  `vice/README` is read and quoted in `NOTICE.md` by the first story that ports a VICE file.
- A wrong smell: a VICE port whose file lacks the "Written by" lines, or that names no tag.

## References

- [vice.md](../references/vice.md), "Licence clause per file (tag 3.10.0)".
- [The index of sources](../references.md), open licence question 2.
