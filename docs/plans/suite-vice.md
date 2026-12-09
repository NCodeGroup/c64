# Example plan: a suite of test programs, VICE's CPU, CIA and interrupt programs

The plan that ran VICE's CPU, CIA and interrupt programs on the whole machine, for
[#64](https://github.com/NCodeGroup/c64/issues/64). A story labelled `plan:pattern` whose `Pattern plan:` line names
this file follows it, such as one that runs another of VICE's folders by exit code once the machine has what its
programs need ([ADR-1016](../decisions/1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md)).
The plan is copied below from its `## Goal` on with its boxes open, as its steps were before they ran; a plan that
follows it starts its own steps open too. The copy leaves out the fix steps the plan's review added, and links each
issue it names outside code, where the plan writes the bare number.

## What changes from one member to the next

- The folders: which lines of VICE's `testbench/c64-testlist.in` the list's generator keeps, and the file the list
  goes into.
- The options the runner honours. This member honours `cia-new`; a line whose option the machine can't give yet,
  such as `vicii-ntsc`, a mounted disk or sprite DMA, is `needs` and doesn't run.
- The planning run. Its results decide the generator's `bug` and `needs` patterns, the counts the list's test
  checks, and the files and the hash of hashes of the set in `test/data.lock.json`.
- The fixes. A failure the planning run traces to a port difference, with the oracle's first difference, is fixed
  test-first, as the time of day's carry is here. Every other failure gets a Bug, a sub-issue of the epic, with its
  evidence.
- The test files the folders are split into, by how long each runs, and the job that runs them: a program that
  needs Commodore's ROMs runs in the ROM tests job, and `pnpm run test` leaves its files out.
- The design document whose open questions the programs settle, and the references that record the planning run.

## The plan

## Goal
VICE's CPU, CIA and interrupt test programs run on the whole machine in CI. A harness in `test/vice/` starts each
program as VICE's autostart does, on Commodore's ROMs from `C64_ROMS`, and stops at its first write to `$D7FF`, `$00`
for a pass, or at its cycle limit. A committed list, `test/vice/programs.txt`, holds one line per program and CIA
with its limit and its expected result: every line of type `exitcode` with a program that VICE's own list has in
`CPU/`, `CIA/` and `interrupts/`. The plan fixes the time of day's carry, which the planning run traced to a port
difference with the oracle; each other failing program has an open Bug, and `docs/designs/cpu.md` closes Q1 to Q5
and Q10 with the programs that settle them.

## Context for the executor
- Prelude: `./.template/Use-Node.ps1`
- Setup: `pnpm install --frozen-lockfile` has run in this worktree; the main checkout already has its `node_modules`,
  so nothing was installed there. The oracle is built in this worktree's `.cache/oracle/` (`node tools/oracle/fetch.mjs`,
  with CMake and the Visual Studio 2022 Build Tools); `node tools/trace-compare.mjs` rebuilds it when its sources
  change. The Done-when commands fetch the Open ROMs (`node tools/fetch-assets.mjs`) and the set `vice-testprogs`
  (`node tools/fetch-test-data.mjs vice-testprogs`) themselves.
- Build: `pnpm run build` (it type-checks `test/` with `tsc --project test/tsconfig.json`)
- Test: `pnpm run test`
- Lint: `pnpm run lint` (Biome: line width 120, two-space indent, single quotes, semicolons, trailing commas, LF).
  Before each Done-when, run `pnpm exec biome check --write <the step's .ts files>`, so the formatter's layout and
  import order are in place.
- Conventions: every new `.ts` file starts with the two lines `// Copyright © NCode Group` and
  `// SPDX-License-Identifier: GPL-3.0-or-later`, a blank line, then a comment that says what the file does. A claim
  about hardware or about VICE's programs cites `docs/references/`. A test that needs fetched data fails under CI
  (`REQUIRE_TEST_DATA` in `test/cpu/harte-runner.ts`) and skips locally. The harness follows `test/lorenz/`.
- Gotchas:
  - On this PC `C64_ROMS` is set only in the user's environment. A Done-when that runs Commodore's ROMs copies it
    into its process with `if (-not $env:C64_ROMS) { $env:C64_ROMS = [Environment]::GetEnvironmentVariable('C64_ROMS', 'User') }`
    and sets `ROMS_REQUIRED` to `1`, so a missing folder fails instead of skipping. Never copy a ROM image into the
    repository.
  - Run times on the planning PC, 2026-12-08: step 7's script about 2 s; step 8's script about 30 s and its fetch of
    252 files about a minute; step 9's suite 5 s; step 10's `vice-cia.test.ts` 69 s; step 13, a check step, runs
    lint, build and `pnpm run test` (34 s together) and `vice-cpu.test.ts` (95 s): give it 6 minutes.
  - Node.js 26.13.1 (through the prelude) runs `.ts` files directly. Steps 7 and 8 save a script outside the
    repository, run it with the repository root as its argument and delete it.
  - `node tools/trace-compare.mjs <start> --require-oracle` fails when the oracle's tools are missing, instead of
    skipping as it does without the flag.
  - A script or command never passes a relative path to a .NET method, such as `[IO.File]::ReadAllText`,
    `[IO.File]::WriteAllText` or `[IO.Directory]::GetFiles`: .NET resolves it against the process's folder, which
    `Set-Location` doesn't move and which in a Copilot session is the main checkout, not the plan's worktree. Use
    `Get-Content -LiteralPath`, `Set-Content -LiteralPath` or `Get-ChildItem`, or make the path absolute first with
    `Join-Path (Get-Location) <path>`.

## Decisions
- Kind: feature. The issue's only label, `plan:opus`, maps to no kind, and it asks for a new harness. The time of
  day's carry is a bug the planning run found, so it keeps the bugfix kind's pair: step 3 adds the failing test,
  step 4 fixes the cause.
