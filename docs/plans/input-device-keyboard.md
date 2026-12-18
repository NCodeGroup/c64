# Example plan: an input device, the keyboard

The plan that built the page's input model and its first input device, the keyboard by position and by symbol. A
story labelled `plan:pattern` whose `Pattern plan:` line names this file follows it, such as the joysticks and gamepads
of [#343](https://github.com/NCodeGroup/c64/issues/343), the touch joystick of
[#344](https://github.com/NCodeGroup/c64/issues/344) or the on-screen keyboard of
[#345](https://github.com/NCodeGroup/c64/issues/345)
([ADR-1016](../decisions/1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md)). The plan is
copied below from its `## Goal` on with its boxes open, as its steps were before they ran; a plan that follows it
starts its own steps open too. It names each file a step creates in a code span, as the repository was before the
step ran.

## How an input device is planned

- The device sets only its own words of the input block, the `ctl` words of section 4.3 of
  `docs/designs/emulator-design.md`, through `InputBlock.set` in `packages/web/src/input/input-block.ts`. The block
  sends all sixteen to `MachineClient.setInput`, which hands them to the Worker on either path. Neither changes for a
  new device.
- A module of pure functions beside `packages/web/src/input/keymap.ts` turns the device's state into its words, with a
  unit test for each rule in `test/web/`, as `test/web/keymap.test.ts` has.
- A class beside `packages/web/src/input/keyboard.ts` takes the device's events through an interface of the fields it
  reads, never a DOM type, and the page's clock through `KeyClock`, so its test runs in Node.js with a clock the test
  moves, as `test/web/keyboard.test.ts` does.
- `packages/web/src/app/App.tsx` makes the device once the Worker has answered `init`, wires its events and offers its
  setting, and `test/web/page-browser.test.ts` drives the built page in Chromium on both paths with a program on the
  Open ROMs that reads CIA 1 itself and turns the border red, as `keyWaitPrg` does.
- Section 4.3 of the design and the plan's changelog entry say what the device does.
- A device that takes keys on an element of the page, as the keyboard takes them on the screen's canvas, leaves
  Shift+Tab to the browser, so a user without a pointer can move the focus off it (WCAG 2.1, success criterion 2.1.2, No
  Keyboard Trap), and the page names the combination beside the element. The plan's steps 14 to 16, which the copy below
  leaves out, do this for the keyboard: `Keyboard.keydown` returns at once for Shift+Tab, and the page names the
  combination below the screen and puts its switches above the screen, where Shift+Tab reaches them.

## What changes from one input device to the next

- The words: the keyboard sets I_KEYS_LO, I_KEYS_HI and I_SPECIAL; a joystick sets I_JOY1 or I_JOY2, its five bits
  those of `JOYSTICK_BITS` in `packages/web/src/lookups/keyboard.ts`.
- The events: the keyboard reads `keydown` and `keyup` on the screen's canvas. The Gamepad API fires no event for a
  button or a stick, so a gamepad's device reads its state on a timer of the page's clock; the touch joystick reads
  pointer events on its own element.
- The hold: a device whose presses can be shorter than a frame, such as the on-screen keyboard's taps, keeps each in the
  input block until the Worker's `S_INPUT_HELD` names the block that held it first, as `Keyboard` does. The on-screen
  keyboard can hand its taps to `Keyboard` as `KeyEvent`s, so it shares the hold, both maps and SHIFT's rules.
- The page test's program: the keyboard's selects one port A line and waits for a port B line. A joystick's reads its
  port's register, `$DC00` for control port 2 and `$DC01` for control port 1
  ([c64-keyboard-matrix.md](../references/c64-keyboard-matrix.md), "Joystick lines on the same ports").
- The test on Commodore's KERNAL: the keyboard's types each character of the symbolic map. A device whose program
  reads the port itself needs none unless its story asks for one.
- What stays: `InputBlock`, `MachineClient.setInput`, the core's latch and the protocol, and the shape of the Done-when
  commands, which require each test they name to have passed in vitest's JSON report.

## Goal
The page collects the input block of section 4.3 of `docs/designs/emulator-design.md` and hands it to the Worker on both paths, and its first input device, the keyboard, types the host's keys on the C64's matrix while the screen has the focus: by position through `POSITIONAL_KEY_MAP`, the default, or by symbol through `SYMBOLIC_KEY_MAP`, a setting, with RESTORE, RUN/STOP, the C= key and SHIFT LOCK, each key held at least two frames. A test types every character of the symbolic map on Commodore's KERNAL and reads it back from screen RAM, which settles the shifted characters the lookup marks UNCONFIRMED. The plan is also the example `docs/plans/input-device-keyboard.md` for the stories that add the other input devices.

## Context for the executor
- Prelude: `./.template/Use-Node.ps1`
- Build: `pnpm run build`, which also type-checks the tests through `test/tsconfig.json`.
- Test: `pnpm run test`; lint: `pnpm run lint`.
- Setup, done in the worktree: `pnpm install --frozen-lockfile`, `node tools/fetch-assets.mjs` (the Open ROMs), `node tools/fetch-toolchains.mjs` (the wasi-sdk) and `pnpm run build` (which builds the SID module the page's build carries). The main checkout already had its `node_modules`, so nothing was installed there. Run them again only where a check reports the Open ROMs, the wasi-sdk or the SID module missing.
- `C64_ROMS` names a folder of Commodore's ROMs on this machine (KERNAL 901227-03, BASIC 901226-01, character ROM 901225-01). The Done-when commands of steps 3, 5 and 10 require tests whose names hold `(needs C64_ROMS)` to have passed, so they fail where it is unset.
- Step 11's Done-when runs browser tests in the Chromium headless shell that `playwright-core` 1.66.0 of `package.json` starts, installed on this machine with `pnpm exec playwright-core install --only-shell chromium`; it sets `C64_CHROMIUM` itself where a cloud session's shell exists, as AGENTS.md says. It builds the page and runs three page tests: about 30 seconds.
- Step 13's Done-when runs `pnpm run lint` and the whole `pnpm run test`: about two minutes on the planning machine, more on a slower one. Give it up to ten minutes before escalating.
- `docs/plans/input-device-keyboard.md` is in the worktree, untracked, written by the planning session; step 1 commits it unchanged.
- Conventions: every fenced block in a step is indented four spaces under its bullet. Drop exactly four spaces from the start of each of the block's lines, keep any indentation beyond them, and leave an empty line empty. A new file's block is its whole text, formatted as Biome formats it: copy it as given. A text to find comes first and its replacement second; each occurs once in its file unless the step says otherwise. Code follows `biome.json`: two-space indent, single quotes, semicolons, trailing commas, lines of at most 120 characters. Comments, `docs/designs/` and `docs/lookups/README.md` wrap at 120 columns.
- Gotchas:
  - The web package imports the core only through `@ncode-c64/core/protocol` and `@ncode-c64/core/worker`, never the root `@ncode-c64/core`, which would bring the machine into the page's main bundle. Tests import every file by its relative path.
  - Node.js runs the tests with their types stripped (`vitest.config.ts`), and the test project's `lib` has no DOM: a module a test imports names no DOM type, which is why `KeyEvent` and `KeyClock` stand in for `KeyboardEvent` and the timers.
  - vitest exits 0 when a test is skipped, so a Done-when that runs tests that can skip reads vitest's JSON report and requires each test it names to have passed, as AGENTS.md's Conventions say.
  - Step 2 copies the keyboard lookup, step 3 points the last imports at the copy, and step 4 deletes the old file with `git rm`.

## Decisions
- The kind is feature: [#342](https://github.com/NCodeGroup/c64/issues/342) is a `Story` whose only label, `plan:opus`, maps to no kind, and it asks for the page's input model and its keyboard.
- The example plan, `docs/plans/input-device-keyboard.md`, is written by the planning session and committed unchanged by step 1, as `docs/plans/vic-graphics-mode.md` was: it holds this plan from its `## Goal` on with its boxes open, after a section on what changes from one input device to the next. It names each file a later step creates in a code span, never as a link, since `node .template/check-markdown.mjs` fails on a link to a file that doesn't exist yet.
- The keyboard lookup moves to `packages/web/src/lookups/keyboard.ts`, as the "One home" rule of `docs/lookups/README.md` asks of a table a package reads at run time. The move takes steps 2 to 4, since the project's rules give a step one to three files: step 2 copies the table and points two tests at the copy, step 3 the other two, and step 4 deletes the old file and edits the README, which links the new one.
- `@ncode-c64/core/protocol` re-exports `ROW_BITS`, `ROWS_PER_WORD`, `SPECIAL_RESTORE` and `SPECIAL_SHIFT_LOCK` from the core's input (step 8), so the page names the matrix's layout and I_SPECIAL's bits through the core's own constants without importing the core's root.
- `InputBlock` holds the sixteen words for the page: each device sets only its own `ctl` words, and the block sends a copy of all sixteen whenever one changes. `MachineClient.setInput` writes them under the sequence lock with `writeInput` on the shared path and posts `input` with a copy on the transfer path, as sections 4.3 and 4.6 say.
- The page makes the keyboard once the Worker has answered `init`, so no `input` message reaches a Worker that would refuse it with `state`.
- The keyboard listens on the screen's canvas, which takes the focus with `tabIndex={0}`, not on the window, so the ROM panel's text field keeps its keys. Losing the focus lets go of every key. It takes the event of every key the map holds from the browser, so Tab, Backspace and F5 reach the C64 while the screen has the focus.
- Every key is held at least `KEY_HOLD_MS`, 40 ms: two frames of the 6569, 2 × 312 × 63 cycles at 17,734,475 / 18 Hz, rounded up, by the page's clock. Frames can't be counted on the page: the transfer path's status arrives ten times a second, and no word says which block the Worker latched. A key that goes down again before its release waits stays held, and a key that repeats stays held, since the KERNAL repeats keys itself.
- A Worker that runs no slice for longer than `KEY_HOLD_MS` still misses a tap: in the planning session's full `pnpm run test`, the page tests lost a tap of no length on both paths under the load of the whole suite. So the page tests hold the key down until the program has read it, the unit tests of step 9 prove the hold with a clock they move, and `## Follow-ups` names the work that closes the gap.
- Positional map: `KeyboardEvent.code` through `POSITIONAL_KEY_MAP`, whatever the host's layout. SHIFT LOCK is held while the host's Caps Lock is on, read with `getModifierState('CapsLock')` on every key event, not while the Caps Lock key is down: the `CapsLock` entry's own `SHIFT_LOCK` holds nothing.
- Symbolic map: a key whose `KeyboardEvent.key` is one character holds that character's entry of `SYMBOLIC_KEY_MAP`, and a capital letter its small letter's key with SHIFT; a character the map lacks holds nothing and its event is left to the browser; a key that types no character, such as Enter, an arrow or Shift itself, holds what the positional map gives it. The newest held key with a `shift` decides SHIFT: true holds LEFT SHIFT, false lets go of both SHIFT keys and SHIFT LOCK. The host's Caps Lock gives no SHIFT LOCK there, since the characters already carry their case.
- The page's setting is a switch labelled `Map keys by symbol`, off by default; changing it lets go of every key at once.
- The acceptance test is `test/web/symbolic-kernal.test.ts` (step 10): it types the 64 characters of `SYMBOLIC_KEY_MAP` through `mapKey` and `keyWords`, and then the 26 capitals, each on a fresh boot of Commodore's ROMs, and reads screen RAM. In the planning session's dry run both passed on KERNAL 901227-03, so step 10 rewrites the lookup's UNCONFIRMED sentence and deletes the README's row for it. CI's `ROM tests (1/3)` to `ROM tests (3/3)` jobs run them by their `(needs C64_ROMS)` names.
- The symbolic test's timeout is 240,000 ms: under the planning session's full `pnpm run test` its first test took 78 s and `test/core/boot.test.ts`'s typing test 67 s, and CI's runners differ in speed by up to 1.7 times (`.github/workflows/roms.yml`).
- The page tests load a program on the Open ROMs that turns interrupts off and reads CIA 1 itself, so they don't rest on the Open ROMs' keyboard scan: it turns the border green, selects the key's port A line, waits for its port B line to read 0 and turns the border red.
- The changelog entry goes into `changelog.d/20261218-issue-342.md` under `### Added`, since the project keeps entry files and is pre-release. The plan has no `Release:` line: the Landing section says `release: none`.
- No step edits a protected path.
- Step 12 relies on section 4.3 of `docs/designs/emulator-design.md` being as it finds it. Pull request [#362](https://github.com/NCodeGroup/c64/pull/362) changes the design's summary and its sections 4.1, 5 and 7 and leaves section 4.3 as it is.

## Out of scope
- Joysticks and gamepads ([#343](https://github.com/NCodeGroup/c64/issues/343)), the touch joystick ([#344](https://github.com/NCodeGroup/c64/issues/344)), the on-screen keyboard ([#345](https://github.com/NCodeGroup/c64/issues/345)), paddles and the 1351 mouse.
- The embed's `keymap` parameter and its `mapInput` and `key` messages (section 10 of the design), and the `typeText` command.
- Any entry of `POSITIONAL_KEY_MAP` or `SYMBOLIC_KEY_MAP`, and the core's `Input`, `Cia1`, matrix solver and Worker shell.
- A frame-exact hold or a latch acknowledgement in the protocol: see `## Follow-ups`.

## Steps

### [ ] 1. Commit the example plan
- Files: `docs/plans/input-device-keyboard.md` (new)
- Change: The file is already in the worktree, untracked, written by the planning session. Change nothing in it; this step stages and commits it.
- Pattern: `docs/plans/vic-graphics-mode.md`.
- Done when: `$ErrorActionPreference = 'Stop'; $t = Get-Content -Raw -LiteralPath docs/plans/input-device-keyboard.md; node .template/check-markdown.mjs; if ($LASTEXITCODE -eq 0 -and $t -cmatch '(?m)^## What changes from one input device to the next' -and $t.Contains('### [ ] 13. Write the changelog entry')) { exit 0 } else { exit 1 }`

### [ ] 2. Copy the keyboard lookup into the web package
- Files: `packages/web/src/lookups/keyboard.ts` (new), `test/lookups/keyboard.test.ts` (edit), `test/cia/cia1-keyboard.test.ts` (edit)
- Change: The first of three steps that move the table, as the project's rules give a step one to three files: until step 4 deletes the old file, the table exists twice, and no check reads the old one once step 3 is done.
  - Copy `docs/lookups/keyboard.ts` to `packages/web/src/lookups/keyboard.ts`, such as with `Copy-Item -LiteralPath docs/lookups/keyboard.ts -Destination packages/web/src/lookups/keyboard.ts`; the text stays as it is.
  - In `test/lookups/keyboard.test.ts` and `test/cia/cia1-keyboard.test.ts`, replace every occurrence of the first text with the second, keeping the `../../` before it:
    ```text
    docs/lookups/keyboard.ts
    ```
    ```text
    packages/web/src/lookups/keyboard.ts
    ```
  - In `test/lookups/keyboard.test.ts`, the import with the web package's path is too long for one line, so it wraps:
    ```ts
    import { JOYSTICK_BITS, KEY_MATRIX, POSITIONAL_KEY_MAP, SYMBOLIC_KEY_MAP } from '../../packages/web/src/lookups/keyboard.ts';
    ```
    ```ts
    import {
      JOYSTICK_BITS,
      KEY_MATRIX,
      POSITIONAL_KEY_MAP,
      SYMBOLIC_KEY_MAP,
    } from '../../packages/web/src/lookups/keyboard.ts';
    ```
- Pattern: `packages/web/src/lookups/palettes.ts` and `roms.ts`, which the "One home" rule of `docs/lookups/README.md` puts in the web package, as it puts this table.
- Done when: `if (-not (Test-Path -LiteralPath packages/web/src/lookups/keyboard.ts)) { exit 1 }; if (git grep -n -F 'docs/lookups/keyboard.ts' -- test/lookups test/cia) { exit 1 }; pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/web/src/lookups test/lookups test/cia; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/lookups/keyboard.test.ts test/cia/cia1-keyboard.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 3. Point the machine helpers and the boot test at the moved lookup
- Files: `test/machine-helpers.ts` (edit), `test/core/boot.test.ts` (edit)
- Change:
  - In both files, replace every occurrence of the first text with the second, keeping the `../` before it:
    ```text
    docs/lookups/keyboard.ts
    ```
    ```text
    packages/web/src/lookups/keyboard.ts
    ```
  - In `test/core/boot.test.ts`, rewrap the comment line the replacement made too long:
    ```ts
     * once they are typed. Every port A line but 0 and every port B line is among them (packages/web/src/lookups/keyboard.ts).
    ```
    ```ts
     * once they are typed. Every port A line but 0 and every port B line is among them
     * (packages/web/src/lookups/keyboard.ts).
    ```
- Pattern: step 2.
- Done when: `if (git grep -n -F 'docs/lookups/keyboard.ts' -- test packages) { exit 1 }; pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/machine-helpers.ts test/core; if (-not $? -or $LASTEXITCODE) { exit 1 }; $r = Join-Path ([IO.Path]::GetTempPath()) 'issue-342-step-3.json'; Remove-Item -LiteralPath $r -ErrorAction Ignore; pnpm exec vitest run test/core/boot.test.ts --reporter=json --outputFile=$r; $ErrorActionPreference = 'Stop'; $j = Get-Content -Raw -LiteralPath $r | ConvertFrom-Json; $t = @($j.testResults | ForEach-Object { $_.assertionResults }); $ok = $j.numFailedTests -eq 0; foreach ($n in @("types every printing key of the matrix on Commodore's KERNAL (needs C64_ROMS)")) { if (-not ($t | Where-Object { $_.title -ceq $n -and $_.status -eq 'passed' })) { $ok = $false } }; if ($ok) { exit 0 } else { exit 1 }`

### [ ] 4. Delete the keyboard lookup from docs/lookups
- Files: `docs/lookups/keyboard.ts` (delete), `docs/lookups/README.md` (edit)
- Change:
  - Run `git rm docs/lookups/keyboard.ts`.
  - In `docs/lookups/README.md`, the end of the "One home" bullet:
    ```markdown
      `packages/web/src/lookups/`, where the presenter reads them, and `roms.ts` is there too, where the ROM manager reads
      it. The tests import each file by relative path from `test/lookups/`. A table never exists twice.
    ```
    ```markdown
      `packages/web/src/lookups/`, where the presenter reads them, `roms.ts` is there too, where the ROM manager reads it,
      and so is `keyboard.ts`, where the page's keyboard reads it. The tests import each file by relative path from
      `test/lookups/`. A table never exists twice.
    ```
  - In `docs/lookups/README.md`, the first cell of the table's `keyboard.ts` row, the rest of the row unchanged:
    ```markdown
    | [keyboard.ts](keyboard.ts) |
    ```
    ```markdown
    | [keyboard.ts](../../packages/web/src/lookups/keyboard.ts), in the web package |
    ```
- Pattern: the rows of `palettes.ts` and `roms.ts` in `docs/lookups/README.md`.
- Done when: `if (Test-Path -LiteralPath docs/lookups/keyboard.ts) { exit 1 }; if (git grep -n -F 'docs/lookups/keyboard.ts' -- test packages docs/lookups) { exit 1 }; pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; node .template/check-markdown.mjs; if ($LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/lookups/keyboard.test.ts test/cia/cia1-keyboard.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; $ErrorActionPreference = 'Stop'; $m = (Get-Content -Raw -LiteralPath docs/lookups/README.md) -replace '\s+', ' '; if ($m.Contains('| [keyboard.ts](../../packages/web/src/lookups/keyboard.ts), in the web package |') -and $m.Contains('where the page''s keyboard reads it.')) { exit 0 } else { exit 1 }`

### [ ] 5. Give the machine helpers a screen code and an input block to type
- Files: `test/machine-helpers.ts` (edit), `test/machine-helpers.test.ts` (new)
- Change: Tooling that step 10 uses: `screenCode` reads one screen code, and `pressWords` types the keys of a whole input block, which `press` calls.
  - In `test/machine-helpers.ts`, after `const ROWS = 25;`:
    ```ts
    const ROWS = 25;
    ```
    ```ts
    const ROWS = 25;
    const SCREEN_CODE = 0x7f; // a screen code without bit 7, reverse video and the blinking cursor
    ```
  - Before `screenRow`, and in it:
    ```ts
    /**
     * A row of screen RAM as text. Bit 7, reverse video and the blinking cursor, is dropped; screen codes `$00` to `$1F`
     * read as ASCII `@` to `_` and `$20` to `$3F` as themselves, so `£` reads `\`, `↑` `^` and `←` `_`; any other code
     * reads `?` (c64-screen.md).
     */
    export function screenRow(m: C64Machine, row: number): string {
      let text = '';
      for (let column = 0; column < COLUMNS; column++) {
        const code = m.bus.ram[SCREEN + row * COLUMNS + column]! & 0x7f;
    ```
    ```ts
    /** The screen code at `row` and `column` of screen RAM, without bit 7: reverse video and the blinking cursor. */
    export function screenCode(m: C64Machine, row: number, column: number): number {
      return m.bus.ram[SCREEN + row * COLUMNS + column]! & SCREEN_CODE;
    }

    /**
     * A row of screen RAM as text. Bit 7, reverse video and the blinking cursor, is dropped; screen codes `$00` to `$1F`
     * read as ASCII `@` to `_` and `$20` to `$3F` as themselves, so `£` reads `\`, `↑` `^` and `←` `_`; any other code
     * reads `?` (c64-screen.md).
     */
    export function screenRow(m: C64Machine, row: number): string {
      let text = '';
      for (let column = 0; column < COLUMNS; column++) {
        const code = screenCode(m, row, column);
    ```
  - The end of `press`:
    ```ts
      m.setInput(words);
      const held = runFrames(m, HOLD_FRAMES);
      m.setInput(new Int32Array(INP_WORD_COUNT));
      return held !== 0 ? held : runFrames(m, HOLD_FRAMES);
    }
    ```
    ```ts
      return pressWords(m, words);
    }

    /**
     * Holds the keys of the input block `words` for HOLD_FRAMES frames, then lets go of every key for as many. Returns the
     * EARLY_STOPS bits that ended a run early, or 0; the keys are let go either way, and after an early stop no further
     * frame runs.
     */
    export function pressWords(m: C64Machine, words: Int32Array): number {
      m.setInput(words);
      const held = runFrames(m, HOLD_FRAMES);
      m.setInput(new Int32Array(INP_WORD_COUNT));
      return held !== 0 ? held : runFrames(m, HOLD_FRAMES);
    }
    ```
  - `test/machine-helpers.test.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    // The helpers that drive the whole machine from a test: a screen code read from screen RAM, and the keys of an input
    // block typed on the Open ROMs. Screen RAM is at $0400 (docs/references/c64-screen.md).

    import { describe, expect, it } from 'vitest';
    import { C64Machine, INP_WORD_COUNT, INPUT_KEYS_LO } from '../packages/core/src/index.ts';
    // @ts-expect-error the tools are plain JavaScript modules without type declarations
    import { readOpenRoms } from '../tools/roms.mjs';
    import { REQUIRE_TEST_DATA } from './cpu/harte-runner.ts';
    import { bootToReady, machineOn, pressWords, screenCode, screenRow } from './machine-helpers.ts';
    import { OPEN_ROMS_FETCHED } from './roms.ts';

    /** Screen RAM's byte of row 1, column 1 (40 columns a row). */
    const ROW_1_COLUMN_1 = 0x0400 + 41;
    /** The screen code of `A`, and of `A` in reverse video, with bit 7 set. */
    const SCREEN_A = 0x01;
    const REVERSE_A = 0x80 | SCREEN_A;
    /** The input block's I_KEYS_LO bit of A, at PA1 and PB2: bit 1 * 8 + 2 (docs/references/c64-keyboard-matrix.md). */
    const KEY_A = 1 << 10;
    /** Room for the Open ROMs' boot to their start screen and a key typed after it. */
    const TIMEOUT = 30_000;

    describe('the machine helpers', () => {
      it('reads a screen code without bit 7', () => {
        const m = new C64Machine();
        m.bus.ram[ROW_1_COLUMN_1] = REVERSE_A;
        expect(screenCode(m, 1, 1)).toBe(SCREEN_A);
      });

      it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
        'types the key an input block holds on the Open ROMs',
        { timeout: TIMEOUT },
        () => {
          const m = machineOn(readOpenRoms());
          const ready = bootToReady(m);
          const words = new Int32Array(INP_WORD_COUNT);
          words[INPUT_KEYS_LO] = KEY_A;
          pressWords(m, words);
          expect(screenRow(m, ready + 1).trimEnd()).toBe('A');
        },
      );

      it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
        'lets go of every key once it has typed them',
        { timeout: TIMEOUT },
        () => {
          const m = machineOn(readOpenRoms());
          bootToReady(m);
          const words = new Int32Array(INP_WORD_COUNT);
          words[INPUT_KEYS_LO] = KEY_A;
          pressWords(m, words);
          expect(Array.from(m.input.words)).toEqual(Array.from(new Int32Array(INP_WORD_COUNT)));
        },
      );
    });
    ```
- Pattern: `test/core/boot.test.ts`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/machine-helpers.ts test/machine-helpers.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; $r = Join-Path ([IO.Path]::GetTempPath()) 'issue-342-step-5.json'; Remove-Item -LiteralPath $r -ErrorAction Ignore; pnpm exec vitest run test/machine-helpers.test.ts test/core/boot.test.ts --reporter=json --outputFile=$r; $ErrorActionPreference = 'Stop'; $j = Get-Content -Raw -LiteralPath $r | ConvertFrom-Json; $t = @($j.testResults | ForEach-Object { $_.assertionResults }); $ok = $j.numFailedTests -eq 0; foreach ($n in @('reads a screen code without bit 7', 'types the key an input block holds on the Open ROMs', 'lets go of every key once it has typed them', "types every printing key of the matrix on Commodore's KERNAL (needs C64_ROMS)")) { if (-not ($t | Where-Object { $_.title -ceq $n -and $_.status -eq 'passed' })) { $ok = $false } }; if ($ok) { exit 0 } else { exit 1 }`

### [ ] 6. Collect the input block on the page
- Files: `packages/web/src/input/input-block.ts` (new), `test/web/input-block.test.ts` (new)
- Change:
  - `packages/web/src/input/input-block.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    // The input block of docs/designs/emulator-design.md, section 4.3, as the page collects it: each input device sets its
    // own words, and the block hands all sixteen to the machine whenever one of them changes, on either path.

    import { CTL_INPUT_FIRST, CTL_INPUT_WORDS, I_SEQ } from '@ncode-c64/core/protocol';

    /** A word of the input block, by its `ctl` word of section 4.3, such as I_KEYS_LO, and its value. */
    export type InputWord = readonly [word: number, value: number];

    /** Hands the sixteen words to the machine, as `MachineClient.setInput` does. */
    export type SendInput = (words: Int32Array) => void;

    export class InputBlock {
      private readonly words = new Int32Array(CTL_INPUT_WORDS);
      private readonly send: SendInput;

      constructor(send: SendInput) {
        this.send = send;
      }

      /**
       * Sets each word of `changes` and sends a copy of the sixteen words when any of them changed. Throws a RangeError,
       * and sets nothing, for a word that is not one a device sets: I_SEQ belongs to the block's sequence lock.
       */
      set(changes: readonly InputWord[]): void {
        for (const [word] of changes) {
          if (!Number.isInteger(word) || word <= I_SEQ || word >= CTL_INPUT_FIRST + CTL_INPUT_WORDS) {
            throw new RangeError(`word ${word} is not a word of the input block that a device sets`);
          }
        }
        let changed = false;
        for (const [word, value] of changes) {
          const index = word - CTL_INPUT_FIRST;
          if (this.words[index] !== (value | 0)) {
            this.words[index] = value;
            changed = true;
          }
        }
        if (changed) {
          this.send(this.words.slice());
        }
      }
    }
    ```
  - `test/web/input-block.test.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    import { describe, expect, it } from 'vitest';
    import { CTL_INPUT_FIRST, CTL_INPUT_WORDS, I_JOY1, I_KEYS_LO, I_SEQ } from '../../packages/core/src/protocol/layout.ts';
    import { InputBlock } from '../../packages/web/src/input/input-block.ts';

    const KEYS = 0x400;
    const JOYSTICK = 0x10;

    function setUp(): { block: InputBlock; sent: Int32Array[] } {
      const sent: Int32Array[] = [];
      return { block: new InputBlock((words) => sent.push(words)), sent };
    }

    describe('InputBlock', () => {
      it('sends the sixteen words with the word a device set', () => {
        const { block, sent } = setUp();
        block.set([[I_KEYS_LO, KEYS]]);
        const words = new Int32Array(CTL_INPUT_WORDS);
        words[I_KEYS_LO - CTL_INPUT_FIRST] = KEYS;
        expect(sent).toEqual([words]);
      });

      it('keeps the words another device set', () => {
        const { block, sent } = setUp();
        block.set([[I_JOY1, JOYSTICK]]);
        block.set([[I_KEYS_LO, KEYS]]);
        expect(sent[1]?.[I_JOY1 - CTL_INPUT_FIRST]).toBe(JOYSTICK);
      });

      it('sends nothing when no word changes', () => {
        const { block, sent } = setUp();
        block.set([[I_KEYS_LO, KEYS]]);
        block.set([[I_KEYS_LO, KEYS]]);
        expect(sent).toHaveLength(1);
      });

      it('sends a copy of its words', () => {
        const { block, sent } = setUp();
        block.set([[I_KEYS_LO, KEYS]]);
        (sent[0] as Int32Array)[I_KEYS_LO - CTL_INPUT_FIRST] = 0;
        block.set([[I_JOY1, JOYSTICK]]);
        expect(sent[1]?.[I_KEYS_LO - CTL_INPUT_FIRST]).toBe(KEYS);
      });

      it('refuses the sequence word', () => {
        const { block } = setUp();
        expect(() => block.set([[I_SEQ, 1]])).toThrow(RangeError);
      });

      it('refuses a word past the block', () => {
        const { block } = setUp();
        expect(() => block.set([[CTL_INPUT_FIRST + CTL_INPUT_WORDS, 1]])).toThrow(RangeError);
      });

      it('sets no word of changes that hold a word it refuses', () => {
        const { block, sent } = setUp();
        expect(() =>
          block.set([
            [I_KEYS_LO, KEYS],
            [I_SEQ, 1],
          ]),
        ).toThrow(RangeError);
        block.set([[I_KEYS_LO, 0]]);
        expect(sent).toEqual([]);
      });
    });
    ```
- Pattern: `packages/web/src/machine/visibility.ts` and its test.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/web/src/input test/web/input-block.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/web/input-block.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 7. Hand the input block to the Worker on both paths
- Files: `packages/web/src/machine/client.ts` (edit), `test/web/client.test.ts` (edit)
- Change:
  - In `client.ts`, the header comment:
    ```ts
    // with a request id and settles its promise on the answer, hands frames to the presenter's source and keeps the status
    // block, on either path.
    ```
    ```ts
    // with a request id and settles its promise on the answer, hands frames to the presenter's source, hands the input
    // block to the Worker and keeps the status block, on either path.
    ```
  - The import from `@ncode-c64/core/protocol`, at its start and at its end:
    ```ts
    import {
      CTL_STATUS_FIRST,
    ```
    ```ts
    import {
      CTL_INPUT_WORDS,
      CTL_STATUS_FIRST,
    ```
    ```ts
      type TransportMode,
    } from '@ncode-c64/core/protocol';
    ```
    ```ts
      type TransportMode,
      writeInput,
    } from '@ncode-c64/core/protocol';
    ```
  - After the field `private readonly buffers: SharedBuffers | undefined;`:
    ```ts
      /** The shared control buffer's words on the shared path, whose input block `setInput` writes. */
      private readonly ctlWords: Int32Array | undefined;
    ```
  - In the constructor's shared branch, after `this.buffers = buffers;`:
    ```ts
          this.ctlWords = new Int32Array(buffers.ctl);
    ```
  - Right before the doc comment of `status()`, a blank line after the new method:
    ```ts
      /**
       * Hands the input block's sixteen words to the Worker, which latches them at the start of its next run slice: into
       * the block of the shared control buffer, under its sequence lock, on the shared path, and as an `input` message on
       * the transfer path (docs/designs/emulator-design.md, sections 4.3 and 4.6). Throws a RangeError for another number
       * of words.
       */
      setInput(words: Int32Array): void {
        if (words.length !== CTL_INPUT_WORDS) {
          throw new RangeError(`the input block has ${CTL_INPUT_WORDS} words, not ${words.length}`);
        }
        if (this.ctlWords === undefined) {
          this.post({ type: 'input', words: words.slice() }, []);
        } else {
          writeInput(this.ctlWords, words);
        }
      }
    ```
  - In `test/web/client.test.ts`, the import from `layout.ts`:
    ```ts
    import {
      CTL_STATUS_FIRST,
      CTL_STATUS_WORDS,
      MODEL_6569,
    ```
    ```ts
    import {
      CTL_INPUT_FIRST,
      CTL_INPUT_WORDS,
      CTL_STATUS_FIRST,
      CTL_STATUS_WORDS,
      I_KEYS_LO,
      I_SEQ,
      MODEL_6569,
    ```
  - After `const PROGRAM_BYTES = 17;`:
    ```ts
    /** A keyboard word of the input block: A, at PA1 and PB2, bit 10 of I_KEYS_LO. */
    const KEYS_VALUE = 0x400;
    ```
  - At the end of the file, after the last `});`, a blank line, then:
    ```ts
    describe('MachineClient input', () => {
      /** An input block of sixteen words with KEYS_VALUE in I_KEYS_LO. */
      function keyWords(): Int32Array {
        const words = new Int32Array(CTL_INPUT_WORDS);
        words[I_KEYS_LO - CTL_INPUT_FIRST] = KEYS_VALUE;
        return words;
      }

      it('writes the input block into the shared control buffer on the shared path', () => {
        const { client, posted } = setUp('shared');
        void client.init(SID_MODULE);
        const buffers = ((posted[0] as Posted).message as { buffers: SharedBuffers }).buffers;
        client.setInput(keyWords());
        expect(new Int32Array(buffers.ctl)[I_KEYS_LO]).toBe(KEYS_VALUE);
      });

      it('leaves the shared input block consistent after a write', () => {
        const { client, posted } = setUp('shared');
        void client.init(SID_MODULE);
        const buffers = ((posted[0] as Posted).message as { buffers: SharedBuffers }).buffers;
        client.setInput(keyWords());
        expect(new Int32Array(buffers.ctl)[I_SEQ]).toBe(2);
      });

      it('posts nothing for the input block on the shared path', () => {
        const { client, posted } = setUp('shared');
        client.setInput(keyWords());
        expect(posted).toEqual([]);
      });

      it('posts the input block as an input message on the transfer path', () => {
        const { client, posted } = setUp('transfer');
        client.setInput(keyWords());
        expect(posted).toEqual([{ message: { type: 'input', words: keyWords() }, transfer: [] }]);
      });

      it('posts a copy of the input block on the transfer path', () => {
        const { client, posted } = setUp('transfer');
        const words = keyWords();
        client.setInput(words);
        words[I_KEYS_LO - CTL_INPUT_FIRST] = 0;
        const sent = (posted[0] as Posted).message as { words: Int32Array };
        expect(sent.words[I_KEYS_LO - CTL_INPUT_FIRST]).toBe(KEYS_VALUE);
      });

      it('refuses an input block of another size', () => {
        const { client } = setUp('transfer');
        expect(() => client.setInput(new Int32Array(CTL_INPUT_WORDS - 1))).toThrow(RangeError);
      });
    });
    ```
- Pattern: `status()` in `client.ts`, which reads the same buffer on either path.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/web/src/machine test/web/client.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/web/client.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; if (Select-String -LiteralPath test/web/client.test.ts -SimpleMatch -CaseSensitive -Quiet 'refuses an input block of another size') { exit 0 } else { exit 1 }`

### [ ] 8. Map the host's keys to the C64's
- Files: `packages/core/src/protocol/input.ts` (edit), `packages/web/src/input/keymap.ts` (new), `test/web/keymap.test.ts` (new)
- Change:
  - In `packages/core/src/protocol/input.ts`, after its `import` line:
    ```ts
    import { CTL_INPUT_FIRST, CTL_INPUT_WORDS, I_SEQ } from './layout.ts';
    ```
    ```ts
    import { CTL_INPUT_FIRST, CTL_INPUT_WORDS, I_SEQ } from './layout.ts';

    // The keyboard's bits in the input block, which the page sets: the matrix's rows in I_KEYS_LO and I_KEYS_HI, and
    // I_SPECIAL's RESTORE and SHIFT LOCK, as the core's input defines them.
    export { ROW_BITS, ROWS_PER_WORD } from '../input/matrix.ts';
    export { SPECIAL_RESTORE, SPECIAL_SHIFT_LOCK } from '../input/input.ts';
    ```
  - `packages/web/src/input/keymap.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    // The host's keys as the C64's keys, and the keyboard's words of the input block (docs/designs/emulator-design.md,
    // section 4.3). The positional map, the default, reads `KeyboardEvent.code`; the symbolic map, the option, reads the
    // character in `KeyboardEvent.key` and takes a key that types no character from the positional map
    // (packages/web/src/lookups/keyboard.ts).

    import {
      I_KEYS_HI,
      I_KEYS_LO,
      I_SPECIAL,
      ROW_BITS,
      ROWS_PER_WORD,
      SPECIAL_RESTORE,
      SPECIAL_SHIFT_LOCK,
    } from '@ncode-c64/core/protocol';
    import {
      type C64Key,
      KEY_MATRIX,
      type MatrixKey,
      POSITIONAL_KEY_MAP,
      SYMBOLIC_KEY_MAP,
      type SymbolicKey,
    } from '../lookups/keyboard.ts';
    import type { InputWord } from './input-block.ts';

    /** The map a host key is read by: its position, the default, or the character it types. */
    export type KeyMapName = 'positional' | 'symbolic';

    /** The C64 keys one host key holds while it is down. */
    export interface HeldKeys {
      readonly keys: readonly C64Key[];
      /**
       * The symbolic map's SHIFT for the character the key types: true holds LEFT SHIFT, and false lets go of both SHIFT
       * keys and SHIFT LOCK, whatever other keys hold. Without it, SHIFT is as the keys hold it.
       */
      readonly shift?: boolean;
    }

    const POSITIONAL: Readonly<Record<string, readonly C64Key[]>> = POSITIONAL_KEY_MAP;
    const SYMBOLIC: Readonly<Record<string, SymbolicKey>> = SYMBOLIC_KEY_MAP;

    /** A capital letter, which the symbolic map types as its small letter's key with SHIFT. */
    const CAPITAL = /^[A-Z]$/;

    /**
     * What the host key `code`, typing `key`, holds in `map`, or undefined where it holds nothing. In the symbolic map a
     * key that types one character holds the key of that character, a capital letter the key of its small letter with
     * SHIFT, and nothing for a character the map lacks; a key that types no character, such as Enter or an arrow, holds
     * what the positional map gives its position.
     */
    export function mapKey(map: KeyMapName, code: string, key: string): HeldKeys | undefined {
      if (map === 'symbolic' && [...key].length === 1) {
        const symbol = key.toLowerCase();
        const entry = Object.hasOwn(SYMBOLIC, symbol) ? SYMBOLIC[symbol] : undefined;
        return entry === undefined ? undefined : { keys: [entry.key], shift: CAPITAL.test(key) || entry.shift };
      }
      const keys = Object.hasOwn(POSITIONAL, code) ? POSITIONAL[code] : undefined;
      return keys === undefined ? undefined : { keys };
    }

    /**
     * The keyboard's words of the input block while the host keys `held` are down, oldest first: each matrix key's bit
     * `pa * 8 + pb` of its position in I_KEYS_LO for PA0 to PA3 or I_KEYS_HI, `(pa - 4) * 8 + pb`, for PA4 to PA7;
     * RESTORE in I_SPECIAL; and SHIFT LOCK there while `shiftLock` is true. A SHIFT_LOCK among the keys holds nothing:
     * the keyboard holds SHIFT LOCK while the host's Caps Lock is on, not while its key is down. The newest held key with
     * a `shift` decides SHIFT: true holds LEFT SHIFT, false lets go of both SHIFT keys and SHIFT LOCK.
     */
    export function keyWords(held: Iterable<HeldKeys>, shiftLock: boolean): InputWord[] {
      const keys = new Set<MatrixKey>();
      let special = shiftLock ? SPECIAL_SHIFT_LOCK : 0;
      let shift: boolean | undefined;
      for (const entry of held) {
        for (const key of entry.keys) {
          if (key === 'RESTORE') {
            special |= SPECIAL_RESTORE;
          } else if (key !== 'SHIFT_LOCK') {
            keys.add(key);
          }
        }
        if (entry.shift !== undefined) {
          shift = entry.shift;
        }
      }
      if (shift === true) {
        keys.add('LEFT_SHIFT');
      } else if (shift === false) {
        keys.delete('LEFT_SHIFT');
        keys.delete('RIGHT_SHIFT');
        special &= ~SPECIAL_SHIFT_LOCK;
      }
      let lo = 0;
      let hi = 0;
      for (const key of keys) {
        const [pa, pb] = KEY_MATRIX[key];
        const bit = 1 << ((pa % ROWS_PER_WORD) * ROW_BITS + pb);
        if (pa < ROWS_PER_WORD) {
          lo |= bit;
        } else {
          hi |= bit;
        }
      }
      return [
        [I_KEYS_LO, lo],
        [I_KEYS_HI, hi],
        [I_SPECIAL, special],
      ];
    }
    ```
  - `test/web/keymap.test.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    // The bits are each key's position in packages/web/src/lookups/keyboard.ts: bit pa * 8 + pb of I_KEYS_LO for PA0 to
    // PA3, bit (pa - 4) * 8 + pb of I_KEYS_HI for PA4 to PA7 (docs/designs/emulator-design.md, section 4.3).

    import { describe, expect, it } from 'vitest';
    import { SPECIAL_RESTORE, SPECIAL_SHIFT_LOCK } from '../../packages/core/src/protocol/input.ts';
    import { I_KEYS_HI, I_KEYS_LO, I_SPECIAL } from '../../packages/core/src/protocol/layout.ts';
    import type { InputWord } from '../../packages/web/src/input/input-block.ts';
    import { keyWords, mapKey } from '../../packages/web/src/input/keymap.ts';

    /** A, at PA1 and PB2, in I_KEYS_LO. */
    const A = 1 << 10;
    /** LEFT SHIFT, at PA1 and PB7, in I_KEYS_LO. */
    const LEFT_SHIFT = 1 << 15;
    /** CURSOR DOWN, at PA0 and PB7, in I_KEYS_LO. */
    const CURSOR_DOWN = 1 << 7;
    /** RUN/STOP, at PA7 and PB7, the top bit of I_KEYS_HI. */
    const RUN_STOP = 1 << 31;
    /** RIGHT SHIFT, at PA6 and PB4, in I_KEYS_HI. */
    const RIGHT_SHIFT = 1 << 20;
    /** 2, at PA7 and PB3, in I_KEYS_HI. */
    const DIGIT_2 = 1 << 27;
    /** The colon, at PA5 and PB5, in I_KEYS_HI. */
    const COLON = 1 << 13;

    function words(lo: number, hi: number, special: number): InputWord[] {
      return [
        [I_KEYS_LO, lo],
        [I_KEYS_HI, hi],
        [I_SPECIAL, special],
      ];
    }

    describe('mapKey', () => {
      it('maps a host key by its position in the positional map', () => {
        expect(mapKey('positional', 'KeyA', 'q')).toEqual({ keys: ['A'] });
      });

      it('holds the C64 keys that make a host key the C64 lacks', () => {
        expect(mapKey('positional', 'ArrowUp', 'ArrowUp')).toEqual({ keys: ['RIGHT_SHIFT', 'CURSOR_DOWN'] });
      });

      it('holds nothing for a host key the positional map lacks', () => {
        expect(mapKey('positional', 'NumLock', 'NumLock')).toBeUndefined();
      });

      it.each([
        ['PageUp', 'RESTORE'],
        ['Escape', 'RUN_STOP'],
        ['ControlLeft', 'COMMODORE'],
        ['CapsLock', 'SHIFT_LOCK'],
      ])('holds %s as %s in the positional map', (code, key) => {
        expect(mapKey('positional', code, code)).toEqual({ keys: [key] });
      });

      it('maps a character by its symbol in the symbolic map', () => {
        expect(mapKey('symbolic', 'Semicolon', ':')).toEqual({ keys: ['COLON'], shift: false });
      });

      it('types a character with SHIFT where the C64 types it so', () => {
        expect(mapKey('symbolic', 'Quote', '"')).toEqual({ keys: ['DIGIT_2'], shift: true });
      });

      it('types a capital letter as its small letter with SHIFT', () => {
        expect(mapKey('symbolic', 'KeyA', 'A')).toEqual({ keys: ['A'], shift: true });
      });

      it('types a small letter without SHIFT', () => {
        expect(mapKey('symbolic', 'KeyA', 'a')).toEqual({ keys: ['A'], shift: false });
      });

      it('holds nothing for a character the symbolic map lacks', () => {
        expect(mapKey('symbolic', 'Digit2', 'é')).toBeUndefined();
      });

      it('takes a key that types no character from the positional map', () => {
        expect(mapKey('symbolic', 'Enter', 'Enter')).toEqual({ keys: ['RETURN'] });
      });
    });

    describe('keyWords', () => {
      it('sets the bit of a key of PA0 to PA3 in I_KEYS_LO', () => {
        expect(keyWords([{ keys: ['A'] }], false)).toEqual(words(A, 0, 0));
      });

      it('sets the bit of a key of PA4 to PA7 in I_KEYS_HI', () => {
        expect(keyWords([{ keys: ['RUN_STOP'] }], false)).toEqual(words(0, RUN_STOP, 0));
      });

      it('holds every key of a host key', () => {
        expect(keyWords([{ keys: ['RIGHT_SHIFT', 'CURSOR_DOWN'] }], false)).toEqual(words(CURSOR_DOWN, RIGHT_SHIFT, 0));
      });

      it('holds RESTORE in I_SPECIAL', () => {
        expect(keyWords([{ keys: ['RESTORE'] }], false)).toEqual(words(0, 0, SPECIAL_RESTORE));
      });

      it('holds SHIFT LOCK while the lock is on', () => {
        expect(keyWords([], true)).toEqual(words(0, 0, SPECIAL_SHIFT_LOCK));
      });

      it('holds nothing for the SHIFT LOCK key while it is down', () => {
        expect(keyWords([{ keys: ['SHIFT_LOCK'] }], false)).toEqual(words(0, 0, 0));
      });

      it('holds LEFT SHIFT for a character typed with SHIFT', () => {
        expect(keyWords([{ keys: ['DIGIT_2'], shift: true }], false)).toEqual(words(LEFT_SHIFT, DIGIT_2, 0));
      });

      it('lets go of both SHIFT keys and SHIFT LOCK for a character typed without SHIFT', () => {
        const held = [{ keys: ['LEFT_SHIFT'] }, { keys: ['RIGHT_SHIFT'] }, { keys: ['COLON'], shift: false }] as const;
        expect(keyWords(held, true)).toEqual(words(0, COLON, 0));
      });

      it('lets the newest key with a SHIFT decide it', () => {
        const held = [
          { keys: ['DIGIT_2'], shift: true },
          { keys: ['COLON'], shift: false },
        ] as const;
        expect(keyWords(held, false)).toEqual(words(0, DIGIT_2 | COLON, 0));
      });
    });
    ```
- Pattern: `packages/web/src/presenter/geometry.ts`, a module of pure functions the page uses, and its test.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/protocol packages/web/src/input test/web/keymap.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/web/keymap.test.ts test/protocol/ test/core/entry-points.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 9. Hold the host's keys on the C64's keyboard
- Files: `packages/web/src/input/keyboard.ts` (new), `test/web/keyboard.test.ts` (new)
- Change:
  - `packages/web/src/input/keyboard.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    // The host's keyboard as the C64's (docs/designs/emulator-design.md, section 4.3): it holds the C64 keys of each host
    // key that is down, by the map in use, sets the input block's keyboard words from them, and holds each key at least
    // KEY_HOLD_MS, so that a tap shorter than a frame still reaches the KERNAL's scan of the matrix.

    import type { InputBlock } from './input-block.ts';
    import { type HeldKeys, type KeyMapName, keyWords, mapKey } from './keymap.ts';

    /**
     * How long a key is held at least: two frames of the 6569, 2 × 312 lines × 63 cycles at its nominal clock of
     * 17,734,475 / 18 Hz, 39.9 ms, rounded up, so the Worker's latch at the start of each run slice never misses it.
     */
    export const KEY_HOLD_MS = 40;

    /** The fields of a `KeyboardEvent` that the keyboard reads. */
    export interface KeyEvent {
      readonly code: string;
      readonly key: string;
      getModifierState(key: string): boolean;
      preventDefault(): void;
    }

    /** The page's clock and timer. */
    export interface KeyClock {
      /** Milliseconds, as `performance.now()` counts them. */
      now(): number;
      /** Runs `run` once, `ms` milliseconds from now; returns the function that cancels it. */
      after(ms: number, run: () => void): () => void;
    }

    /** A host key that is down, or let go and waiting for KEY_HOLD_MS to pass. */
    interface Down {
      readonly held: HeldKeys;
      /** When it went down, by the clock. */
      readonly since: number;
      /** Cancels the release that waits for KEY_HOLD_MS to pass, while one waits. */
      cancel: (() => void) | undefined;
    }

    export class Keyboard {
      private readonly block: InputBlock;
      private readonly clock: KeyClock;
      private keyMap: KeyMapName;
      private readonly down = new Map<string, Down>();
      private capsLock = false;

      constructor(block: InputBlock, clock: KeyClock, map: KeyMapName = 'positional') {
        this.block = block;
        this.clock = clock;
        this.keyMap = map;
      }

      /** The map that reads the host's keys. */
      get map(): KeyMapName {
        return this.keyMap;
      }

      /** Reads the host's keys by `map` from now on, letting go of every key at once. */
      set map(map: KeyMapName) {
        this.cancelReleases();
        this.down.clear();
        this.keyMap = map;
        this.update();
      }

      /**
       * A host key went down: holds the C64 keys the map gives it, and takes the event from the browser. A key that is
       * down already, as a key that repeats is, stays held, its release cancelled where one waits. The map's keys hold
       * nothing for an event it leaves to the browser.
       */
      keydown(event: KeyEvent): void {
        this.capsLock = event.getModifierState('CapsLock');
        const down = this.down.get(event.code);
        if (down !== undefined) {
          event.preventDefault();
          down.cancel?.();
          down.cancel = undefined;
        } else {
          const held = mapKey(this.keyMap, event.code, event.key);
          if (held !== undefined) {
            event.preventDefault();
            this.down.set(event.code, { held, since: this.clock.now(), cancel: undefined });
          }
        }
        this.update();
      }

      /** A host key went up: lets go of its C64 keys once they have been held KEY_HOLD_MS, and takes the event. */
      keyup(event: KeyEvent): void {
        this.capsLock = event.getModifierState('CapsLock');
        const down = this.down.get(event.code);
        if (down !== undefined) {
          event.preventDefault();
          this.release(event.code, down);
        }
        this.update();
      }

      /** The page lost the keyboard, as when the screen loses the focus: lets go of every key, each as `keyup` does. */
      blur(): void {
        for (const [code, down] of this.down) {
          this.release(code, down);
        }
        this.update();
      }

      /** Cancels every release that waits, leaving the keys as they are: the page is done with the keyboard. */
      dispose(): void {
        this.cancelReleases();
      }

      private release(code: string, down: Down): void {
        if (down.cancel !== undefined) {
          return;
        }
        const left = down.since + KEY_HOLD_MS - this.clock.now();
        if (left <= 0) {
          this.down.delete(code);
          return;
        }
        down.cancel = this.clock.after(left, () => {
          this.down.delete(code);
          this.update();
        });
      }

      private cancelReleases(): void {
        for (const down of this.down.values()) {
          down.cancel?.();
          down.cancel = undefined;
        }
      }

      private update(): void {
        const held = Array.from(this.down.values(), (down) => down.held);
        this.block.set(keyWords(held, this.capsLock && this.keyMap === 'positional'));
      }
    }
    ```
  - `test/web/keyboard.test.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    // The bits are each key's position in packages/web/src/lookups/keyboard.ts: bit pa * 8 + pb of I_KEYS_LO for PA0 to
    // PA3, bit (pa - 4) * 8 + pb of I_KEYS_HI for PA4 to PA7 (docs/designs/emulator-design.md, section 4.3).

    import { describe, expect, it } from 'vitest';
    import { VIC_GEOMETRY } from '../../packages/core/src/lookups/vic-cycles.ts';
    import { SPECIAL_SHIFT_LOCK } from '../../packages/core/src/protocol/input.ts';
    import { CTL_INPUT_FIRST, I_KEYS_HI, I_KEYS_LO, I_SPECIAL } from '../../packages/core/src/protocol/layout.ts';
    import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
    import { InputBlock } from '../../packages/web/src/input/input-block.ts';
    import { KEY_HOLD_MS, type KeyClock, Keyboard, type KeyEvent } from '../../packages/web/src/input/keyboard.ts';
    import type { KeyMapName } from '../../packages/web/src/input/keymap.ts';

    /** A, at PA1 and PB2, in I_KEYS_LO. */
    const A = 1 << 10;
    /** S, at PA1 and PB5, in I_KEYS_LO. */
    const S = 1 << 13;
    /** The colon, at PA5 and PB5, in I_KEYS_HI. */
    const COLON = 1 << 13;
    const MS_PER_SECOND = 1000;
    /** The frames a key is held at least (docs/designs/emulator-design.md, section 4.3). */
    const HOLD_FRAMES = 2;

    /** A clock whose time moves only when a test moves it, running each timer that falls due on the way. */
    class TestClock implements KeyClock {
      time = 0;
      private timers: { at: number; run: () => void }[] = [];

      now(): number {
        return this.time;
      }

      after(ms: number, run: () => void): () => void {
        const timer = { at: this.time + ms, run };
        this.timers.push(timer);
        return () => {
          this.timers = this.timers.filter((other) => other !== timer);
        };
      }

      advance(ms: number): void {
        this.time += ms;
        const due = this.timers.filter((timer) => timer.at <= this.time).sort((a, b) => a.at - b.at);
        this.timers = this.timers.filter((timer) => timer.at > this.time);
        for (const timer of due) {
          timer.run();
        }
      }
    }

    /** A key event of the host key `code`, typing `key`, that records whether the keyboard took it from the browser. */
    function keyEvent(code: string, key = code, capsLock = false): KeyEvent & { taken: boolean } {
      return {
        code,
        key,
        taken: false,
        getModifierState: (name: string) => name === 'CapsLock' && capsLock,
        preventDefault() {
          this.taken = true;
        },
      };
    }

    function setUp(map: KeyMapName = 'positional'): { keyboard: Keyboard; clock: TestClock; sent: Int32Array[] } {
      const sent: Int32Array[] = [];
      const clock = new TestClock();
      return { keyboard: new Keyboard(new InputBlock((words) => sent.push(words)), clock, map), clock, sent };
    }

    /** The value of `word` in the newest block the keyboard sent, or 0 before it sent any. */
    function lastWord(sent: Int32Array[], word: number): number {
      return sent.at(-1)?.[word - CTL_INPUT_FIRST] ?? 0;
    }

    describe('Keyboard', () => {
      it('holds a key two frames of the 6569 at its nominal clock, rounded up to a millisecond', () => {
        const frame = VIC_GEOMETRY['6569'].lines * VIC_GEOMETRY['6569'].cyclesPerLine;
        expect(KEY_HOLD_MS).toBe(Math.ceil((HOLD_FRAMES * frame * MS_PER_SECOND) / PAL_PHI2_HZ));
      });

      it('holds the C64 key of a host key while it is down', () => {
        const { keyboard, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        expect(lastWord(sent, I_KEYS_LO)).toBe(A);
      });

      it('lets go of a key held KEY_HOLD_MS once it is up', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        clock.advance(KEY_HOLD_MS);
        keyboard.keyup(keyEvent('KeyA', 'a'));
        expect(lastWord(sent, I_KEYS_LO)).toBe(0);
      });

      it('holds a key let go sooner until KEY_HOLD_MS has passed', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.keyup(keyEvent('KeyA', 'a'));
        clock.advance(KEY_HOLD_MS - 1);
        expect(lastWord(sent, I_KEYS_LO)).toBe(A);
      });

      it('lets go of a key let go sooner once KEY_HOLD_MS has passed', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.keyup(keyEvent('KeyA', 'a'));
        clock.advance(KEY_HOLD_MS);
        expect(lastWord(sent, I_KEYS_LO)).toBe(0);
      });

      it('keeps a key held that goes down again before its release', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.keyup(keyEvent('KeyA', 'a'));
        keyboard.keydown(keyEvent('KeyA', 'a'));
        clock.advance(KEY_HOLD_MS);
        expect(lastWord(sent, I_KEYS_LO)).toBe(A);
      });

      it('holds the keys of every host key that is down', () => {
        const { keyboard, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.keydown(keyEvent('KeyS', 's'));
        expect(lastWord(sent, I_KEYS_LO)).toBe(A | S);
      });

      it('takes the event of a key the map holds from the browser', () => {
        const { keyboard } = setUp();
        const event = keyEvent('KeyA', 'a');
        keyboard.keydown(event);
        expect(event.taken).toBe(true);
      });

      it('takes the event of a key that repeats from the browser', () => {
        const { keyboard } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        const repeat = keyEvent('KeyA', 'a');
        keyboard.keydown(repeat);
        expect(repeat.taken).toBe(true);
      });

      it('takes the event of a key going up that it holds from the browser', () => {
        const { keyboard } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        const up = keyEvent('KeyA', 'a');
        keyboard.keyup(up);
        expect(up.taken).toBe(true);
      });

      it('leaves the event of a key the map lacks to the browser', () => {
        const { keyboard } = setUp();
        const event = keyEvent('NumLock');
        keyboard.keydown(event);
        expect(event.taken).toBe(false);
      });

      it('leaves the event of a key going up that it does not hold to the browser', () => {
        const { keyboard } = setUp();
        const up = keyEvent('NumLock');
        keyboard.keyup(up);
        expect(up.taken).toBe(false);
      });

      it("holds SHIFT LOCK while the host's Caps Lock is on, in the positional map", () => {
        const { keyboard, sent } = setUp();
        keyboard.keydown(keyEvent('CapsLock', 'CapsLock', true));
        expect(lastWord(sent, I_SPECIAL)).toBe(SPECIAL_SHIFT_LOCK);
      });

      it("lets go of SHIFT LOCK once the host's Caps Lock is off", () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('CapsLock', 'CapsLock', true));
        clock.advance(KEY_HOLD_MS);
        keyboard.keyup(keyEvent('CapsLock', 'CapsLock', true));
        keyboard.keydown(keyEvent('CapsLock', 'CapsLock', false));
        expect(lastWord(sent, I_SPECIAL)).toBe(0);
      });

      it("holds no SHIFT LOCK for the host's Caps Lock in the symbolic map", () => {
        const { keyboard, sent } = setUp('symbolic');
        keyboard.keydown(keyEvent('KeyA', 'A', true));
        expect(lastWord(sent, I_SPECIAL)).toBe(0);
      });

      it("types a character by the symbolic map's SHIFT, whatever the host's SHIFT holds", () => {
        const { keyboard, sent } = setUp('symbolic');
        keyboard.keydown(keyEvent('ShiftLeft', 'Shift'));
        keyboard.keydown(keyEvent('Semicolon', ':'));
        expect([lastWord(sent, I_KEYS_LO), lastWord(sent, I_KEYS_HI)]).toEqual([0, COLON]);
      });

      it('lets go of every key as the screen loses the focus, each once held KEY_HOLD_MS', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.blur();
        clock.advance(KEY_HOLD_MS);
        expect(lastWord(sent, I_KEYS_LO)).toBe(0);
      });

      it('holds a key until KEY_HOLD_MS has passed as the screen loses the focus', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.blur();
        clock.advance(KEY_HOLD_MS - 1);
        expect(lastWord(sent, I_KEYS_LO)).toBe(A);
      });

      it('keeps the release that waits as the screen loses the focus after the key went up', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.keyup(keyEvent('KeyA', 'a'));
        keyboard.blur();
        clock.advance(KEY_HOLD_MS);
        expect(lastWord(sent, I_KEYS_LO)).toBe(0);
      });

      it('lets go of every key at once as the map changes', () => {
        const { keyboard, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.map = 'symbolic';
        expect(lastWord(sent, I_KEYS_LO)).toBe(0);
      });

      it('reads the host keys by the map it was given', () => {
        const { keyboard } = setUp('symbolic');
        expect(keyboard.map).toBe('symbolic');
      });

      it('sends nothing for a release that waits once disposed', () => {
        const { keyboard, clock, sent } = setUp();
        keyboard.keydown(keyEvent('KeyA', 'a'));
        keyboard.keyup(keyEvent('KeyA', 'a'));
        keyboard.dispose();
        clock.advance(KEY_HOLD_MS);
        expect(lastWord(sent, I_KEYS_LO)).toBe(A);
      });
    });
    ```
- Pattern: `HiddenPause` in `packages/web/src/machine/visibility.ts`, which takes the page's events through an interface of its own.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/web/src/input test/web/keyboard.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/web/keyboard.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 10. Type every character of the symbolic map on Commodore's KERNAL
- Files: `test/web/symbolic-kernal.test.ts` (new), `packages/web/src/lookups/keyboard.ts` (edit), `docs/lookups/README.md` (edit)
- Change: The test settles what the lookup and the README mark as unconfirmed, so the same step rewrites their text.
  - `test/web/symbolic-kernal.test.ts`:
    ```ts
    // Copyright © NCode Group
    // SPDX-License-Identifier: GPL-3.0-or-later

    // The page's symbolic map types each of its characters on Commodore's KERNAL: `mapKey` gives the C64 keys of the
    // character, `keyWords` the input block that holds them, and screen RAM reads each character back. It settles the
    // characters the map types with SHIFT (packages/web/src/lookups/keyboard.ts). Screen RAM holds screen codes
    // (docs/references/c64-screen.md).

    import { describe, expect, it } from 'vitest';
    import { CTL_INPUT_FIRST, CTL_INPUT_WORDS } from '../../packages/core/src/protocol/layout.ts';
    import { keyWords, mapKey } from '../../packages/web/src/input/keymap.ts';
    import { SYMBOLIC_KEY_MAP } from '../../packages/web/src/lookups/keyboard.ts';
    import { bootToReady, machineOn, pressWords, screenCode, screenRow } from '../machine-helpers.ts';
    import { NEEDS_ROMS, requireRoms } from '../roms.ts';

    /**
     * Room for each test, which boots Commodore's ROMs to READY and types up to 64 characters, while a full run loads the
     * machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
     */
    const TIMEOUT = 240_000;

    /**
     * The text `screenRow` reads back once each character of SYMBOLIC_KEY_MAP is typed, in the order of its keys, which
     * puts the digits first: `£` reads `\`, and each small letter reads as the capital the KERNAL's first character set
     * shows for it.
     */
    const TYPED_TEXT = '0123456789!"#$%&\'()+-\\@*^_:;=[],./<>? ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    /** The capital letters, which the symbolic map types as the small letters' keys with SHIFT. */
    const CAPITALS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    /** The screen code of A typed with SHIFT, the first of 26 in a row (docs/references/c64-screen.md). */
    const SHIFTED_A = 0x41;

    /** The input block that holds the keys the symbolic map gives the character `symbol`. */
    function symbolWords(symbol: string): Int32Array {
      const held = mapKey('symbolic', '', symbol);
      if (held === undefined) throw new Error(`the symbolic map types no ${symbol}`);
      const words = new Int32Array(CTL_INPUT_WORDS);
      for (const [word, value] of keyWords([held], false)) words[word - CTL_INPUT_FIRST] = value;
      return words;
    }

    describe('the symbolic map on the KERNAL', () => {
      it(`types each character of the symbolic map on Commodore's KERNAL ${NEEDS_ROMS}`, {
        timeout: TIMEOUT,
      }, (context) => {
        const set = requireRoms(context);
        const m = machineOn({ basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes });
        const ready = bootToReady(m);
        for (const symbol of Object.keys(SYMBOLIC_KEY_MAP)) pressWords(m, symbolWords(symbol));
        expect((screenRow(m, ready + 1) + screenRow(m, ready + 2)).trimEnd()).toBe(TYPED_TEXT);
      });

      it(`types each capital letter with SHIFT on Commodore's KERNAL ${NEEDS_ROMS}`, { timeout: TIMEOUT }, (context) => {
        const set = requireRoms(context);
        const m = machineOn({ basic: set.basic.bytes, kernal: set.kernal.bytes, chargen: set.chargen.bytes });
        const ready = bootToReady(m);
        for (const letter of CAPITALS) pressWords(m, symbolWords(letter));
        const codes = Array.from(CAPITALS, (_, column) => screenCode(m, ready + 1, column));
        expect(codes).toEqual(Array.from(CAPITALS, (_, index) => SHIFTED_A + index));
      });
    });
    ```
  - In `packages/web/src/lookups/keyboard.ts`, the end of the second source bullet:
    ```ts
    //   C64 prints with SHIFT, which the symbolic map relies on, are in no summary: UNCONFIRMED until the input story
    //   types each one through the KERNAL.
    ```
    ```ts
    //   C64 prints with SHIFT, which the symbolic map relies on, are in no summary: test/web/symbolic-kernal.test.ts types
    //   each character of the symbolic map through it on Commodore's KERNAL, and screen RAM reads each one back.
    ```
  - In `docs/lookups/README.md`, under `## What else rests on unconfirmed data`, delete this whole row of the table:
    ```markdown
    | `keyboard.ts` | The characters the C64 types with SHIFT, which `SYMBOLIC_KEY_MAP` uses, are in no summary | E4's input story: the same test through the symbolic map |
    ```
- Pattern: `test/core/boot.test.ts`.
- Done when: `$ErrorActionPreference = 'Stop'; $k = Get-Content -Raw -LiteralPath packages/web/src/lookups/keyboard.ts; $m = Get-Content -Raw -LiteralPath docs/lookups/README.md; if ($k.Contains('UNCONFIRMED') -or -not $k.Contains('test/web/symbolic-kernal.test.ts types') -or $m.Contains("E4's input story: the same test through the symbolic map")) { exit 1 }; $ErrorActionPreference = 'Continue'; pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings test/web/symbolic-kernal.test.ts packages/web/src/lookups; if (-not $? -or $LASTEXITCODE) { exit 1 }; node .template/check-markdown.mjs; if ($LASTEXITCODE) { exit 1 }; $r = Join-Path ([IO.Path]::GetTempPath()) 'issue-342-step-10.json'; Remove-Item -LiteralPath $r -ErrorAction Ignore; pnpm exec vitest run test/web/symbolic-kernal.test.ts test/lookups/keyboard.test.ts --reporter=json --outputFile=$r; $ErrorActionPreference = 'Stop'; $j = Get-Content -Raw -LiteralPath $r | ConvertFrom-Json; $t = @($j.testResults | ForEach-Object { $_.assertionResults }); $ok = $j.numFailedTests -eq 0; foreach ($n in @("types each character of the symbolic map on Commodore's KERNAL (needs C64_ROMS)", "types each capital letter with SHIFT on Commodore's KERNAL (needs C64_ROMS)")) { if (-not ($t | Where-Object { $_.title -ceq $n -and $_.status -eq 'passed' })) { $ok = $false } }; if ($ok) { exit 0 } else { exit 1 }`

### [ ] 11. Take the keyboard on the page's screen
- Files: `packages/web/src/app/App.tsx` (edit), `test/web/page-browser.test.ts` (edit)
- Change:
  - In `App.tsx`, the header comment:
    ```tsx
    // and a character ROM, loads and runs a `.prg` the user picks, pauses the machine while the page is hidden unless the
    // setting keeps it running, and shows the status block in the performance panel (docs/designs/emulator-design.md,
    // sections 5, 8 and 9, and docs/designs/sid.md, section 1).
    ```
    ```tsx
    // and a character ROM, loads and runs a `.prg` the user picks, types the host's keys on the C64's keyboard while the
    // screen has the focus, by their position or, where the setting says so, by their symbol, pauses the machine while the
    // page is hidden unless the setting keeps it running, and shows the status block in the performance panel
    // (docs/designs/emulator-design.md, sections 4.3, 5, 8 and 9, and docs/designs/sid.md, section 1).
    ```
  - Right before `import { detectCapabilities, transportMode } from '../machine/capabilities.ts';`:
    ```tsx
    import { InputBlock } from '../input/input-block.ts';
    import { type KeyClock, Keyboard } from '../input/keyboard.ts';
    ```
  - Right before `/** The slots the machine runs on: the 1541's image waits for the true drive. */`, a blank line after it:
    ```tsx
    /** The page's clock and timer, for the keyboard. */
    const PAGE_CLOCK: KeyClock = {
      now: () => performance.now(),
      after: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
    };
    ```
  - In `Emulator`, after `const keepRunningWanted = useRef(false);`:
    ```tsx
      const keyboard = useRef<Keyboard | null>(null);
      const symbolicWanted = useRef(false);
    ```
  - After `const [keepRunning, setKeepRunning] = useState(false);`:
    ```tsx
      const [symbolic, setSymbolic] = useState(false);
    ```
  - Right before `/** Renders the page again on the ROM manager's index, which it keeps outside React's state, after a change. */`, a blank line after it:
    ```tsx
      useEffect(() => {
        if (client === null) {
          return;
        }
        const keys = new Keyboard(
          new InputBlock((words) => client.setInput(words)),
          PAGE_CLOCK,
          symbolicWanted.current ? 'symbolic' : 'positional',
        );
        keyboard.current = keys;
        return () => {
          keys.dispose();
          keyboard.current = null;
        };
      }, [client]);
    ```
  - Right before `const booted = running && status !== null && status.frame >= PROGRAM_AFTER_FRAMES;`, a blank line after it:
    ```tsx
      const chooseSymbolic = (event: ChangeEvent<HTMLInputElement>) => {
        symbolicWanted.current = event.target.checked;
        setSymbolic(event.target.checked);
        if (keyboard.current !== null) {
          keyboard.current.map = event.target.checked ? 'symbolic' : 'positional';
        }
      };
    ```
  - In the screen's `Box`, after `aria-label="The C64's screen"`:
    ```tsx
              tabIndex={0}
              onKeyDown={(event) => keyboard.current?.keydown(event)}
              onKeyUp={(event) => keyboard.current?.keyup(event)}
              onBlur={() => keyboard.current?.blur()}
    ```
  - After the switch that keeps the machine running:
    ```tsx
              label="Keep running while the tab is hidden"
            />
    ```
    ```tsx
              label="Keep running while the tab is hidden"
            />
            <FormControlLabel
              control={<Switch checked={symbolic} onChange={chooseSymbolic} />}
              label="Map keys by symbol"
            />
    ```
  - In `test/web/page-browser.test.ts`, the header comment:
    ```ts
    // transfer path, where it is not; it names the path, says what the browser lacks, shows the Worker's errors and
    ```
    ```ts
    // transfer path, where it is not, and types a key held down on the screen into the machine on both paths, by its
    // symbol where the setting maps keys so; it names the path, says what the browser lacks, shows the Worker's errors and
    ```
  - Right before `import { COLOUR_NAMES, DEFAULT_PALETTE, PALETTES } from '../../packages/web/src/lookups/palettes.ts';`:
    ```ts
    import { KEY_MATRIX } from '../../packages/web/src/lookups/keyboard.ts';
    ```
  - After `const RED_RGB = PALETTES[DEFAULT_PALETTE].rgb[COLOUR_NAMES.indexOf('red')] as number;`:
    ```ts
    const GREEN_RGB = PALETTES[DEFAULT_PALETTE].rgb[COLOUR_NAMES.indexOf('green')] as number;
    /** CIA 1's eight port lines, all at 1: a port A value that selects no key. */
    const PORT_LINES = 0xff;
    /**
     * The key-wait program's start, a PRG loaded at $0801: `10 SYS2061`, then at 2061 SEI; CIA 1's port A as outputs and
     * port B as inputs; the border green; and `LDA #`, whose value `keyWaitPrg` gives.
     */
    const KEY_WAIT_START = [
      0x01, 0x08, 0x0b, 0x08, 0x0a, 0x00, 0x9e, 0x32, 0x30, 0x36, 0x31, 0x00, 0x00, 0x00, 0x78, 0xa9, 0xff, 0x8d, 0x02,
      0xdc, 0xa9, 0x00, 0x8d, 0x03, 0xdc, 0xa9, 0x05, 0x8d, 0x20, 0xd0, 0xa9,
    ];
    /** Its loop: `STA $DC00`, then `LDA $DC01` and `AND #`, whose value `keyWaitPrg` gives. */
    const KEY_WAIT_POLL = [0x8d, 0x00, 0xdc, 0xad, 0x01, 0xdc, 0x29];
    /** Its end: `BNE` back to `LDA $DC01`, then the border red and a `JMP` to itself. */
    const KEY_WAIT_END = [0xd0, 0xf9, 0xa9, 0x02, 0x8d, 0x20, 0xd0, 0x4c, 0x2e, 0x08];

    /**
     * The key-wait program for the key at `[pa, pb]`: it puts port A at 0 on the line `pa` only, then loops until port B
     * reads 0 on the line `pb`, as that key does while it is down, and turns the border red.
     */
    function keyWaitPrg([pa, pb]: readonly [number, number]): number[] {
      return [...KEY_WAIT_START, PORT_LINES ^ (1 << pa), ...KEY_WAIT_POLL, 1 << pb, ...KEY_WAIT_END];
    }
    ```
  - After the function `playRedBorder`:
    ```ts
        return (await page.evaluate(readPixelUntil(x, y, RED_RGB))) as number;
      }
    ```
    ```ts
        return (await page.evaluate(readPixelUntil(x, y, RED_RGB))) as number;
      }

      /**
       * Plays the program that waits for the key at `position` on the Open ROMs, mapping keys by symbol where `symbolic`
       * is true; once its border is green, holds the host key `code` down on the screen until the border turns red, as it
       * does once the program has read the key, or BORDER_WAIT_MS pass, and returns the border's colour as 0xRRGGBB.
       */
      async function typeOnScreen(
        page: Page,
        position: readonly [number, number],
        code: string,
        symbolic = false,
      ): Promise<number> {
        await chooseRoms(page, readOpenRoms() as OpenRoms);
        if (symbolic) {
          await page.getByLabel('Map keys by symbol').check();
        }
        await chooseProgram(page, keyWaitPrg(position));
        const [width, height] = (await page.evaluate(SCREEN_SIZE)) as [number, number];
        const { x, y } = borderPixel(width, height);
        await page.evaluate(readPixelUntil(x, y, GREEN_RGB));
        await page.focus('#screen');
        await page.keyboard.down(code);
        const border = (await page.evaluate(readPixelUntil(x, y, RED_RGB))) as number;
        await page.keyboard.up(code);
        return border;
      }
    ```
  - After the test `plays a .prg on the transfer path`:
    ```ts
          const page = await open(context, {});
          expect((await playRedBorder(page)).toString(16)).toBe(RED_RGB.toString(16));
        },
      );
    ```
    ```ts
          const page = await open(context, {});
          expect((await playRedBorder(page)).toString(16)).toBe(RED_RGB.toString(16));
        },
      );

      it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
        'types a key on the screen into the machine on the shared-memory path',
        { timeout: PAGE_TIMEOUT },
        async (context) => {
          const page = await open(context, ISOLATION_HEADERS);
          expect((await typeOnScreen(page, KEY_MATRIX.A, 'KeyA')).toString(16)).toBe(RED_RGB.toString(16));
        },
      );

      it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
        'types a key on the screen into the machine on the transfer path',
        { timeout: PAGE_TIMEOUT },
        async (context) => {
          const page = await open(context, {});
          expect((await typeOnScreen(page, KEY_MATRIX.A, 'KeyA')).toString(16)).toBe(RED_RGB.toString(16));
        },
      );

      it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
        'types the key of the symbol a host key types where the page maps keys by symbol',
        { timeout: PAGE_TIMEOUT },
        async (context) => {
          const page = await open(context, ISOLATION_HEADERS);
          expect((await typeOnScreen(page, KEY_MATRIX.EQUALS, 'Equal', true)).toString(16)).toBe(RED_RGB.toString(16));
        },
      );
    ```
- Pattern: `playRedBorder` and the two `plays a .prg` tests; the `Keep running while the tab is hidden` switch and `chooseKeepRunning` in `App.tsx`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/web/src/app test/web/page-browser.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 }; if (-not $env:C64_CHROMIUM -and (Test-Path -LiteralPath '/opt/pw-browsers/chromium_headless_shell')) { $env:C64_CHROMIUM = '/opt/pw-browsers/chromium_headless_shell' }; $r = Join-Path ([IO.Path]::GetTempPath()) 'issue-342-step-11.json'; Remove-Item -LiteralPath $r -ErrorAction Ignore; pnpm exec vitest run test/web/page-browser.test.ts -t 'types' --reporter=json --outputFile=$r; $ErrorActionPreference = 'Stop'; $j = Get-Content -Raw -LiteralPath $r | ConvertFrom-Json; $t = @($j.testResults | ForEach-Object { $_.assertionResults }); $ok = $j.numFailedTests -eq 0; foreach ($n in @('types a key on the screen into the machine on the shared-memory path', 'types a key on the screen into the machine on the transfer path', 'types the key of the symbol a host key types where the page maps keys by symbol')) { if (-not ($t | Where-Object { $_.title -ceq $n -and $_.status -eq 'passed' })) { $ok = $false } }; if ($ok) { exit 0 } else { exit 1 }`

