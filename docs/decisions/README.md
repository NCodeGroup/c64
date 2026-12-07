# Architecture Decision Records

How NCode C64 records its decisions: one short Markdown file per decision, kept in this folder and changed in
the same pull request as the code it explains.

## When to Write One

Write a record for a non-obvious choice that someone would otherwise question again: a design with real alternatives,
a trade-off that looks wrong without its reasons, or a departure from the project template. The conventions themselves
go in `AGENTS.md` or the instruction files it lists; a record explains why a convention is what it is.
`/analyze-decision` compares the options and writes one, in a worktree of its own, where it lands with the plan that
builds it. Work bigger than one plan starts as a design document in `docs/designs/`, from
[its template](../designs/_template.md), and each of its decisions becomes a record here when its phase lands.

## How to Write One

- Copy [0000-template.md](0000-template.md) to `NNNN-kebab-case-title.md`, starting from `1000`. Numbers below 1000
  are the project template's, in [project-template/](project-template/README.md), so an ADR number names one record
  across both folders. `.template/Test-AdrIndex.ps1` fails a new record numbered below 1000; records the project
  already had keep their numbers.
- Take a number no one else holds. Fetch first, then take the next number above both the highest record numbered 1000
  or more on `origin/<default branch>` and any record an open branch, pull request or worktree is writing. Check again
  after rebasing or merging the default branch, and when the number was taken meanwhile, renumber the file, its title,
  its index row and every link to it. Two records never share a number; `.template/Test-AdrIndex.ps1` fails when they
  do.
- Add the record to the index below, in the same change.

## Statuses

- `Proposed`: the decision is open.
- `Accepted`: the decision holds.
- `Deprecated`: the decision no longer applies, and nothing replaces it.
- `Superseded by NNNN`: a later record replaces it whole.

Never rewrite the decision of an accepted record; fixing a typo or a broken link is fine. A changed decision is a new
record, and the old record's status and index row say so. When the new record changes only part of the old one, the
old one stays `Accepted` with a note, "Accepted (amended by NNNN)", and the new one's index row says "(amends NNNN)".
The old record's text is not edited beyond its status line.

## What a Record Is

A record is a decision the project made, not an authority. Where an external standard or current security practice
governs, it wins: a record that conflicts with one is superseded to align with it, never cited to justify the
deviation.

## Writing Rules

- Write every section in the present tense, so it reads the same a year later: what is, and why. Avoid words that
  date it, such as "now", "new", "currently", "previously", "originally", "we decided to change" or "the first
  version"; the history belongs in the commit log and in the records a record supersedes.
- Give a volatile fact (a price, a quota, a limit, a supported version) its source and the date it was read, and mark
  an estimate as an estimate.
- Name a pinned tool, package, action or template version by the file that pins it, such as a workflow or
  `.copier-answers.yml`, never by its version number, so a routine pin bump leaves the record true.
- Keep a record short, and link to the code, issues and records it depends on rather than restating them.

## The Template's Decisions

The project template's own decisions are in [project-template/](project-template/README.md). Template updates replace
that folder. To decide otherwise, write a record here that says "Supersedes: project-template ADR-NNNN" and list the
override in `AGENTS.md`.

## Index

One row per record of NCode C64's own, numbered from 1000; an empty table means it has none. The template's
records are indexed in [project-template/](project-template/README.md).

| ADR | Decision | Status |
| --- | --- | --- |
| [1000](1000-the-project-is-licensed-under-gpl-3-0-or-later.md) | The project is GPL-3.0-or-later, which every upstream source it ports, compiles or ships is compatible with, file by file | Accepted |
| [1001](1001-the-core-is-typescript-and-the-sid-is-cpp-compiled-to-webassembly.md) | The core is TypeScript run as plain JavaScript; the SID is libresidfp compiled to WebAssembly, never called per cycle; a chip moves to WebAssembly only on a measured miss | Accepted |
| [1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md) | The emulator runs in a dedicated Worker; audio, video, input and status pass through shared memory, or by transferred messages where the page is not cross-origin isolated, and both paths are tested | Accepted |
| [1003](1003-one-master-clock-steps-every-chip-each-cycle.md) | One master clock steps every chip each cycle, sparse events sit on a slot scheduler, the SID catches up lazily, and the 1541 runs on its own clock through an integer ratio | Accepted |
| [1004](1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md) | The site is GitHub Pages at `c64.ncode.io` behind Cloudflare's proxy, which adds the COOP, COEP and CORP headers; every run-time file is same-origin | Accepted |
| [1005](1005-the-audio-clock-paces-the-machine.md) | The audio device's consumption paces the machine; drift is absorbed by a resampling ratio within ±0.5%, never by dropping or doubling frames, and a timer paces it until audio runs | Accepted |
| [1006](1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md) | The VIC-II writes one palette index per pixel of the whole raster into a triple buffer; a WebGL2 pipeline on the main thread applies the palette, the aspect ratio and the TV look | Accepted |
| [1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md) | Each chip keeps its state in one `ArrayBuffer` at offsets from one layout file, so snapshots, rewind and reset copy whole blocks, with versions checked on load | Accepted |
| [1008](1008-each-chip-is-ported-from-virtualc64-first.md) | Each chip is ported file by file from VirtualC64's core, with VICE as the second source, unless its design document says why it is written from the sources; independent suites prove the port | Accepted |
| [1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md) | A file's own header decides where its port lives: dual-licensed VirtualC64 files, Peddle and "or later" VICE files among the project's files, MPL-only files and libresidfp under `vendor/`, nothing fetched committed | Accepted |
| [1010](1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md) | The SID module builds with wasi-sdk to a bare `.wasm`; the oracle builds natively with CMake; both toolchains are fetched, pinned and cached | Accepted |
| [1011](1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md) | Commodore's ROMs are never committed or shipped: users supply them in the browser, tests read the folder in `C64_ROMS`, and CI decodes four secrets, skipping where they are missing | Accepted |
| [1012](1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md) | The site offers the MEGA65 Open ROMs' generic set (LGPL-3.0-or-later) as a built-in profile, for machine-code programs proved on it; BASIC programs and disks need Commodore's ROMs | Accepted |
| [1013](1013-library-programs-are-fetched-at-build-time-from-a-locked-manifest.md) | Library programs, starting with C64 Tank Wars, are fetched at build time from pinned releases by a lock file with SHA-256 hashes, and each states which ROMs it needs | Accepted |
| [1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) | VirtualC64's core at a pinned commit, with a trace runner, is the oracle both emulators' per-cycle traces are compared against; VICE's test programs overrule it, and all test data is fetched, never committed | Accepted |
| [1015](1015-a-benchmark-gates-the-average-frame-time.md) | A headless benchmark gates the normalized average frame time in CI at a 10% regression, and the device budget, 25% of a frame, is measured by hand at each epic's end | Accepted |
| [1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md) | Stories carry a planning tier: Fable plans `plan:fable` stories through the `fable-planner` agent and runbooks, Opus the rest, and nothing falls back to a weaker model (supersedes project-template 0097 in part) | Accepted |