- Scope: [#64](https://github.com/NCodeGroup/c64/issues/64) only. The run named
  [#64](https://github.com/NCodeGroup/c64/issues/64) and [#73](https://github.com/NCodeGroup/c64/issues/73), and
  [#73](https://github.com/NCodeGroup/c64/issues/73) was closed by pull request
  [#90](https://github.com/NCodeGroup/c64/pull/90) before this plan.
- Protected paths: Marcin wrote in this session, "i authorized edits to protected paths" (2026-12-08). Step 11 edits
  `.github/workflows/roms.yml` and step 9 `package.json` under it.
- The list holds every line of type `exitcode` that names a program in `testbench/c64-testlist.in` under `CPU/`,
  `CIA/` and `interrupts/`: 342 lines, 294 programs, in VICE's order. A generator script (step 7) writes it from
  VICE's list at the pin, so its 342 lines aren't typed by hand. Each line is `<path>,<old|new>,<limit>,<expect>`.
- `VICII/rasterirq/rasterirq_hold.prg` is of type `screenshot`: it needs a picture, so it isn't on the list, as the
  issue allows; [#78](https://github.com/NCodeGroup/c64/issues/78) runs it with `interrupts/irqdma` once
  [#6](https://github.com/NCodeGroup/c64/issues/6) brings pixels and sprite DMA. `interrupts/nmitest` is of type
  `interactive` (presses of RESTORE) and isn't on it either.
- A program starts as VICE's autostart starts it: after READY, the PRG at `$0801`, VARTAB (`$2D`/`$2E`) one past
  it, as LOAD sets it, and R, U, N, RETURN in the keyboard buffer (`$0277`, count at `$C6`). Measured 2026-12-08:
  typing RUN through the matrix, as Lorenz's harness does, failed `CPU/Acid800/cpu_timing.prg` and
  `CIA/shiftregister/cia-sp-test-oneshot-old.prg`, which pass from the buffer; without VARTAB, `CIA/tod/hour-test.prg`
  and `ampmtest.prg` stopped with "?OUT OF DATA ERROR IN 50". Lorenz's harness stays as it is: all its programs pass.
- `cia-new` makes both CIAs `'8521'` with `timerBBug` off: in VICE the timer B bug is the old model's alone
  (`docs/references/cia-6526.md`). With the bug on, `cia-timer-newcias.prg` and `ciavarious/cia3new`, `cia3anew`,
  `cia4new` and `cia8new` failed; off, they pass. A line without `cia-new` runs the core's default, the 6526.
- The limit is VICE's timeout for the line, counted from power-on, as `-limitcycles` counts. The slowest pass,
  `CPU/decimalmode/scanner.prg`, needs 712,147,247 of its 750,000,000 cycles (2026-12-08); every other pass has at
  least 3,341,278 cycles to spare. A test's Vitest timeout is its limit over 2,000 cycles a millisecond, at least
  60 s; the planning PC ran about 19,000 cycles a millisecond that day.
- The expectations: `pass`; `fail` for VICE's `expect:error` (24 lines); `timeout` for `expect:timeout` (17 lines);
  `bug <n>` for a program that fails where VICE expects a pass; `needs ntsc`, `needs drive` or `needs sprites` for a
  program the machine can't run yet, which is listed and skipped, as Lorenz's `nextdisk` programs are.
- `needs sprites`: the 19 lines of `interrupts/irqdma/` and 20 of `CPU/sha`, `CPU/shs` and `CPU/shxy` (variants 2
  to 5). Each writes `$FF`, and a trace comparison from the same start first differs where the oracle's VIC-II holds
  the CPU with BA and ours doesn't, such as `shaabsy4.prg` at cycle 2,268,373 of its start state; the core's VIC-II
  never sets `spriteDma`. Sprite DMA is [#6](https://github.com/NCodeGroup/c64/issues/6)'s, so these get no Bug.
- Bugs filed on 2026-12-08 as sub-issues of [#5](https://github.com/NCodeGroup/c64/issues/5), each with its
  evidence: [#91](https://github.com/NCodeGroup/c64/issues/91), 64 lines of `CIA/shiftregister/cia-sdr-icr/` (the
  oracle fails them too: the traces are equal through the write of `$FF`);
  [#92](https://github.com/NCodeGroup/c64/issues/92), `CIA/tod/hzsync1`, `hzsync3` and `hzsync6` (the first
  difference is [#80](https://github.com/NCodeGroup/c64/issues/80)'s held PLA cycle, so
  [#92](https://github.com/NCodeGroup/c64/issues/92) is blocked by [#80](https://github.com/NCodeGroup/c64/issues/80));
  [#93](https://github.com/NCodeGroup/c64/issues/93), `CPU/lax` (passes only with `lxaMagic` at `$EE`, against
  ADR-1021, `plan:fable`, for Marcin); [#94](https://github.com/NCodeGroup/c64/issues/94),
  `interrupts/irq-ackn-bug/irq-ack-vicii.prg`.
- The time of day's carry, root cause: `todTick` carries when `incBcd` of a field reaches `0x60` (tenths `0x10`),
  where the oracle's `TOD::increment()` carries only from `0x59` (tenths `0x09`) and masks seconds and minutes with
  `0x7F` (`.cache/oracle/vc64/VCCore/Components/CIA/TOD.cpp`, read 2026-12-08). So seconds of `0x69` carry in ours
  and count on to `0x70` in the oracle. Evidence: on `CIA/tod/fix-min.prg` the comparison first differs at cycle
  21,745,922, a read of `$DD0B` that gives `02` in ours and `01` in the oracle. With the fix, `fix-min.prg` and
  `fix-sec.prg` pass and the comparisons of `c64-cia1-tod` and `c64-cia2-tod` stay equal.
- Comparisons in both scopes, `cpu` and `c64`, set ANE's and LXA's constant to the oracle's `$EE`, as ADR-1021
  item 3 says every start state does; `ORACLE_MAGIC` in `cpu-machine.ts` names the value once for both. Scope `c64`'s
  setting was found while tracing `CPU/lax`.
- The harness keeps the product's constants, `$EF`, as Lorenz's does: `CPU/ane` passes with them and `CPU/lax`
  fails, and with `$EE` the opposite happens. [#93](https://github.com/NCodeGroup/c64/issues/93) carries the
  question to Marcin; no decision record changes here.
- Q4 departs from the issue's "closed by the program it names": its program, `interrupts/irqdma`, needs sprite DMA.
  Q4 closes on the oracle's `c64-vic-raster-irq`, and its row hands `irqdma` to
  [#6](https://github.com/NCodeGroup/c64/issues/6) and [#78](https://github.com/NCodeGroup/c64/issues/78). Q5 adds
  `interrupts/cia-int` and `CIA/irqdelay`, which pass on both CIAs. Q13's "in E2" check is done by `CPU/cpuport/test1.prg`
  and Lorenz `cpuport`, so its row says so too.
- Three test files, `vice-cpu`, `vice-cia` and `vice-interrupts`, so Vitest runs them in parallel; `pnpm run test`
  leaves them out, as it does Lorenz's, and the ROM tests job runs them by their `(needs C64_ROMS)` names. `ci.yml`
  is unchanged: the runner's tests use made-up programs on the Open ROMs and the list's tests read only the
  repository.
- The lock's set `vice-testprogs` holds 269 files, sorted: the 252 programs the list runs and the set's 17 other
  files. `roms.yml` caches `.cache/test-data`, which holds the sets `lorenz` and `vice-testprogs`, under the job's own
  key, `test-data-roms-`, since `ci.yml` caches every set under `test-data-`.
- The example plan, `docs/plans/suite-vice.md`, is this plan from `## Goal` on, behind a header that says what
  changes from one member of the family to the next. Step 1 copies it from `PLAN.md`, so the two can't drift.
- Changelog: one entry under `### Added` in `changelog.d/20261209-issue-64.md`. The project is pre-release with
  `release: none`, so there is no `Release:` line, and the time of day's fix adds no entry: no stable release
  shipped the wrong carry.

## Out of scope
- Fixing [#91](https://github.com/NCodeGroup/c64/issues/91), [#92](https://github.com/NCodeGroup/c64/issues/92),
  [#93](https://github.com/NCodeGroup/c64/issues/93) or [#94](https://github.com/NCodeGroup/c64/issues/94), adding an
  entry to `tools/oracle/skips.json`, or changing `aneMagic`, `lxaMagic`, `MAGIC` or ADR-1021.
- VICE's VIC-II programs ([#6](https://github.com/NCodeGroup/c64/issues/6)), the drive's
  ([#9](https://github.com/NCodeGroup/c64/issues/9)), NTSC, and any change to `test/lorenz/`.
- Any change under `packages/` beyond `cia.ts`, `c64-headless.ts` and `cpu-machine.ts`, and any change to `ci.yml`.
- Filing issues: the planning session filed the Bugs.

## Steps

### [ ] 1. Commit the example plan of a suite of test programs
- Files: `docs/plans/suite-vice.md` (new)
- Change: create the file with the header below, then one blank line, then the text of `PLAN.md` from its line
  `## Goal` to its end, unchanged. Write LF line endings.
    ```markdown
    # Example plan: a suite of test programs, VICE's CPU, CIA and interrupt programs

    The plan that ran VICE's CPU, CIA and interrupt programs on the whole machine, for
    [#64](https://github.com/NCodeGroup/c64/issues/64). A story labelled `plan:pattern` whose `Pattern plan:` line names
    this file follows it, such as one that runs another of VICE's folders by exit code once the machine has what its
    programs need ([ADR-1016](../decisions/1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md)).
    The plan is copied below as it was written, before its steps ran, so its boxes are open; a plan that follows it
    starts its own steps open too.

    ## What changes from one member to the next

    - The folders: which lines of VICE's `testbench/c64-testlist.in` the list's generator keeps, and the file the list
      goes into.
    - The options the runner honours. This member honours `cia-new`; a line whose option the machine can't give yet,
      such as `vicii-ntsc`, a mounted disk or sprite DMA, is `needs` and doesn't run.
    - The planning run. Its results decide the generator's `bug` and `needs` patterns, the counts the list's test
      checks, and the files and the hash of hashes of the set in `test/data.lock.json`.
    - The fixes. A failure the planning run traces to a port difference, with the oracle's first difference, is fixed
      test-first, as the time of day's carry is here. Every other failure gets a Bug, a sub-issue of the epic, with its
      evidence.
    - The test files the folders are split into, by how long each runs, and the job that runs them: a program that
      needs Commodore's ROMs runs in the ROM tests job, and `pnpm run test` leaves its files out.
    - The design document whose open questions the programs settle, and the references that record the planning run.

    ## The plan
    ```
- Pattern: `docs/plans/chip-instance-cia1.md`, the header of an earlier example plan.
- Done when: `$n = [string][char]13; $p = (Get-Content -Raw -LiteralPath PLAN.md) -replace $n, ''; $d = (Get-Content -Raw -LiteralPath docs/plans/suite-vice.md) -replace $n, ''; $g = $p.Substring($p.IndexOf([string][char]10 + '## Goal') + 1); if ($d.StartsWith('# Example plan: a suite of test programs') -and $d.Contains('## What changes from one member to the next') -and $d.EndsWith($g)) { node .template/check-markdown.mjs; exit $LASTEXITCODE } else { exit 1 }`

### [ ] 2. Record the facts the harness rests on
- Files: `docs/references/vice-testprogs.md` (edit), `docs/references/c64-memory-map.md` (edit), `docs/references.md` (edit)
- Change: append the section of the first block below to the end of `vice-testprogs.md`, after one blank line.
- Change: insert the section of the second block into `c64-memory-map.md` right before its line `## Open items`,
  followed by one blank line.
- Change: in `docs/references.md`, insert the first row of the third block right after the row that starts
  `| C64-Wiki, "Screen RAM";`, and the second row right after the row that starts `| VICE's test programs |`.
    ```markdown
    ## The CPU, CIA and interrupt programs

    Read on 2026-12-08 at the pin: `testbench/c64-testlist.in`; and VICE's `src/autostart.c` at the mirror's tag `3.10.0`,
    https://github.com/VICE-Team/svn-mirror/blob/3.10.0/vice/src/autostart.c.

    - `c64-testlist.in` has 343 lines of type `exitcode` in `CPU/`, `CIA/` and `interrupts/`. One, `../CPU/cpuport/`,
      names no program and mounts the cartridge `initvalue.crt`. The other 342 name 294 programs: a program that runs
      on both CIAs has a line with `cia-old` and one with `cia-new`.
    - Their options: `cia-old`, `cia-new`, `vicii-pal`, `vicii-ntsc` (five lines), `mountd81:ciaflag.d81`
      (`CIA/1581/ciaflag.prg`), `comment:` notes, `expect:error` (24 lines, all in `CIA/shiftregister/cia-sdr-icr/`)
      and `expect:timeout` (17 lines: the 16 of `CPU/cpujam/` and `interrupts/irqnoack/ackraster.prg`). Timeouts run
      from 5,500,000 cycles (`CPU/cpuport/test1.prg`) to 750,000,000 (`CPU/decimalmode/scanner.prg`).
    - `interrupts/nmitest/nmitest.prg` and `nmitest2.prg` are of type `interactive`, "repeatedly press RESTORE".
    - VICE's autostart, once it has loaded a program, feeds its run command into the keyboard buffer with
      `kbdbuf_feed(AutostartRunCommand)`; the commands it offers are `"RUN\r"` and `"RUN:\r"` (`autostart.c`, lines
      208 to 209 and 978 to 986).
    - A run on 2026-12-08 on the planning PC (Node.js 26.13.1, Commodore's ROMs), with the harness of `test/vice/`
      and the time of day's carry of [#64](https://github.com/NCodeGroup/c64/issues/64): of the 297 lines it runs,
      185 wrote `$00` as VICE expects, the 24
      `expect:error` lines wrote `$FF`, the 17 `expect:timeout` lines never wrote `$D7FF` (15 jammed the CPU), and 71
      wrote `$FF` where VICE expects `$00`: the other 64 lines of `cia-sdr-icr/`, `CIA/tod/hzsync1.prg`, `hzsync3.prg`
      and `hzsync6.prg`, `CPU/lax/lax.prg`, `lax-none.prg` and `lax-border.prg`, and
      `interrupts/irq-ackn-bug/irq-ack-vicii.prg`. The slowest pass, `CPU/decimalmode/scanner.prg`, wrote `$00` after
      712,147,247 of its 750,000,000 cycles, in 38 s.
    - In that run 39 lines needed sprite DMA, which the core's VIC-II doesn't do yet: the 19 of `interrupts/irqdma/`,
      and `shaabsy2` to `shaabsy5` and `shazpy2` to `shazpy5` of `CPU/sha/`, `shsabsy2` to `shsabsy5` of `CPU/shs/`, and
      `shxy2` to `shxy5` and `shyx2` to `shyx5` of `CPU/shxy/`. Each wrote `$FF`, and a comparison with the oracle from
      the same start first differs where the oracle's VIC-II holds the CPU with BA and ours doesn't.
    - Typing RUN through the keyboard matrix instead failed `CPU/Acid800/cpu_timing.prg` and
      `CIA/shiftregister/cia-sp-test-oneshot-old.prg`, which pass from the keyboard buffer. Leaving BASIC's VARTAB as
      the boot left it failed `CIA/tod/hour-test.prg` and `ampmtest.prg` with "?OUT OF DATA ERROR IN 50". With the
      timer B bug on, the new CIA failed `CIA/cia-timer/cia-timer-newcias.prg` and `cia3new`, `cia3anew`, `cia4new`
      and `cia8new` of `CIA/ciavarious/`; VICE gives the bug to the old model alone (`docs/references/cia-6526.md`).
    ```
    ```markdown
    ## BASIC's pointers and the keyboard buffer

    Read on 2026-12-08: C64-Wiki, "Memory (BASIC)", https://www.c64-wiki.com/wiki/Memory_(BASIC), and "631-640",
    https://www.c64-wiki.com/wiki/631-640.

    - `$2B`/`$2C`, TXTTAB, is the BASIC program's start, normally `$0801`. `$2D`/`$2E`, VARTAB, is the start of the
      variables: it "is set automatically one byte after the end of program code each time a program is LOADed or a
      line of code entered". `$2F`/`$30`, ARYTAB, and `$31`/`$32`, STREND, bound the arrays, and "RUN also starts with
      releasing variable (and array) values".
    - `$0277` to `$0280`, KEYD, is the KERNAL's keyboard buffer: "When a key is pressed, the new character is placed
      in memory at position 631+PEEK(198), then the content of address 198 is incremented", and the KERNAL takes the
      character at 631 first. The page's example puts 13, RETURN, into it.
    - A run on 2026-12-08 put a program at `$0801`, VARTAB one past it, `$52 $55 $4E $0D` (R, U, N and RETURN) at
      `$0277` and 4 at `$C6` after READY, on Commodore's ROMs and on the Open ROMs: BASIC ran the program.
    ```
    ```markdown
    | C64-Wiki, "Memory (BASIC)" and "631-640" | <https://www.c64-wiki.com/wiki/Memory_(BASIC)>, <https://www.c64-wiki.com/wiki/631-640> | The pages as fetched; read 2026-12-08 | Not seen | BASIC's VARTAB and the keyboard buffer, which VICE's harness sets | LINK | Facts only |
    | VICE `src/autostart.c` | <https://github.com/VICE-Team/svn-mirror/blob/3.10.0/vice/src/autostart.c> | Tag `3.10.0`, `4d283a2e7dd59b7e378524878e81ecc7826b700c`; read 2026-12-08 | GPL-2.0-or-later by its header | The run command autostart feeds into the keyboard buffer | LINK | — |
    ```
- Change: in those two rows, replace `LINK` with a link to the summary, as the rows around them link theirs: in the
  first, the text `[c64-memory-map.md]` directly followed by `(references/c64-memory-map.md)`; in the second,
  `[vice-testprogs.md]` directly followed by `(references/vice-testprogs.md)`. The plan writes them apart because its
  copy in `docs/plans/` is checked for links too.
- Pattern: the dated "Read ... at the pin" sections of `docs/references/vice-testprogs.md`.
- Done when: `$v = Get-Content -Raw -LiteralPath docs/references/vice-testprogs.md; $m = Get-Content -Raw -LiteralPath docs/references/c64-memory-map.md; $r = Get-Content -Raw -LiteralPath docs/references.md; if ($v.Contains('## The CPU, CIA and interrupt programs') -and $v.Contains('712,147,247 of its 750,000,000 cycles') -and $m.Contains("## BASIC's pointers and the keyboard buffer") -and $m.IndexOf('## BASIC') -lt $m.IndexOf('## Open items') -and $r.Contains('| C64-Wiki, "Memory (BASIC)" and "631-640" |') -and $r.Contains("| VICE $([char]96)src/autostart.c$([char]96) |") -and $r.Contains('[c64-memory-map.md]' + '(references/c64-memory-map.md) | Facts only |') -and -not $r.Contains('| LINK |')) { node .template/check-markdown.mjs; exit $LASTEXITCODE } else { exit 1 }`

### [ ] 3. Add the failing test of the time of day's carry from 59
- Files: `test/cia/cia-tod.test.ts` (edit)
- Change: insert the block below right before the line `  it('flips AM and PM when the hours leave 11', () => {`,
  after the `it.each` that ends with `'carries %j to %j'`. It fails until step 4: today seconds or minutes of `0x69`
  and `0x79` carry.
    ```ts
      it.each([
        [
          [0x08, 0x30, 0x69, 0x09],
          [0x08, 0x30, 0x70, 0x00],
        ],
        [
          [0x08, 0x30, 0x79, 0x09],
          [0x08, 0x30, 0x00, 0x00],
        ],
        [
          [0x08, 0x69, 0x59, 0x09],
          [0x08, 0x70, 0x00, 0x00],
        ],
        [
          [0x08, 0x79, 0x59, 0x09],
          [0x08, 0x00, 0x00, 0x00],
        ],
      ])('carries from 59 only, as TOD::increment() does: %j to %j', (from, to) => {
        const rig = createCia();
        setTime(rig.cia, from[0]!, from[1]!, from[2]!, from[3]!);
        todTick(rig);
        expect(readTime(rig.cia)).toEqual(to);
      });

    ```
- Pattern: the `it.each` named `'carries %j to %j'` above it.
- Done when: `pnpm exec biome ci --error-on-warnings test/cia/cia-tod.test.ts; if ($LASTEXITCODE) { exit 1 }; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step3.json'; pnpm exec vitest run test/cia/cia-tod.test.ts -t 'carries from 59 only' --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; if ($r.numFailedTests -eq 4 -and $r.numPassedTests -eq 0) { exit 0 } else { exit 1 }`

### [ ] 4. Carry the time of day only from 9 tenths and from 59
- Files: `packages/core/src/cia/cia.ts` (edit)
- Change: replace the constant `const BCD_60 = 0x60;` with
  `const BCD_59 = 0x59; // the last second of a minute and the last minute of an hour`.
- Change: replace the doc comment of `todTick()`,
  `/** One tenth passes: the time counts in BCD and the alarm is compared, as TOD::increment() does past its test. */`,
  with this one, indented two spaces as the method is:
    ```ts
      /**
       * One tenth passes: the time counts in BCD and the alarm is compared, as TOD::increment() does past its test. A
       * field carries only from 9 tenths or from 59: any other value, BCD or not, counts on (TOD.cpp).
       */
    ```
- Change: in `todTick()`, replace the first block below with the second; the rest of the method, from
  `tod[TOD_MIN] = 0;` on, stays.
    ```ts
        const tenth = incBcd(tod[TOD_TENTH]!);
        if (tenth < BCD_TENS) {
          tod[TOD_TENTH] = tenth;
        } else {
          tod[TOD_TENTH] = 0;
          const sec = incBcd(tod[TOD_SEC]!);
          if (sec < BCD_60) {
            tod[TOD_SEC] = sec;
          } else {
            tod[TOD_SEC] = 0;
            const min = incBcd(tod[TOD_MIN]!);
            if (min < BCD_60) {
              tod[TOD_MIN] = min;
            } else {
    ```
    ```ts
        if (tod[TOD_TENTH] !== BCD_NINE) {
          tod[TOD_TENTH] = incBcd(tod[TOD_TENTH]!);
        } else {
          tod[TOD_TENTH] = 0;
          if (tod[TOD_SEC] !== BCD_59) {
            tod[TOD_SEC] = incBcd(tod[TOD_SEC]!) & TOD_BCD_MASK;
          } else {
            tod[TOD_SEC] = 0;
            if (tod[TOD_MIN] !== BCD_59) {
              tod[TOD_MIN] = incBcd(tod[TOD_MIN]!) & TOD_BCD_MASK;
            } else {
    ```
- Pattern: `TOD::increment()` in `.cache/oracle/vc64/VCCore/Components/CIA/TOD.cpp`, lines 34 to 85.
- Done when: `if ((Get-Content -Raw -LiteralPath packages/core/src/cia/cia.ts).Contains('BCD_60')) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cia/cia.ts; if ($LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/cia; if ($LASTEXITCODE) { exit 1 }; node tools/trace-compare.mjs test/trace/c64-cia1-tod.start.json --require-oracle; if ($LASTEXITCODE) { exit 1 }; node tools/trace-compare.mjs test/trace/c64-cia2-tod.start.json --require-oracle; exit $LASTEXITCODE`

### [ ] 5. Give scope c64 comparisons the oracle's ANE and LXA constant
- Files: `packages/core/src/headless/cpu-machine.ts` (edit), `packages/core/src/headless/c64-headless.ts` (edit), `test/headless/c64-headless.test.ts` (edit)
- Change: in `cpu-machine.ts`, insert this right before the comment line
  `// The cycle of the first opcode fetch: in cycles 0 and 1, reset's vector reads, pc0 is still 0.`, followed by a
  blank line:
    ```ts
    /**
     * The ANE and LXA constant of every trace comparison, in both scopes: MAGIC.oracle of docs/lookups/opcodes.ts, the
     * oracle's (ADR-1021 item 3).
     */
    export const ORACLE_MAGIC = 0xee;
    ```
  and in `powerOn()` replace the two lines
  `// MAGIC.oracle of docs/lookups/opcodes.ts: the trace compares against the oracle (ADR-1021 item 3).` and
  `this.cpu.aneMagic = this.cpu.lxaMagic = 0xee;` with the one line `this.cpu.aneMagic = this.cpu.lxaMagic = ORACLE_MAGIC;`.
- Change: in `c64-headless.ts`, add `import { ORACLE_MAGIC } from './cpu-machine.ts';` after the import of
  `C64TraceWriter`, and in the constructor insert `this.cpu.aneMagic = this.cpu.lxaMagic = ORACLE_MAGIC;` between
  `this.setRoms(roms);` and `this.powerOn();`.
- Change: in `c64-headless.test.ts`, add `import { MAGIC } from '../../docs/lookups/opcodes.ts';` and
  `import { ORACLE_MAGIC } from '../../packages/core/src/headless/cpu-machine.ts';` to the imports, and insert this
  test as the first inside `describe('HeadlessC64', () => {`:
    ```ts
      it.skipIf(SKIP)("runs ANE and LXA with the oracle's constant, as every comparison does (ADR-1021 item 3)", () => {
        const { machine } = started({});
        expect(ORACLE_MAGIC).toBe(MAGIC.oracle);
        expect([machine.cpu.aneMagic, machine.cpu.lxaMagic]).toEqual([MAGIC.oracle, MAGIC.oracle]);
      });
    ```
- Pattern: `CpuMachine.powerOn()` in `cpu-machine.ts`.
- Done when: `node tools/fetch-assets.mjs; if ($LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/headless test/headless; if ($LASTEXITCODE) { exit 1 }; pnpm exec tsc --project test/tsconfig.json; if ($LASTEXITCODE) { exit 1 }; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step5.json'; pnpm exec vitest run test/headless --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; $t = @($r.testResults.assertionResults | Where-Object { $_.title -like 'runs ANE and LXA*' -and $_.status -eq 'passed' }); if ($r.numFailedTests -ne 0 -or $t.Count -ne 1) { exit 1 }; node tools/trace-compare.mjs test/trace/c64-boot.start.json --require-oracle; exit $LASTEXITCODE`

### [ ] 6. Run one of VICE's programs on the whole machine
- Files: `test/vice/runner.ts` (new), `test/vice/runner.test.ts` (new)
- Change: `runner.ts`, after the two header lines and a blank line:
    ```ts
    // Runs one of VICE's test programs on the whole machine as VICE's autostart starts it: boots the ROMs to READY, puts
    // the program into RAM at $0801, sets BASIC's VARTAB one past it, feeds RUN and RETURN into the keyboard buffer, and
    // stops at the program's first write to the debug cartridge's register, $D7FF, $00 when it passed, or at the cycle
    // limit, counted from power-on as VICE's -limitcycles counts it (docs/references/vice-testprogs.md, "The CPU, CIA and
    // interrupt programs"; docs/references/c64-memory-map.md, "BASIC's pointers and the keyboard buffer").

    import { C64Machine, NO_DEBUG_EXIT, type RomSet, STOP_DEBUG_CART, STOP_JAM } from '../../packages/core/src/index.ts';
    import { bootToReady, EARLY_STOPS, screen } from '../machine-helpers.ts';

    /** The address every program of the list loads at (vice-testprogs.md). */
    export const VICE_LOAD_ADDRESS = 0x0801;
    /** VARTAB, BASIC's pointer to its variables, one past the program: low byte, then high byte (c64-memory-map.md). */
    export const VARTAB = 0x2d;
    /** KEYD, the KERNAL's keyboard buffer (c64-memory-map.md). */
    export const KEYBOARD_BUFFER = 0x0277;
    /** The number of keys in the keyboard buffer (c64-memory-map.md). */
    export const KEYBOARD_COUNT = 0xc6;
    /** R, U, N and RETURN: the run command VICE's autostart feeds into the keyboard buffer (vice-testprogs.md). */
    export const RUN_COMMAND: readonly number[] = [0x52, 0x55, 0x4e, 0x0d];

    /** The CIA of a line of the list: `old`, the 6526, or `new`, the 8521 without the timer B bug (VICE's `cia-new`). */
    export type ViceCia = 'old' | 'new';

    /** How a run ended: at a write to $D7FF, at the cycle limit, or at a jam of the CPU. */
    export type ViceEnd = 'exit' | 'limit' | 'jam';

    /** The result of one run. */
    export interface ViceRun {
      /** The first byte written to $D7FF, or `NO_DEBUG_EXIT`. */
      readonly exit: number;
      /** How the run ended. */
      readonly ended: ViceEnd;
      /** The master counter when the run ended: the cycles from power-on. */
      readonly cycles: number;
      /** Screen RAM as `screen` reads it when the run ended. */
      readonly screen: string[];
    }

    /**
     * A machine with `roms` and both CIAs of the model `cia` names, booted to READY, with `prg`, a PRG file (its load
     * address, low byte first, then its bytes), in RAM, RUN in the keyboard buffer and the debug cartridge plugged in.
     */
    export function startVice(roms: RomSet, prg: Uint8Array, cia: ViceCia): C64Machine {
      if (prg.length < 3) throw new RangeError(`a PRG of ${prg.length} bytes holds no program`);
      const load = (prg[0] ?? 0) | ((prg[1] ?? 0) << 8);
      if (load !== VICE_LOAD_ADDRESS) throw new RangeError(`the PRG loads at $${load.toString(16)}, not at $0801`);
      const m = new C64Machine();
      m.setRoms(roms);
      if (cia === 'new') {
        for (const chip of [m.cia1, m.cia2]) {
          chip.model = '8521';
          chip.timerBBug = false;
        }
      }
      m.powerOn();
      bootToReady(m);
      const body = prg.subarray(2);
      const end = load + body.length;
      m.poke(load, body);
      m.poke(VARTAB, Uint8Array.of(end & 0xff, end >> 8));
      m.poke(KEYBOARD_BUFFER, Uint8Array.from(RUN_COMMAND));
      m.poke(KEYBOARD_COUNT, Uint8Array.of(RUN_COMMAND.length));
      m.setDebugCartridge(true);
      return m;
    }

    /** Runs `prg` as `startVice` starts it until it writes $D7FF, the CPU jams or the master counter reaches `limit`. */
    export function runVice(roms: RomSet, prg: Uint8Array, cia: ViceCia, limit: number): ViceRun {
      const m = startVice(roms, prg, cia);
      let stop = 0;
      while (stop === 0 && m.cycle < limit) stop = m.run(limit - m.cycle) & EARLY_STOPS;
      const ended: ViceEnd = (stop & STOP_DEBUG_CART) !== 0 ? 'exit' : (stop & STOP_JAM) !== 0 ? 'jam' : 'limit';
      return { exit: ended === 'exit' ? m.debugExit : NO_DEBUG_EXIT, ended, cycles: m.cycle, screen: screen(m) };
    }
    ```
- Change: `runner.test.ts` is `test/lorenz/runner.test.ts` with these differences. Its comment: "The runner of
  VICE's programs, on the Open ROMs, with programs of the list's shape: a BASIC line with SYS at $0801 and the code
  after it (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs")." It imports `KEYBOARD_BUFFER`,
  `KEYBOARD_COUNT`, `RUN_COMMAND`, `runVice`, `startVice`, `VARTAB` and `VICE_LOAD_ADDRESS` from `./runner.ts`, and
  not `node:fs`, `node:path` or `TEST_DATA`. Keep `TIMEOUT`, `JAM`, `STUB`, `prg`, `PASSES`, `FAILS_FIRST`, `LOOPS`
  and `BLANK_ROMS` (prg's doc: "A PRG whose code, at $080E, is `code`."; FAILS_FIRST's comment ends "fails, then
  writes $00."); drop `LORENZ_DATA`, `LORENZ_FETCHED` and the last `describe`; add
  `const LIMIT = 4_000_000; // well past the Open ROMs' READY, about 190,000 cycles after power-on` after `TIMEOUT`.
  The `describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)("the runner of VICE's programs", ...)` holds six
  tests, each `{ timeout: TIMEOUT }` and on `readOpenRoms()`:
  - 'puts the program at $0801, VARTAB one past it and RUN in the keyboard buffer': `startVice(..., PASSES, 'old')`;
    `end = VICE_LOAD_ADDRESS + PASSES.length - 2`; RAM from `VICE_LOAD_ADDRESS` to `end` equals `PASSES.subarray(2)`;
    `[ram[VARTAB], ram[VARTAB + 1]]` is `[end & 0xff, end >> 8]`; the four bytes at `KEYBOARD_BUFFER` are
    `[0x52, 0x55, 0x4e, 0x0d]`; `ram[KEYBOARD_COUNT]` is `RUN_COMMAND.length`;
    `[m.cia1.model, m.cia2.model, m.cia1.timerBBug, m.cia2.timerBBug]` is `['6526', '6526', true, true]`.
  - 'makes both CIAs 8521s without the timer B bug for the new CIA': with `'new'`, that array is
    `['8521', '8521', false, false]`.
  - 'stops at a write of $00 to $D7FF': `runVice(..., PASSES, 'old', LIMIT)` ended `'exit'`, exit `0x00`, cycles
    below `LIMIT`.
  - 'keeps the first byte written to $D7FF': `FAILS_FIRST` on `'new'`, ended `'exit'`, exit `0xff`.
  - 'ends when the master counter reaches the limit': `LOOPS`, ended `'limit'`, exit `NO_DEBUG_EXIT`, cycles exactly
    `LIMIT`.
  - 'ends when the CPU jams': `prg(JAM)`, ended `'jam'`, exit `NO_DEBUG_EXIT`, cycles below `LIMIT`.
  The `describe("the runner of VICE's programs refuses", ...)` keeps Lorenz's two refusals, calling
  `runVice(BLANK_ROMS, <prg>, 'old', LIMIT)`; drop the `expect(LORENZ_LOAD_ADDRESS)` line.
- Pattern: `test/lorenz/runner.ts` and `test/lorenz/runner.test.ts`.
- Done when: `node tools/fetch-assets.mjs; if ($LASTEXITCODE) { exit 1 }; pnpm exec tsc --project test/tsconfig.json; if ($LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/vice; if ($LASTEXITCODE) { exit 1 }; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step6.json'; pnpm exec vitest run test/vice/runner.test.ts --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; if ($r.numPassedTests -eq 8 -and $r.numFailedTests -eq 0) { exit 0 } else { exit 1 }`

### [ ] 7. List VICE's CPU, CIA and interrupt programs
- Files: `test/vice/programs.txt` (new), `test/vice/programs.ts` (new), `test/vice/programs.test.ts` (new)
- Change: save the script below to `Join-Path ([IO.Path]::GetTempPath()) 'list-vice.mjs'`, run it with
  `node <that file> (Get-Location).Path` from the repository root, then delete it. It writes `test/vice/programs.txt`
  from VICE's list at the pin; any error it prints is an escalation.
    ```js
    import { writeFileSync } from 'node:fs';
    import { join } from 'node:path';

    const root = process.argv[2];
    const commit = 'e7aa2aab2e5ac4208fcd53acd4bb237902149e4f';
    const url = `https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/${commit}/testbench/c64-testlist.in`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`c64-testlist.in: HTTP ${response.status}`);
    const SPRITES = /^(interrupts\/irqdma\/|CPU\/sha\/sha(abs|zp)y[2-5]\.prg$|CPU\/shs\/shsabsy[2-5]\.prg$|CPU\/shxy\/sh(xy|yx)[2-5]\.prg$)/;
    const BUGS = [
      [91, /^CIA\/shiftregister\/cia-sdr-icr\//],
      [92, /^CIA\/tod\/hzsync[136]\.prg$/],
      [93, /^CPU\/lax\/lax(-none|-border)?\.prg$/],
      [94, /^interrupts\/irq-ackn-bug\/irq-ack-vicii\.prg$/],
    ];
    const out = [
      "# VICE's CPU, CIA and interrupt programs that test/vice/ runs: every line of type exitcode with a program in",
      '# testbench/c64-testlist.in of the set vice-testprogs, in its order (docs/references/vice-testprogs.md, "The CPU,',
      '# CIA and interrupt programs"). Fields: the path in the set, the CIA (old: the 6526; new: the 8521 without the',
      "# timer B bug, VICE's cia-new), the cycle limit from power-on (VICE's timeout), and what the harness expects:",
      '# pass ($00 at $D7FF), fail (another byte, as VICE expects with expect:error), timeout (no write, as VICE expects',
      '# with expect:timeout), bug <n> (fails, as the open Bug <n> records), or needs <ntsc|drive|sprites> (not run).',
    ];
    for (const line of (await response.text()).split(/\r?\n/)) {
      if (!/^\.\.\/(CPU|CIA|interrupts)\//.test(line)) continue;
      const [dir, name, type, timeout, ...options] = line.split(',');
      if (type !== 'exitcode' || name === '') continue;
      const path = `${dir.slice(3)}${name}`;
      const cia = options.includes('cia-new') ? 'new' : 'old';
      let expect = options.includes('expect:error') ? 'fail' : options.includes('expect:timeout') ? 'timeout' : 'pass';
      if (options.includes('vicii-ntsc')) expect = 'needs ntsc';
      else if (options.some((o) => o.startsWith('mount'))) expect = 'needs drive';
      else if (SPRITES.test(path)) expect = 'needs sprites';
      else if (expect === 'pass') {
        const bug = BUGS.find(([, pattern]) => pattern.test(path));
        if (bug !== undefined) expect = `bug ${bug[0]}`;
      }
      out.push(`${path},${cia},${Number(timeout)},${expect}`);
    }
    writeFileSync(join(root, 'test', 'vice', 'programs.txt'), `${out.join('\n')}\n`);
    console.log(`programs.txt: ${out.length - 6} programs`);
    ```
- Change: `programs.ts`, after the header lines: a comment, "Reads test/vice/programs.txt, the list of VICE's CPU,
  CIA and interrupt programs that test/vice/ runs: one line per program and CIA, with its cycle limit and what the
  harness expects of it (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs")."; then
  `import { readFileSync } from 'node:fs';` and `import type { ViceCia } from './runner.ts';`; then, each export with
  a doc comment:
  - `type ViceNeed = 'ntsc' | 'drive' | 'sprites'` and `type ViceExpect = 'pass' | 'fail' | 'timeout' |
    { readonly bug: number } | { readonly needs: ViceNeed }`, each member with a trailing comment as in `LorenzStatus`
    of `test/lorenz/programs.ts`; `interface ViceProgram { readonly path: string; readonly cia: ViceCia; readonly
    limit: number; readonly expect: ViceExpect }`.
  - Unexported: `FIELDS = 4`, `PATH = /^(CPU|CIA|interrupts)\/[A-Za-z0-9._/-]+\.prg$/`, `LIMIT = /^[1-9][0-9]*$/`,
    `BUG = /^bug ([1-9][0-9]*)$/`, `NEEDS = /^needs (ntsc|drive|sprites)$/`, and `parseExpect(text, where)`, which
    returns `pass`, `fail` or `timeout` as they are, `{ bug: Number(...) }` or `{ needs: ... as ViceNeed }`, else throws
    `${where}: ${text} is not pass, fail, timeout, bug <n> or needs <ntsc|drive|sprites>`.
  - `parseVicePrograms(text: string): ViceProgram[]`: for each line of `text.split('\n')`, `trimEnd()` it; skip `''`
    and lines that start with `#`; `where` is `` `test/vice/programs.txt line ${index + 1}` ``. Throw, in this order:
    `${where}: ${fields.length} fields, not ${FIELDS}`; `${where}: ${path} is not a program of CPU/, CIA/ or
    interrupts/` when `PATH` fails or a segment is `..`; `${where}: the CIA ${cia} is not old or new`;
    `${where}: the limit ${limit} is not a cycle count` when `LIMIT` fails or the number isn't a safe integer;
    `${where}: ${path} on the ${cia} CIA is listed twice` for a second `path,cia`. Push
    `{ path, cia, limit: Number(limit), expect: parseExpect(expect, where) }`.
  - `VICE_PROGRAMS: readonly ViceProgram[] = parseVicePrograms(readFileSync(new URL('./programs.txt', import.meta.url), 'utf8'))`.
- Change: `programs.test.ts`, after the header lines: a comment, "The list of VICE's programs against VICE's own list
  (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs"), and the refusals of its parser."; a
  helper `written(p)` that gives the expectation as the list writes it (`pass`, `bug 91`, `needs drive`, ...) and
  `find(path, cia)`; then these tests:
  - "holds the 342 lines of type exitcode with a program from CPU/, CIA/ and interrupts/": 342 programs; the count of
    each `written` value is `{ pass: 185, fail: 24, timeout: 17, 'bug 91': 64, 'bug 92': 3, 'bug 93': 3, 'bug 94': 1,
    'needs ntsc': 5, 'needs drive': 1, 'needs sprites': 39 }`; 74 lines on `'new'`; 294 distinct paths; the limit of
    `CPU/decimalmode/scanner.prg` is `750_000_000`.
  - "expects a pass from the programs that settle the CPU design's interrupt questions": `find(...)?.expect` is
    `'pass'` for `irqnmi-old.prg` (`old`) and `irqnmi-new.prg` (`new`) of `interrupts/irqnmi/`;
    `branchquirk-old.prg` and `branchquirk-nmiold.prg` (`old`) and `branchquirk-new.prg` and `branchquirk-nminew.prg`
    (`new`) of `interrupts/branchquirk/`; `cia-int-irq.prg` and `cia-int-nmi.prg` (`old`) and `cia-int-irq-new.prg`
    and `cia-int-nmi-new.prg` (`new`) of `interrupts/cia-int/`; and `CPU/cpuport/test1.prg` (`old`).
  - "runs no program that needs a picture or a key, as VICII/rasterirq and interrupts/nmitest do": no path starts
    with `VICII/` or `interrupts/nmitest/`.
  - In `describe("the parser of the list of VICE's programs")`: 'skips comments and blank lines and reads bugs and
    needs': `parseVicePrograms('# a comment\n\nCPU/a.prg,new,5,bug 7\nCIA/b.prg,old,6,needs drive\r\n')` equals
    `[{ path: 'CPU/a.prg', cia: 'new', limit: 5, expect: { bug: 7 } }, { path: 'CIA/b.prg', cia: 'old', limit: 6,
    expect: { needs: 'drive' } }]`; and an `it.each(...)('refuses %j', ...)` of these texts and messages:
    `'CPU/a.prg,old,1'` and `/line 1: 3 fields, not 4/`; `'VICII/a.prg,old,1,pass'` and
    `/VICII\/a\.prg is not a program of CPU\/, CIA\/ or interrupts\//`; `'CPU/../a.prg,old,1,pass'` and
    `/CPU\/\.\.\/a\.prg is not a program/`; `'CPU/a.prg,mid,1,pass'` and `/the CIA mid is not old or new/`;
    `'CPU/a.prg,old,0,pass'` and `/the limit 0 is not a cycle count/`; `'CPU/a.prg,old,1,maybe'` and
    `/maybe is not pass, fail, timeout, bug <n> or needs/`; `'CPU/a.prg,old,1,pass\nCPU/a.prg,old,2,pass'` and
    `/line 2: CPU\/a\.prg on the old CIA is listed twice/`.
- Pattern: `test/lorenz/programs.ts` and `test/lorenz/programs.test.ts`.
- Done when: `$h = (Get-FileHash -LiteralPath test/vice/programs.txt -Algorithm SHA256).Hash.ToLowerInvariant(); if ($h -ne '9491eb38db354b6ba1b98a06bb34e4340d26756cf506eaa5dab228ebe82b4ae2') { exit 1 }; pnpm exec tsc --project test/tsconfig.json; if ($LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/vice; if ($LASTEXITCODE) { exit 1 }; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step7.json'; pnpm exec vitest run test/vice/programs.test.ts --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; if ($r.numPassedTests -eq 11 -and $r.numFailedTests -eq 0) { exit 0 } else { exit 1 }`

### [ ] 8. Pin the programs the list runs in the test-data lock
- Files: `test/data.lock.json` (edit), `test/vice/programs.test.ts` (edit)
- Change: save the script below to `Join-Path ([IO.Path]::GetTempPath()) 'lock-vice.mjs'`, run it with
  `node <that file> (Get-Location).Path` from the repository root, then delete it. It adds the SHA-256 of each
  program the list runs to the set `vice-testprogs`, keeps the set's 17 files, and sorts the set's keys; any error it
  prints is an escalation.
    ```js
    import { createHash } from 'node:crypto';
    import { readFileSync, writeFileSync } from 'node:fs';
    import { join } from 'node:path';

    const root = process.argv[2];
    const commit = 'e7aa2aab2e5ac4208fcd53acd4bb237902149e4f';
    const list = readFileSync(join(root, 'test', 'vice', 'programs.txt'), 'utf8');
    const runs = new Set();
    for (const line of list.split('\n')) {
      if (line === '' || line.startsWith('#')) continue;
      const [path, , , expect] = line.split(',');
      if (!expect.startsWith('needs ')) runs.add(path);
    }
    const lockPath = join(root, 'test', 'data.lock.json');
    const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
    const set = lock.sets['vice-testprogs'];
    const files = { ...set.files };
    for (const path of runs) {
      const response = await fetch(`https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/${commit}/${path}`);
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      files[path] = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
    }
    set.files = Object.fromEntries(Object.keys(files).sort().map((key) => [key, files[key]]));
    writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
    console.log(`vice-testprogs: ${Object.keys(set.files).length} files, ${runs.size} of them run`);
    ```
- Change: in `programs.test.ts`, add `import { readFileSync } from 'node:fs';` as the first import, and insert this
  test right before the test "runs no program that needs a picture or a key, ...":
    ```ts
      it('has each program it runs in the set vice-testprogs of the lock, at the pin', () => {
        const lock = JSON.parse(readFileSync(new URL('../data.lock.json', import.meta.url), 'utf8'));
        const set = lock.sets['vice-testprogs'];
        expect([set.repository, set.commit, set.path]).toEqual([
          'libsidplayfp/VICE-testprogs',
          'e7aa2aab2e5ac4208fcd53acd4bb237902149e4f',
          '',
        ]);
        const runs = new Set(VICE_PROGRAMS.filter((p) => !written(p).startsWith('needs ')).map((p) => p.path));
        const files = Object.keys(set.files);
        expect(runs.size).toBe(252);
        expect(files.filter((f) => runs.has(f)).length).toBe(252);
        const others = files.filter((f) => !runs.has(f));
        expect(others.every((f) => f.startsWith('interrupts/irqdma/') || f === 'VICII/rasterirq/rasterirq_hold.prg')).toBe(
          true,
        );
      });
    ```
- Pattern: the set `lorenz` of `test/data.lock.json` and its test in `test/lorenz/programs.test.ts`.
- Done when: `node tools/fetch-test-data.mjs vice-testprogs; if ($LASTEXITCODE) { exit 1 }; $f = (Get-Content -Raw -LiteralPath test/data.lock.json | ConvertFrom-Json -AsHashtable).sets.'vice-testprogs'.files; [string[]]$k = $f.Keys; [Array]::Sort($k, [StringComparer]::Ordinal); $t = ($k | ForEach-Object { "$_ $($f[$_])" }) -join '|'; $h = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($t))).ToLowerInvariant(); if ($h -ne '5ad85655e4eb6b4214aad824e77e23ab0f22ca0c066231eda4a8a0353664ea93') { exit 1 }; pnpm exec tsc --project test/tsconfig.json; if ($LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/vice; if ($LASTEXITCODE) { exit 1 }; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step8.json'; pnpm exec vitest run test/vice/programs.test.ts --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; if ($r.numPassedTests -eq 12 -and $r.numFailedTests -eq 0) { exit 0 } else { exit 1 }`

### [ ] 9. Run VICE's interrupt programs on Commodore's ROMs
- Files: `test/vice/suite.ts` (new), `test/vice/vice-interrupts.test.ts` (new), `package.json` (edit)
- Change: `suite.ts` is `test/lorenz/suite.ts` with these differences. Its comment: "Registers one test for each line
  of test/vice/programs.txt in a folder of VICE's programs, on Commodore's ROMs from C64_ROMS: a program the list
  expects to pass must write $00 to $D7FF, one it expects to fail another byte, one it expects to time out no byte,
  and one with a Bug must not write $00; a program that needs what the machine lacks is listed as skipped and never
  runs (docs/references/vice-testprogs.md, "The CPU, CIA and interrupt programs"). The programs come from the set
  vice-testprogs of test/data.lock.json, which tools/fetch-test-data.mjs fetches."
  - Constants: `VICE_DATA = join(TEST_DATA, 'vice-testprogs')`; `CYCLES_PER_MS = 2_000`, documented "The fewest
    cycles a run makes in a millisecond, anywhere it runs: a test's timeout is its limit over this."; `MIN_TIMEOUT =
    60_000`; `NEEDED: Readonly<Record<ViceNeed, string>> = { ntsc: 'an NTSC VIC-II', drive: 'the drive (#9)', sprites:
    "the VIC-II's sprites (#6)" }`.
  - `commodoreRoms` as Lorenz's. `run(context, program): ViceRun` reads `join(VICE_DATA, program.path)`, with the
    message `run node tools/fetch-test-data.mjs vice-testprogs`, and returns
    `runVice(set, bytes, program.cia, program.limit)`. `report(program, result)` starts
    `${program.path} on the ${program.cia} CIA ${end} after ${result.cycles} cycles:`.
  - `export function describeVice(folder: 'CPU' | 'CIA' | 'interrupts'): void` opens
    `` describe(`VICE's ${folder} programs`, ...) `` and, for each program of `VICE_PROGRAMS` whose path starts with
    `${folder}/`, with `name` `${program.path} on the ${program.cia} CIA` and
    `timeout = Math.max(MIN_TIMEOUT, Math.ceil(program.limit / CYCLES_PER_MS))`, registers with `{ timeout }`:
    `'pass'`: `${name} writes $00 to $D7FF ${NEEDS_ROMS}`, exit `0x00`; `'fail'`:
    `${name} writes a failure to $D7FF, as VICE expects ${NEEDS_ROMS}`, ended `'exit'` and exit not `0x00`;
    `'timeout'`: `${name} never writes $D7FF, as VICE expects ${NEEDS_ROMS}`, ended not `'exit'`; a bug:
    `${name} fails as #${expected.bug} records ${NEEDS_ROMS}`, exit not `0x00`, its message the report plus
    `\nthe program passes: mark it pass in test/vice/programs.txt`; a need: `it.skip` named
    `${name} needs ${NEEDED[expected.needs]}`, with an empty body. Each expectation's message is the report.
- Change: `vice-interrupts.test.ts`, after the header lines: the comment `// VICE's interrupts programs, on
  Commodore's ROMs (test/vice/suite.ts).`, `import { describeVice } from './suite.ts';` and `describeVice('interrupts');`.
- Change: in `package.json`, the script `test` becomes
  `vitest run --coverage --exclude \"test/lorenz/lorenz-*.test.ts\" --exclude \"test/vice/vice-*.test.ts\"`.
- Pattern: `test/lorenz/suite.ts` and `test/lorenz/lorenz-1.test.ts`.
- Done when: `if (-not (Get-Content -Raw -LiteralPath package.json).Contains('--exclude \"test/vice/vice-*.test.ts\"')) { exit 1 }; pnpm exec tsc --project test/tsconfig.json; if ($LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/vice package.json; if ($LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs vice-testprogs; if ($LASTEXITCODE) { exit 1 }; if (-not $env:C64_ROMS) { $env:C64_ROMS = [Environment]::GetEnvironmentVariable('C64_ROMS', 'User') }; $env:ROMS_REQUIRED = '1'; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step9.json'; pnpm exec vitest run test/vice/vice-interrupts.test.ts --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; if ($r.numPassedTests -eq 20 -and $r.numPendingTests -eq 19 -and $r.numFailedTests -eq 0) { exit 0 } else { exit 1 }`

### [ ] 10. Run VICE's CPU and CIA programs, and document how
- Files: `test/vice/vice-cpu.test.ts` (new), `test/vice/vice-cia.test.ts` (new), `CONTRIBUTING.md` (edit)
- Change: `vice-cpu.test.ts` and `vice-cia.test.ts` as `vice-interrupts.test.ts`, with `CPU` and `CIA` in the
  comment and in the call: `describeVice('CPU');` and `describeVice('CIA');`.
- Change: in `CONTRIBUTING.md`, replace the first text below with the second.
    ```markdown
    `pnpm run test` leaves out the three files that run Lorenz's programs, `test/lorenz/lorenz-*.test.ts`, because V8's coverage slows the core far too much for a whole-machine run; run them without coverage with `pnpm exec vitest run test/lorenz`.
    ```
    ```markdown
    `pnpm run test` leaves out the three files that run Lorenz's programs, `test/lorenz/lorenz-*.test.ts`, and the three that run VICE's, `test/vice/vice-*.test.ts`, because V8's coverage slows the core far too much for a whole-machine run; fetch VICE's with `node tools/fetch-test-data.mjs vice-testprogs` and run them all without coverage with `pnpm exec vitest run test/lorenz test/vice`.
    ```
- Pattern: `test/lorenz/lorenz-2.test.ts`.
- Done when: `if (-not (Get-Content -Raw -LiteralPath CONTRIBUTING.md).Contains('pnpm exec vitest run test/lorenz test/vice')) { exit 1 }; pnpm exec tsc --project test/tsconfig.json; if ($LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/vice; if ($LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs vice-testprogs; if ($LASTEXITCODE) { exit 1 }; if (-not $env:C64_ROMS) { $env:C64_ROMS = [Environment]::GetEnvironmentVariable('C64_ROMS', 'User') }; $env:ROMS_REQUIRED = '1'; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step10.json'; pnpm exec vitest run test/vice/vice-cia.test.ts --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; if ($r.numPassedTests -eq 184 -and $r.numPendingTests -eq 5 -and $r.numFailedTests -eq 0) { exit 0 } else { exit 1 }`

### [ ] 11. Fetch VICE's programs in the ROM tests job
- Files: `.github/workflows/roms.yml` (edit)
- Change: in the header comment, replace the three lines that start `# skips the tests with a notice and passes.`,
  `# suite, the set lorenz` and `# oracle, which the comparison` with these four:
    ```yaml
    # skips the tests with a notice and passes. No ROM image is committed or cached. It fetches the programs of Lorenz's
    # suite and VICE's, the sets lorenz and vice-testprogs of test/data.lock.json, which its tests run
    # (docs/references/lorenz-suite.md, docs/references/vice-testprogs.md), and builds the oracle, which the comparison of
    # test/trace/commodore-boot.start.json runs (docs/designs/emulator-design.md, 11.4).
    ```
- Change: replace the comment and the two steps `Restore Lorenz's suite` and `Fetch Lorenz's suite`, from the line
  `      # Lorenz's programs that test/data.lock.json pins,` to the line `          if ($LASTEXITCODE) { exit 1 }`
  before the comment `# VirtualC64's runner`, with:
    ```yaml
          # Lorenz's programs and VICE's that test/data.lock.json pins, cached by the lock's hash under this job's own key,
          # since ci.yml caches every set under test-data-, and checked file by file against the lock's SHA-256 hashes.
          - name: Restore the test programs
            if: steps.roms.outputs.present == 'true'
            uses: actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0
            with:
              path: .cache/test-data
              key: test-data-roms-${{ hashFiles('test/data.lock.json') }}
              restore-keys: test-data-roms-
          - name: Fetch the test programs
            if: steps.roms.outputs.present == 'true'
            run: |
              node tools/fetch-test-data.mjs lorenz
              if ($LASTEXITCODE) { exit 1 }
              node tools/fetch-test-data.mjs vice-testprogs
              if ($LASTEXITCODE) { exit 1 }
    ```
- Pattern: the steps it replaces.
- Done when: `$y = Get-Content -Raw -LiteralPath .github/workflows/roms.yml; if ($y.Contains('node tools/fetch-test-data.mjs vice-testprogs') -and $y.Contains('key: test-data-roms-') -and $y.Contains('restore-keys: test-data-roms-') -and $y.Contains('the sets lorenz and vice-testprogs') -and -not $y.Contains('test-data-lorenz-') -and -not $y.Contains("Restore Lorenz's suite")) { exit 0 } else { exit 1 }`

### [ ] 12. Close the CPU design's interrupt questions and describe the harness
- Files: `docs/designs/cpu.md` (edit), `docs/designs/emulator-design.md` (edit)
- Change: in `cpu.md`'s table of Open Questions, replace the whole rows that start `| Q1 |`, `| Q2 |`, `| Q3 |`,
  `| Q4 |`, `| Q5 |`, `| Q10 |` and `| Q13 |` with the rows below, one for one.
    ```markdown
    | Q1 | Does an NMI set I? 64doc says no; the NESdev table says yes | Yes (6.4) | Settled: the oracle's trace, `p` on the handler's first `s` line; on the whole machine VICE `interrupts/irqnmi` on both CIAs and Lorenz `nmi` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)). VICE `interrupts/nmitest` waits for presses of RESTORE and gives no exit code |
    | Q2 | Where does a page-crossing taken branch poll? | Cycles 2 and 4 (6.3) | Settled: VICE `interrupts/branchquirk`, its IRQ and NMI programs on both CIAs, and Lorenz `branchwrap` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)) |
    | Q3 | Is an NMI that falls during an IRQ's vector fetch lost? The Visual6502 wiki says it "needs to be studied" | Not lost: it stays in `nmiSeen` (6.4) | Settled: VICE `interrupts/irqnmi` passes on both CIAs ([#64](https://github.com/NCodeGroup/c64/issues/64)) |
    | Q4 | Do the interrupt samples and the poll run while RDY holds the CPU? | Yes (7) | Settled: the oracle's `c64-vic-raster-irq`, whose bad lines hold the CPU while the raster interrupt is pending. VICE `interrupts/irqdma` holds it with sprite DMA, which comes with [#6](https://github.com/NCodeGroup/c64/issues/6); [#78](https://github.com/NCodeGroup/c64/issues/78) runs it |
    | Q5 | The exact cycle a chip's line change reaches the detector | The loop's order, which is VirtualC64's ([virtualc64-c64-loop.md](../references/virtualc64-c64-loop.md), [virtualc64-c64-interrupts.md](../references/virtualc64-c64-interrupts.md)): the CIAs and the VIC-II step before the CPU, the expansion port after it, and the CPU samples at the end of its cycle (6.2) | Settled: the oracle's `c64-vic-raster-irq`, `c64-cia1-timer-irq` and `c64-cia2-timer-nmi`; on the whole machine VICE `interrupts/cia-int` and `CIA/irqdelay` pass on both CIAs ([#64](https://github.com/NCodeGroup/c64/issues/64)) |
    | Q10 | BRK polls only the IRQ in its last cycle: Peddle alone says so | As Peddle (6.3) | Settled: VICE `interrupts/irqnmi` passes on both CIAs, and Lorenz `irq` and `nmi` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)) |
    | Q13 | The value of `$01` right after reset | `$17`, with every line an input, after power-on and after reset: the oracle's (section 8) | Settled: by the oracle's source ([virtualc64-memory.md](../references/virtualc64-memory.md)), and on the whole machine Lorenz `cpuport` and VICE `CPU/cpuport/test1.prg` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)) |
    ```
- Change: in `cpu.md`, replace the two lines that start `The interrupt questions Q1 to Q5 and Q10 close in E2` and
  `tests; a change they force` with:
    ```markdown
    The interrupt questions Q1 to Q5 and Q10 are settled in E2 by Lorenz's suite and VICE's interrupt tests on the whole
    machine ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)); none
    of them changes a case of the `switch`.
    ```
- Change: in `emulator-design.md`, section 11.4, insert one blank line and this paragraph right after the line
  `drive 8, are listed as the drive's and not run.`:
    ```markdown
    VICE's harness, `test/vice/`, runs the programs `test/vice/programs.txt` lists: every line of type `exitcode` with a
    program in VICE's `testbench/c64-testlist.in` from `CPU/`, `CIA/` and `interrupts/`, 342 lines. It starts each as
    VICE's autostart does: it boots Commodore's ROMs to READY, puts the program at `$0801`, sets BASIC's VARTAB one past
    it and feeds `RUN` and RETURN into the keyboard buffer. It stops at the program's first write to `$D7FF`, or at the
    line's cycle limit, VICE's timeout, counted from power-on. A line's `cia-new` runs both CIAs as 8521s without the
    timer B bug. A line expects a pass, a failure or no write, as VICE's list does, or the failure an open Bug records,
    or names what the program needs and is not run: an NTSC VIC-II, the drive, or the VIC-II's sprites
    ([vice-testprogs.md](../references/vice-testprogs.md), "The CPU, CIA and interrupt programs").
    ```
- Pattern: the "Settled" rows of the same table, such as Q7.
- Done when: `$c = Get-Content -Raw -LiteralPath docs/designs/cpu.md; $e = Get-Content -Raw -LiteralPath docs/designs/emulator-design.md; $rows = @($c -split [string][char]10 | Where-Object { $_ -match '^\| Q(1|2|3|4|5|10|13) \|' -and $_.Contains('| Settled') }); if ($rows.Count -eq 7 -and $c.Contains('are settled in E2 by Lorenz') -and -not $c.Contains('close in E2, when the whole machine runs') -and -not $c.Contains('cpuport' + [char]96 + ' check it on the whole machine in E2') -and $e.Contains("VICE's harness, ") -and $e.Contains('timer B bug. A line expects a pass')) { node .template/check-markdown.mjs; exit $LASTEXITCODE } else { exit 1 }`

### [ ] 13. Check the build, the lint, the tests and VICE's CPU programs
- Files: none
- Change: none. This check runs about 2 minutes on the planning PC; give it 6.
- Done when: `pnpm run lint; if ($LASTEXITCODE) { exit 1 }; pnpm run build; if ($LASTEXITCODE) { exit 1 }; pnpm run test; if ($LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs vice-testprogs; if ($LASTEXITCODE) { exit 1 }; if (-not $env:C64_ROMS) { $env:C64_ROMS = [Environment]::GetEnvironmentVariable('C64_ROMS', 'User') }; $env:ROMS_REQUIRED = '1'; $o = Join-Path ([IO.Path]::GetTempPath()) 'vice-step13.json'; pnpm exec vitest run test/vice/vice-cpu.test.ts --reporter=json --outputFile=$o *> $null; $r = Get-Content -Raw -LiteralPath $o | ConvertFrom-Json; if ($r.numPassedTests -eq 93 -and $r.numPendingTests -eq 21 -and $r.numFailedTests -eq 0) { exit 0 } else { exit 1 }`

### [ ] 14. Add the changelog entry
- Files: `changelog.d/20261209-issue-64.md` (new)
- Change: the file holds exactly this, ending with one newline, with `ADR_LINK` replaced by the text `[ADR-1014]`
  directly followed by `(docs/decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)`,
  the link `changelog.d/20261208-issue-63.md` ends with; the plan writes it apart because its copy in `docs/plans/`
  is checked for links:
    ```markdown
    ### Added

    - VICE's CPU, CIA and interrupt programs run on the whole machine: the harness in `test/vice/` boots Commodore's ROMs from `C64_ROMS` to READY, puts each program into RAM, feeds RUN into the keyboard buffer as VICE's autostart does and stops at the program's first write to `$D7FF` or at its cycle limit. `test/vice/programs.txt` lists every program of VICE's `CPU`, `CIA` and `interrupts` folders that VICE runs by exit code, 342 lines, with the CIA each runs on and what each is expected to do, and CI's ROM tests job runs them from the set `vice-testprogs` of `test/data.lock.json` ([#64](https://github.com/NCodeGroup/c64/issues/64), ADR_LINK).
    ```
- Pattern: `changelog.d/20261208-issue-63.md`.
- Done when: `$t = Get-Content -Raw -LiteralPath changelog.d/20261209-issue-64.md; if ($t.StartsWith('### Added') -and $t.Contains('test/vice/programs.txt') -and $t.Contains('[ADR-1014]' + '(docs/decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md))') -and -not $t.Contains('ADR_LINK')) { node .template/check-markdown.mjs; exit $LASTEXITCODE } else { exit 1 }`

## Review checklist
- Every line of `test/vice/programs.txt` comes from VICE's list at the pin: its count, 342, and its hash match, and
  no `bug` line is a program that passes in the ROM tests job (each would fail its test with "the program passes").
- The ROM tests job of the pull request runs the three `vice-*.test.ts` files with Commodore's ROMs and passes; its
  run time stays well under the job's 45 minutes.
- `runVice` counts the limit from power-on and starts each program through the keyboard buffer, never the matrix.
- The TOD fix changes only the carry; `c64-cia1-tod` and `c64-cia2-tod` stay equal to the oracle.
- `ORACLE_MAGIC` is the only `0xee` left in `packages/core/src/headless/`.
- The Q rows of `docs/designs/cpu.md` name programs that pass in this pull request's ROM tests job.
- `docs/plans/suite-vice.md` equals this plan from `## Goal` on, without its fix steps, 15 on, and with each issue it
  names outside code written as a link.