### [ ] 12. Describe the page's input in the design
- Files: `docs/designs/emulator-design.md` (edit)
- Change: In section 4.3, right after the paragraph that ends `misses it.` and before the heading of section 4.4, with a blank line on each side:
    ```markdown
    The page collects the block in `InputBlock` (`packages/web/src/input/input-block.ts`): each input device sets its own
    words, and the block hands all sixteen to `MachineClient.setInput` whenever one of them changes, which writes them under
    `I_SEQ` on the shared path and posts `input` on the transfer path. The keyboard (`packages/web/src/input/keyboard.ts`)
    takes the host's keys while the screen's canvas has the focus. It maps each by its `KeyboardEvent.code` through
    `POSITIONAL_KEY_MAP`, or, where the page's setting says so, by the character of its `KeyboardEvent.key` through
    `SYMBOLIC_KEY_MAP`, which takes a key that types no character by its position
    ([keyboard.ts](../../packages/web/src/lookups/keyboard.ts)). A character the symbolic map types with SHIFT holds LEFT
    SHIFT, and one it types without SHIFT lets go of both SHIFT keys and SHIFT LOCK, whatever the host's own SHIFT keys do.
    The positional map holds SHIFT LOCK while the host's Caps Lock is on, not while its key is down. The page holds every
    key at least 40 ms, two frames of the 6569 at its nominal clock, so a tap shorter than a frame still reaches the
    KERNAL's scan of the matrix.
    ```
