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
record, and the old record's status and index row say so. When the new record changes only part of the old one, it has a
line `- **Amends:** NNNN`, the old one stays `Accepted` with a note, "Accepted (amended by NNNN)", in its status line
and its index row, naming every record that amends it, and the new one's index row says "(amends NNNN)". A record
amended again keeps each number in its note, in ascending order, such as "Accepted (amended by 0012 and 0015)", and an
index row whose record both amends one and is amended holds both notes, the amends first. The old record's text is not
edited beyond its status line. A record that one record replaces while another changes the rules it held, in the same
change, names both on its status line and index row, "Superseded by NNNN and MMMM", and drops its "(amended by NNNN)"
note: an earlier amendment stays recorded in the amending record's `Amends:` line and its index row.
`node tools/check-adr-amendments.mjs`, which CI runs, fails when the Amends lines, the status lines and the index rows
disagree.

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
| [1000](1000-the-project-is-licensed-under-gpl-3-0-or-later.md) | The project is GPL-3.0-or-later, which every upstream source it ports, compiles or ships is compatible with, file by file | Accepted (amended by 1019) |
| [1001](1001-the-core-is-typescript-and-the-sid-is-cpp-compiled-to-webassembly.md) | The core is TypeScript run as plain JavaScript; the SID is libresidfp compiled to WebAssembly, never called per cycle; a chip moves to WebAssembly only on a measured miss | Accepted |
| [1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md) | The emulator runs in a dedicated Worker; audio, video, input and status pass through shared memory, or by transferred messages where the page is not cross-origin isolated, and both paths are tested | Accepted |
| [1003](1003-one-master-clock-steps-every-chip-each-cycle.md) | One master clock steps every chip each cycle, sparse events sit on a slot scheduler, the SID catches up lazily, and the 1541 runs on its own clock through an integer ratio | Accepted (amended by 1022) |
| [1004](1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md) | The site is GitHub Pages at `c64.ncode.io` behind Cloudflare's proxy, which adds the COOP, COEP and CORP headers; every run-time file is same-origin | Accepted |
| [1005](1005-the-audio-clock-paces-the-machine.md) | The audio device's consumption paces the machine; drift is absorbed by a resampling ratio within ±0.5%, never by dropping or doubling frames, and a timer paces it until audio runs | Accepted (amended by 1044 and 1049) |
| [1006](1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md) | The VIC-II writes one palette index per pixel of the whole raster into a triple buffer; a WebGL2 pipeline on the main thread applies the palette, the aspect ratio and the TV look | Accepted (amended by 1020) |
| [1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md) | Each chip keeps its state in one `ArrayBuffer` at offsets from one layout file, so snapshots, rewind and reset copy whole blocks, with versions checked on load | Accepted (amended by 1043) |
| [1008](1008-each-chip-is-ported-from-virtualc64-first.md) | Each chip is ported file by file from VirtualC64's core, with VICE as the second source, unless its design document says why it is written from the sources; independent suites prove the port | Accepted (amended by 1017) |
| [1009](1009-upstream-code-is-placed-by-the-licence-of-each-file.md) | A file's own header decides where its port lives: dual-licensed VirtualC64 files, Peddle and "or later" VICE files among the project's files, MPL-only files and libresidfp under `vendor/`, nothing fetched committed | Accepted (amended by 1019) |
| [1010](1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md) | The SID module builds with wasi-sdk to a bare `.wasm`; the oracle builds natively with CMake; both toolchains are fetched, pinned and cached | Accepted (amended by 1043) |
| [1011](1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md) | Commodore's ROMs are never committed or shipped: users supply them in the browser, tests read the folder in `C64_ROMS`, and CI decodes four secrets, skipping where they are missing | Accepted |
| [1012](1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md) | The site offers the MEGA65 Open ROMs' generic set (LGPL-3.0-or-later) as a built-in profile, for machine-code programs proved on it; BASIC programs and disks need Commodore's ROMs | Accepted |
| [1013](1013-library-programs-are-fetched-at-build-time-from-a-locked-manifest.md) | Library programs, starting with C64 Tank Wars, are fetched at build time from pinned releases by a lock file with SHA-256 hashes, and each states which ROMs it needs | Accepted |
| [1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) | VirtualC64's core at a pinned commit, with a trace runner, is the oracle both emulators' per-cycle traces are compared against; VICE's test programs overrule it, and all test data is fetched, never committed | Accepted (amended by 1018, 1036 and 1037) |
| [1015](1015-a-benchmark-gates-the-average-frame-time.md) | A headless benchmark gates the normalized average frame time in CI at a 10% regression, and the device budget, 25% of a frame, is measured by hand at each epic's end | Accepted (amended by 1023) |
| [1016](1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md) | Stories carry a planning tier: Fable plans `plan:fable` stories through the `fable-planner` agent and runbooks, Opus the rest, and nothing falls back to a weaker model (supersedes project-template 0097 in part) | Accepted (amended by 1031, 1032, 1034 and 1048) |
| [1017](1017-the-6510-is-ported-from-peddle.md) | The 6510 is ported case by case from Peddle, whose table holds micro-instruction numbers and whose dispatch is a `switch`; suites that do not come from Peddle prove it (amends 1008) | Accepted |
| [1018](1018-in-scope-cpu-a-singlesteptests-file-is-evidence-for-a-skip.md) | In scope `cpu`, a skip entry of the trace comparison may name a SingleStepTests file as its evidence, as well as a VICE test program (amends 1014) | Accepted (amended by 1024) |
| [1019](1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md) | A port from a VICE path the audit of 526 source headers at tag 3.10.0 covers meets the per-file "or any later version" check; the step still names the file and commit and keeps VICE's notice (amends 1000 and 1009) | Accepted |
| [1020](1020-the-palettes-rgb-values-are-copied-as-facts.md) | The sixteen RGB values of each palette are copied as facts and credited in `NOTICE.md`, never computed by the project's own code (amends 1006) | Accepted |
| [1021](1021-the-ane-and-lxa-magic-constants-are-ef-in-the-product-and-ee-under-test.md) | The ANE and LXA magic constants are configuration: `$EF` for both in the product, `$EE` for both in the test suites and oracle comparisons | Accepted (amended by 1028) |
| [1022](1022-the-loop-steps-the-chips-in-the-oracles-order.md) | Within a cycle the loop runs due events, both CIAs, the VIC-II, the CPU, the drives and the expansion port, VirtualC64's order, with direct CIA calls and the counter incremented last (amends 1003) | Accepted (amended by 1025 and 1027) |
| [1023](1023-the-benchmark-gate-compares-a-commit-with-its-base-on-one-machine.md) | CI's Benchmark job measures a commit and its base, its first parent, on one machine in alternating pairs and fails when the median ratio of their average frame times is above 1.10; no figures are recorded (amends 1015) | Accepted (amended by 1033) |
| [1024](1024-a-singlesteptests-file-is-evidence-for-a-cpu-bus-skip-in-either-scope.md) | A skip entry that masks only the CPU's `b.k`, `b.addr` and `b.data` columns in one opcode's cycle may name a SingleStepTests file as its evidence in scope `c64` too, as in scope `cpu` (amends 1018) | Accepted (amended by 1026) |
| [1025](1025-the-time-of-day-ticks-in-the-first-cycle-of-a-raster-line.md) | The CIAs' time-of-day events count a tenth in the first cycle of the raster line after it is due, where VirtualC64's increment at a line's end is first seen; sparse events still fire before the CIAs step (amends 1022) | Accepted (amended by 1029) |
| [1026](1026-the-oracles-runner-holds-its-cpu-where-rdy-holds-plas-stack-read.md) | The oracle's runner holds Peddle through its own RDY bit where RDY holds the dummy stack read of PLA, with SingleStepTests `68.json` and the RDY rule as evidence, and a held line of the comparison counts as the cycle it waits for (amends 1024) | Accepted |
| [1027](1027-the-cpu-samples-its-interrupt-lines-after-the-cycles-last-step.md) | The CPU's IRQ and NMI latches hold the lines after the last step of a cycle that can change them, so a line the expansion port pulls in a cycle is polled in the next, as in VirtualC64; `Cpu6510.sampleLines()` takes the sample after the expansion port's step (amends 1022) | Accepted |
| [1028](1028-lxas-magic-constant-is-ee-in-the-product.md) | The product's default of LXA's magic constant is `$EE`, which Wizball and VICE's `CPU/lax` programs need; ANE's stays `$EF`, and the suites and oracle comparisons keep `$EE` for both (amends 1021) | Accepted |
| [1029](1029-the-time-of-day-counts-the-mains-pulses-through-vices-divider.md) | Each CIA's time of day takes a pulse of the mains every 19,705 cycles from power-on and counts tenths through VICE's divider, which a write of the tenths to a stopped clock sets to 0; VICE's hzsync programs overrule VirtualC64's tenth timed from that write (amends 1025) | Accepted (amended by 1030) |
| [1030](1030-a-test-holds-hzsync6s-margin-around-its-measured-first-sync.md) | The margin of VICE's hzsync6 around its measured first `sync` is what the replay's test asserts and VICE's summary states; no decision record is the source of its figures, and the ones in ADR-1029's consequence give way to the test's (amends 1029) | Accepted |
| [1031](1031-a-change-to-a-decision-record-is-planned-on-opus-unless-it-meets-a-fable-criterion.md) | Writing, amending or superseding a decision record is no `plan:fable` criterion: such a story is planned on Opus unless its content, need or topic meets another of ADR-1016's Fable criteria (amends 1016) | Accepted (amended by 1048) |
| [1032](1032-fable-runs-through-the-templates-plan-fable-and-replan-fable.md) | Marcin starts each Fable run with the template's `/plan-fable`, for a `plan:fable` story, or `/replan-fable`, for a step two Opus re-plans left failing; a Fable plan runs as any plan, the ladder is the template's on every tier, and the tiers and the ledger hold (amends 1016) | Accepted (amended by 1034) |
| [1033](1033-a-story-that-adds-a-chips-output-may-land-above-the-benchmark-gate.md) | A pull request that adds a chip's output may land above the 10% gate when a person with write access labels it `benchmark-exempt` and its description gives the measured figures; the 25% device budget still binds (amends 1023) | Accepted |
| [1034](1034-marcin-starts-a-fable-run-from-a-claude-code-session-on-any-model.md) | Marcin starts each Fable run from a Claude Code session on any model: a session on Fable plans itself, and one on another model has one subagent on Fable plan, as the template's ADR-0909 says; where Fable isn't available the command stops, and nothing plans on another model (amends 1016 and 1032) | Accepted |
| [1035](1035-browser-tests-drive-chromium-through-playwright-core.md) | A browser test is a Vitest test in Node that starts Chromium through the pinned `playwright-core`, with SwiftShader, and serves the page from the repository's files with their types stripped; it skips without a browser, except where `CI` is `true`, and `C64_CHROMIUM` names another Chromium | Accepted |
| [1036](1036-the-oracle-comparison-compares-the-last-whole-frame-of-a-run.md) | In scope `c64` the oracle comparison also compares the last whole frame of a run, pixel by pixel, from a frame file each runner writes with `--frame` (amends 1014) | Accepted |
| [1037](1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md) | Where a measurement of the 6569 contradicts a VICE reference screenshot in some pixels, the ROM tests compare the screen with the reference corrected there, and `test/vice/vicii.txt` names the record with `adr <n>`; `VICII/colorfetchbug/main.prg` shows the byte at `$38FF` in row 32 (amends 1014) | Accepted (amended by 1038) |
| [1038](1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md) | A reference is what its folder's readme and history say, a screenshot of VICE or a picture drawn to match a C64; where captures of two 6569s differ the 6569R5's decides, and a correction is a list of bytes of graphics and runs of pixels; five references of `VICII/videomode` are corrected (amends 1037) | Accepted (amended by 1040) |
| [1039](1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md) | A multicolour sprite shows both bits of the pair it took last while its shift register is frozen for its own data cycles, as the 6569R3 of the readme of VICE's `VICII/spritefetchbug` shows it; the reference of `test-136-2a.prg`, which shows the pair's first bit alone, is corrected in 160 pixels | Accepted (amended by 1041) |
| [1040](1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md) | The three references of `VICII/vicii_timing` are corrected in 45 pixels each where the core keeps the 6569R5's pixels after a write that clears BMM or ECM and the oracle's at the right border, by ADR-1038's rules, and `test/vice/open-roms-vicii-timing.test.ts` proves the corrections on every push (amends 1038) | Accepted (amended by 1042) |
| [1041](1041-vices-x64sc-shows-both-bits-of-a-frozen-sprites-pair-as-a-6569-and-as-an-8565.md) | VICE's x64sc at the tag `docs/references/vice.md` pins, built headless and run on `VICII/spritefetchbug/test-136-2a.prg` as VICE's list runs it, shows both bits of sprite 0's frozen pair as a 6569 and as an 8565, the core's 160 pixels; ADR-1039's "VICE was not run" gives way to the run, and no emulator the project reads draws the reference's pixels (amends 1039) | Accepted |
| [1042](1042-vices-x64sc-draws-the-pixels-of-vicii-timing-past-the-window-as-its-references-do.md) | VICE's x64sc at the tag `docs/references/vice.md` pins, built headless and run on the three programs of `VICII/vicii_timing` with the chip models of VICE's list, draws the background in the six pixels past the window that ADR-1040 corrects, as the references do, as a 6569 and as an 8565, and each reference's pixels in all 45 as a 6569; ADR-1040's "no run of VICE has shown it" gives way to the run (amends 1040) | Accepted |
| [1043](1043-a-snapshot-keeps-the-sid-modules-saved-state-not-its-memory.md) | A snapshot's `SIDW` block holds the state the SID's wrapper saves, 100,240 bytes, never the module's fixed memory of 384 pages; the module is a WASI reactor for `wasm32-wasip1` that imports nothing (amends 1007, 1010) | Accepted |
| [1044](1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md) | The Worker clears the audio ring by writing 0 to its samples, since only the AudioWorklet moves `A_READ`; it takes the AudioContext's state, rate and latency setting from `audioClock` and `audioTarget` alone, never from the ring's header, refuses a value outside its range, gives the SID the AudioContext's rate, and lets the audio clock pace only a machine with a SID on the shared path (amends 1005) | Accepted (amended by 1046 and 1049) |
| [1045](1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md) | One iteration of the audio loop runs slices of 2 ms of machine time for at most 4 ms of real time, waits on `A_WAKE` only where the ring has reached its target plus a slice, and yields through `setImmediate` or a `MessageChannel` message, since a browser holds a nested `setTimeout` of 0 ms back by 4 ms; it makes up nothing after a stall, and the machine is ahead of the sound by less than the target, two slices and an audio block | Accepted (amended by 1049) |
| [1046](1046-the-transfer-path-paces-by-the-frames-the-worklet-still-holds.md) | On the transfer path the Worker paces by the frames it posted less those the worklet's last `audioStatus` reports consumed, and the frames it holds; it posts whole messages of 512 frames from a pool of eight, holds the frames while the pool is empty, waits at its gate for the next report or 4 ms, and drops the frames it holds when the audio clock starts; the audio clock paces this path where `init` carried an `audioPort` (amends 1044) | Accepted (amended by 1049) |
| [1047](1047-the-page-holds-a-key-until-the-machine-has-run-two-whole-frames-with-it.md) | The page keeps a key that goes up in the input block until the Worker's status word `S_INPUT_HELD` names the block that held it first, which the machine has then run two whole frames with; the page holds no key by a time of its own clock | Accepted |
| [1048](1048-a-fable-story-records-decisions-only-and-is-sized-before-its-fable-run.md) | A `plan:fable` story is a `Record decisions` task with no product code; a Sonnet subagent sizes each story from `PLAN-CONTEXT.md` before Fable designs it; a run that stops for size posts its work, and a `Record decisions` task whose decisions a posted Fable report fixes is `plan:opus` (amends 1016 and 1031) | Accepted |
| [1049](1049-the-worklet-steers-by-the-highest-fill-and-the-page-switches-the-audio.md) | The worklet's drift control steers its resampling ratio by the ring's highest fill of two windows of 16 quanta against the fill the Worker's loop leaves, and plays once the ring holds half of it; the Worker writes `S_AUDIO_UNDERRUNS`, `S_AUDIO_RATIO_PPM` and the underrun warning at its status tick, with the transfer path's ratio from `audioStatus`; the page's audio is on while its AudioContext and the machine both run, the worklet's channel is made at load, the latency setting is a slider, and the processor is a thin module built as a worker script; the SID engine's surplus of frames shows as the machine's speed (amends 1005, 1044, 1045 and 1046) | Accepted |