- Pattern: the paragraphs of section 4.3.
- Done when: `$ErrorActionPreference = 'Stop'; $t = (Get-Content -Raw -LiteralPath docs/designs/emulator-design.md) -replace '\s+', ' '; $b = [string][char]96; node .template/check-markdown.mjs; if ($LASTEXITCODE -eq 0 -and $t.Contains("The page collects the block in $($b)InputBlock$($b)") -and $t.Contains('The positional map holds SHIFT LOCK while the host''s Caps Lock is on, not while its key is down.') -and $t.Contains("KERNAL's scan of the matrix. #### 4.4 Status block")) { exit 0 } else { exit 1 }`

### [ ] 13. Write the changelog entry
- Files: `changelog.d/20261218-issue-342.md` (new)
- Change: Create the file with exactly this text:
    ```markdown
    ### Added

    - The page types the host's keys on the C64's keyboard while the screen has the focus: by their position by default, or, with the setting "Map keys by symbol", by the character they type, holding SHIFT or letting go of it as the C64 types that character. Escape is RUN/STOP, Page Up is RESTORE, the left Ctrl key is the C= key, and by position Caps Lock holds SHIFT LOCK while it is on. Each key is held at least two frames of the 6569, so a tap shorter than a frame still reaches the KERNAL, and the page hands the input block to the Worker on the shared-memory path and on the transfer path ([docs/designs/emulator-design.md](docs/designs/emulator-design.md), section 4.3, [#342](https://github.com/NCodeGroup/c64/issues/342)).
    ```
- Pattern: `changelog.d/20261217-issue-322.md`.
- Done when: `$ErrorActionPreference = 'Stop'; $t = Get-Content -Raw -LiteralPath changelog.d/20261218-issue-342.md; if (-not $t.StartsWith('### Added') -or $t -cmatch '(?m)^## ' -or -not $t.Contains('[#342](https://github.com/NCodeGroup/c64/issues/342)')) { exit 1 }; $ErrorActionPreference = 'Continue'; node .template/check-markdown.mjs; if ($LASTEXITCODE) { exit 1 }; pnpm run lint; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm run test; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

## Review checklist
- Typing in the ROM panel's profile name field types nothing on the C64: only the screen's canvas takes the keyboard.
- A key held while the screen loses the focus is let go, and changing the switch `Map keys by symbol` lets go of every key.
- `packages/web` imports the core only through `@ncode-c64/core/protocol`; the page's `main-*.js` grows by a few kB, not by the machine (176.6 kB before the plan and 182.8 kB after it in the planning session's build).
- The page tests pass on both paths, and `test/web/symbolic-kernal.test.ts` passes in CI's `ROM tests (1/3)` to `ROM tests (3/3)` jobs, which run it by its `(needs C64_ROMS)` names.
- No text marks the shifted characters of `SYMBOLIC_KEY_MAP` as unconfirmed.
- The coverage gate, `.template/Test-Coverage.ps1`, passes, with every line and branch of `packages/web/src/input/` covered.

## Follow-ups
- Hold a tapped key until the Worker latches it: `Keyboard` in `packages/web/src/input/keyboard.ts` holds a key for `KEY_HOLD_MS` of the page's clock, so a Worker that runs no slice for longer, as under a heavy load, never latches a short tap; a status word that the Worker sets to the `I_SEQ` it latched last, or a count of its latches, would let the page hold a key until the Worker has latched it and two frames have passed, as section 4.3 of `docs/designs/emulator-design.md` intends.
