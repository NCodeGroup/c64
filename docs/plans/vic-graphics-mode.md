# Example plan: a graphics mode of the VIC-II, standard text and standard bitmap

The plan that drew the VIC-II's first pixels, standard text mode and standard bitmap mode, and wrote the pixels' design,
for [#151](https://github.com/NCodeGroup/c64/issues/151). A story labelled `plan:pattern` whose `Pattern plan:` line
names this file follows it, such as one that adds the multicolour modes
([ADR-1016](../decisions/1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md)). The plan is
copied below from its `## Goal` on with its boxes open, as its steps were before they ran; a plan that follows it
starts its own steps open too.

## What changes from one member to the next

- The mode: which bits of `$D011` and `$D016` select it, and the branch of `draw()` in
  `packages/core/src/vic/vic.ts` that turns the shift register's bits into colours, ported from the same branch of
  `drawCanvasPixel` in the oracle's `VICIIDraw.cpp`. A mode with two bits per pixel also adds the multicolour
  flip-flop and its field to the `VIC ` block, which raises the layout version as step 4 does.
- The sources: a step like step 2 summarises the mode's section of Bauer's article and the oracle's branch into
  `docs/references/` before the design cites them, and a step like step 3 adds the mode to section 15 of
  `docs/designs/vic-ii.md`. A member needs no new decision like D11 and no step like step 1.
- The tests: one unit test per rule of the mode in a file like `test/vic/vic-pixels.test.ts`, on the fake memory of
  `test/vic/helpers.ts`, and per mode one golden frame with its second test that draws the screen's memory by the
  mode's rule, in `test/vic/vic-frames.test.ts`, on the machine with the idle KERNAL image of that file.
- The golden frames' SHA-256 in a Done-when command are the ones the planning session's own run of the steps wrote.
- What stays: the frame and its layout, the register pipeline, the sequencer's load, the fixed border window until the
  border story, and the Done-when commands' shape, the trace comparison with `--require-oracle` included.

## Goal
The VIC-II of the core draws a frame of palette indexes, eight pixels per cycle, in standard text mode and standard bitmap mode with the border closed, and `docs/designs/vic-ii.md` holds the design the later graphics stories build on. Tests compare the Open ROMs' start screen and a bitmap screen with committed golden frames. The plan is also the example `docs/plans/vic-graphics-mode.md` for the stories that add a graphics mode.

## Context for the executor
- Prelude: ./.template/Use-Node.ps1
- The worktree has its packages installed (`pnpm install --frozen-lockfile`, also run once in the main checkout, which adds only ignored files), the Open ROMs fetched (`node tools/fetch-assets.mjs`) and the oracle built in `.cache/oracle`. When `pnpm trace:compare` reports that the oracle is not built, run `node tools/oracle/fetch.mjs` once; it needs `git`, CMake and a C++20 compiler and takes about twenty minutes.
- The code of `packages/core/src/vic/vic.ts` is ported from VirtualC64 v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`, file `VCCore/Components/VICII/VICIIDraw.cpp`. `vic.ts` already carries the header ADR-1009 gives a port of that code; leave the header as it is.
- A fenced block in this file is indented by two spaces to sit in its list; the text to copy starts after that indent. Copy code as it is given: it is formatted as Biome formats it. An edit names its place by lines that occur once in the file.
- The text under `## Facts` is the documents' text. Copy it as given: it is wrapped at 120 columns where the document wraps, and each paragraph of `docs/references/vic-ii-bauer.md` is one line, as in that file.
- The golden frames in `test/vic/golden/` are written by the test of step 6 when they are missing. Never edit them by hand. When a golden frame's SHA-256 is not the one step 6 names, the drawing differs from the plan's: mark the step `[?]`, don't change the hash.
- `PLAN.md` and `PLAN-CONTEXT.md` are untracked. `docs/plans/vic-graphics-mode.md` is in the worktree, untracked, written by the planning session; step 1 commits it unchanged.

## Decisions
- The drawing is the oracle's shape (D11 of the design): the step of cycle n writes the eight frame bytes of cycle n before its bus access, and they are the X coordinates 8(n-15) to 8(n-15)+7, 12 pixels behind the cycle's X coordinate. No call after the CPU's access is added (D2 stands).
- A write shows through a one-step register pipeline: `VIC_REGS_DELAYED` is `VIC_REGS` one step behind, copied at the end of the step after a write. Colours show from the second pixel of that step, a set mode bit of `$D011` from the fifth, a cleared one from the seventh, as the oracle's `drawCanvasSlowPath` has it.
- The sequencer loads the g-access of two cycles before, at the pixel equal to XSCROLL of the delayed `$D016`. A bit in the stored result, `G_FRESH`, says that a g-access ran two cycles before, so no cycle number and no new table bit is needed.
- "The main border closed" is a fixed window until the border story: graphics where a g-access loads and the raster line is 51 to 250, the border colour everywhere else, whatever RSEL, CSEL and DEN say. The border story replaces it with the flip-flops.
- MCM and ECM are not read by the drawing until their stories; such a screen draws as the standard mode BMM selects.
- Q11: the g-access reads BMM as set when the written or the delayed `$D011` has it, the first half of the oracle's `gAccessAddr65x`. Its mixed address for a new address in the character ROM is left to the story that runs VICE's `VICII/split-tests/modesplit`, because `VicMemory` can't say whether an address is in the character ROM.
- Q6 is settled for the oracle from its `cycle56`: `SprExp` stays a step mark. No code changes for it.
- The frame is a field of `Vic`, not part of the state block, as section 4.5 of the whole design says of the frame buffers. The `VIC ` block grows to layout version 3, 256 bytes.
- A step with XSCROLL 0 and no write pending writes its eight pixels as two 32-bit words; the frame's `Uint32Array` view assumes a little-endian host, as the state block's views do.
- A golden frame is a text file of run lengths, compared with vitest's `toMatchFileSnapshot`; each golden test has a second test that draws the screen's memory by the mode's rule, so a wrong golden frame can't pass alone. Step 6's Done-when also pins each golden frame's SHA-256 to the one the planning session's run of these steps wrote.
- The bitmap test runs on a machine whose KERNAL image is one jump to itself, so it needs no fetched ROM and never skips.
- The benchmark gate (ADR-1023) is not changed by this plan. Drawing in every cycle costs more than its 10% in the planning session's measurements, so the pull request's `Benchmark` check is expected to fail until Marcin decides how the gate treats this story; see `## Follow-ups`.
- The epic's `## Proposed stories` are refined from the design after it lands, by Marcin or a session he asks, as `AGENTS.md` says of a kickoff; no step edits the epic.
- The changelog entry goes into an entry file, since the project keeps `changelog.d/`. The plan has no `Release:` line: the project's Landing section says `release: none`.

## Facts
### docs/references/vic-ii-bauer.md
Source: <https://www.cebix.net/VIC-Article.txt>, fetched 2026-12-12 by the planning session; its SHA-256 and line numbers are in the text.

- The new section:

  ```markdown
  ## 3.7.3 Graphics data sequencer, and the modes of 3.7.3.1, 3.7.3.3 and 3.7.3.9

  Read 2026-12-12 from the URL under Source: 2,729 lines, SHA-256 `ed558b2480638b153d0ead4726b8b675e4a0b945f2ab4d37c17a3d892cf00828`. Line numbers are that file's.

  - The delay between a g-access and its pixels (3.6.3, lines 909 and 910): "the read graphics data is not immediately displayed on the screen (there is in fact a delay of 12 pixels)". The article names no reference point for the 12 pixels beyond that sentence (UNCONFIRMED which edge of the access they count from).
  - The modes (3.7.3, lines 1255 to 1259): the mode is "selected by the bits ECM (Extended Color Mode), BMM (Bit Map Mode) and MCM (Multi Color Mode) in the registers $d011 and $d016. Of the eight possible bit combinations, three are "invalid" and generate the same output: the color black. The idle state is a bit special in that no c-accesses occur in it and the sequencer uses "0" bits for the video matrix data."
  - Where the sequencer outputs (lines 1261 to 1265): "The sequencer outputs the graphics data in every raster line in the area of the display column as long as the vertical border flip-flop is reset (see section 3.9.). Outside of the display column and if the flip-flop is set, the last current background color is displayed (this area is normally covered by the border)."
  - The shift register and XSCROLL (lines 1265 to 1272): "The heart of the sequencer is an 8-bit shift register that is shifted by 1 bit for every pixel, and reloaded with new graphics data after each g-access. With XSCROLL from register $d016 the reloading can be delayed by 0-7 pixels, thus shifting the display up to 7 pixels to the right. If XSCROLL is increased in the middle of a line, the sequencer produces additional background color pixels. If it is decreased, the display of the next set of 8 pixels starts early, aborting the currently displayed character."
  - Standard text mode, ECM/BMM/MCM=0/0/0 (3.7.3.1, lines 1301 to 1304): "each bit in the character generator directly corresponds to one pixel on the screen. The foreground color is given by the color nybble from the video matrix for each character, the background color is set globally with register $d021." The c-access data table gives bits 8 to 11 as "Color of "1" pixels" and bits 7 to 0 as the character pointer D7 to D0.
  - Standard bitmap mode, ECM/BMM/MCM=0/1/0 (3.7.3.3, lines 1408 to 1426): "the VIC forms an 8×8 pixel block on the screen from 8 successive bytes of the bitmap", and "each bit in the bitmap directly corresponds to one pixel on the screen. Foreground and background color can be arbitrarily set for each 8×8 pixel block." The c-access data table gives bits 8 to 11 as unused, bits 7 to 4 as "Color of "1" pixels" and bits 3 to 0 as "Color of "0" pixels".
  - Idle state (3.7.3.9, lines 1739 to 1742): "In idle state, the VIC reads the graphics data from address $3fff ($39ff if the ECM bit is set) and displays it in the selected graphics mode, but with the video matrix data, normally read in the c-accesses, being all "0" bits. So the byte at address $3fff/$39ff is output repeatedly." With all 12 bits of the c-data 0, a "1" pixel of standard text mode is colour 0, black, and both colours of standard bitmap mode are black.

  Not read: the multicolour and extended colour modes (3.7.3.2, 3.7.3.4 and 3.7.3.5) and the invalid modes (3.7.3.6 to 3.7.3.8), which their stories read.
  ```

### docs/references/virtualc64-vicii.md
Source: `VICIIDraw.cpp`, `VICIICycles.cpp`, `VICII.h`, `VICII.cpp` and `VICIIMemory.cpp` at the pin, fetched 2026-12-12 by the planning session from `raw.githubusercontent.com`.

- The sources bullet:

  ```markdown
  - `VICIIDraw.cpp`, 378 lines, SHA-256 `75e81f3cf17b9d64783b922711ecaae68900c5ec6dd4d80a58727eb4aadd00d1`, was read
    2026-12-12 from the same address at the same pin, with the calls into it of `VICIICycles.cpp`, `VICII.h`, `VICII.cpp`
    and `VICIIMemory.cpp`, for the section on the drawing functions below.
  ```

- The drawing functions:

  ```markdown
  ## The drawing functions, `VICIIDraw.cpp`

  - **When a cycle draws.** A cycle function runs its first-phase parts in the order "Phi1.1 Frame logic", "Phi1.2 Draw",
    "Phi1.3 Fetch". The draw part is the macro `DRAW`, `drawCanvas(); drawBorder();` unless the line is a vertical
    blanking line, in the functions of cycles 14 to 61 (`VICIICycles.cpp` lines 383 to 706). The function of cycle 18 has
    `DRAW17` (line 487) and that of cycle 56 `DRAW55` (line 555), which call `drawBorder17()` and `drawBorder55()` in
    place of `drawBorder()`, and that of cycle 59 `DRAW59` (line 647), which is `DRAW` under another name (`VICII.h` lines
    1528 to 1531). The other cycles draw no canvas. On the 6569 a vertical blanking line is one below 16 or from 300 on
    (`VICII.cpp` lines 259 to 273).
  - **Which pixels a cycle draws.** Eight, at the X coordinates `8 * (n - 15)` to `8 * (n - 15) + 7` for the function of
    cycle `n`: the function of cycle 17 compares the left border at X 24 and that of cycle 18 at X 31, and `sr.canLoad =
    true` in the function of cycle 18 (line 486) lets the first character load at X 24, the left edge of the 40-column
    window. The lookup gives the X coordinate at the start of cycle 16 as `$014`, so a cycle function draws the pixels 12
    behind the X coordinate its cycle starts at. The comments that name a "SpriteX" in those functions are 8 pixels off
    that reading; the comparisons' arguments are what this summary follows.
  - **The g-access's result.** `gAccessResult` is a `TimeDelayed<u32,2>` (`VICII.h` line 715). `gAccess` writes it in
    display state with the byte read, the colour nibble `colorLine[vmli]` and the character `videoMatrix[vmli]` packed
    into one word (`VICIICycles.cpp` line 983), and in idle state with the byte alone (line 1006). The draw part runs
    before the fetch part, so the function of cycle `n` loads what the g-access of cycle `n - 2` read.
  - **The load.** `loadShiftRegister` (`VICIIDraw.cpp` lines 364 to 376) copies the delayed result into the shift register
    and the latched character and colour at the pixel whose number, 0 to 7, equals `reg.delayed.xscroll`, and only when
    `!flipflops.delayed.vertical && sr.canLoad`. `sr.canLoad` is set in the function of cycle 18 (`VICIICycles.cpp` line
    486) and cleared after the draw of cycle 57 (line 582), so 40 characters load, in cycles 18 to 57.
  - **The register pipeline.** `poke` sets `delay |= VICUpdateRegisters` for every register but `$D012` to `$D014`,
    `$D018` to `$D01A`, `$D01E` and `$D01F` (`VICIIMemory.cpp` line 615), and `processDelayedActions` (`VICII.cpp` lines
    745 to 784) then copies `reg.delayed = reg.current` at the end of the cycle function after the write. That function's
    draw part therefore has the value before the write in `reg.delayed` and the value written in `reg.current`.
  - **The eight pixels after a write,** `drawCanvasSlowPath` (lines 199 to 273), on the 656x: pixel 0 is drawn with the
    delayed colour registers and pixels 1 to 7 with the current ones; from pixel 4 the mode bits of `$D011` are
    `reg.delayed.ctrl1 | reg.current.ctrl1` and those of `$D016` are the current ones; from pixel 6 the mode bits of
    `$D011` are the current ones; the multicolour flip-flop is reset at pixel 7 on a rising MCM. XSCROLL is
    `reg.delayed.xscroll` for all eight.
  - **The border,** `drawBorder` (lines 19 to 30): where `flipflops.delayed.main` is set, pixel 0 is the delayed border
    colour and pixels 1 to 7 the current one.
  - **The colours** of the two standard modes in `drawCanvasPixel`: in standard text a set bit is the latched colour
    nibble and a clear bit background colour 0; in standard bitmap a set bit is the high nibble of the latched character
    and a clear bit its low nibble.
  - **BMM in the g-access's address,** `gAccessAddr65x` (`VICIICycles.cpp` lines 1024 to 1047): the address is
    `gAccessAddr(oldBmm | newBmm, newEcm)`, with the delayed and the current `$D011`; and when BMM differs between the
    two, the new address is in the character ROM and the old one is not, it is `(newAddr & 0x3F00) | (oldAddr & 0x00FF)`,
    which a comment says was seen in VICE and names `VICII/split-tests/modesplit`. `isCharRomAddr` is `VICIIMemory.cpp`
    lines 684 to 688.
  - **The expansion flip-flop.** `toggleExpansionFlipflop() { expansionFF ^= reg.current.sprExpandY; }` (`VICII.h` line
    1446) is called in the function of cycle 56 in its part "Phi2.2" (`VICIICycles.cpp` line 563), which runs before the
    CPU's access of that cycle, so a write to `$D017` in cycle 56 is not seen by it.

  Not read: `drawCanvasFastPath`, the multicolour and extended colour branches of `drawCanvasPixel`, and the sprites'
  drawing, which their stories read.
  ```

- The first bullet of "What this summary did not read":

  ```markdown
  - The cycle functions' bodies for the sprite cycles 59 to 65 and `VICIISprites.cpp`'s bodies (E3's), `Memory.cpp`'s use
    of `dataBusPhi1` for an open-bus read, and `TimeDelayed.h`'s `delayed()` for a depth of 3 (the depth-1 case is in
    [virtualc64-c64-interrupts.md](virtualc64-c64-interrupts.md)).
  ```

### docs/designs/vic-ii.md
Sources: the two summaries above, and `packages/core/src/lookups/vic-cycles.ts` for the X coordinate of cycle 16.

- Section 3, the rows that take the padding row's place:

  ```markdown
  | 181    | `VIC_REGS_PENDING`  | `Uint8`      | 1 from a write that stores a register to the end of the next step, which copies the registers (section 15)              |
  | 182    | `VIC_SR_DATA`       | `Uint8`      | The graphics sequencer's shift register                                                                                 |
  | 183    | `VIC_SR_CHAR`       | `Uint8`      | The video matrix byte of the character being shifted out                                                                |
  | 184    | `VIC_SR_COLOR`      | `Uint8`      | Its colour nibble                                                                                                       |
  | 185    | `VIC_G1`            | `Uint8` x 3  | The newest g-access: its byte, the video matrix byte, and a byte of the colour nibble with `G_FRESH` in bit 4           |
  | 188    | `VIC_G2`            | `Uint8` x 3  | The same, one cycle older: what the sequencer loads                                                                     |
  | 191    | `VIC_REGS_DELAYED`  | `Uint8` x 64 | The registers one step behind `VIC_REGS`, a `Uint8Array` view on the block                                              |
  | 255    | —                   | 1 byte       | Padding to a multiple of 8                                                                                              |
  ```

- Section 3, the bullet on the layout version:

  ```markdown
  - A change that adds fields raises the layout version in the same change: phase 2's are at version 2, and the pixels'
    fields of section 15 at version 3.
  ```

- Section 11, the bullet "For pixels":

  ```markdown
  - For pixels, a write of cycle `c` can change pixels of the second half of `c`. The oracle has one call per cycle too:
    it draws in the first-phase part of each cycle function ("Phi1.2 Draw"), from a pair of register sets, where a write
    goes to `reg.current` and reaches `reg.delayed` at the end of the next function (virtualc64-vicii.md). A step that
    draws the pixels the cycle before left knows both values and needs no second call. Section 15 builds that shape: a
    step draws eight pixels that lie 12 behind its cycle's X coordinate, so every pixel a write of cycle `c` can change is
    drawn by the step of `c + 1` or later (D11). Phase 1 does not depend on it; phase 2's g-access does in one cycle,
    after a write that changes BMM (Q11).
  ```

- Section 14, the bullet "The registers":

  ```markdown
  - **The registers.** The g-access reads `$D018` and ECM as written (D3). It reads BMM as set when the written register
    or the delayed one of section 15 has it, as the oracle's `gAccessAddr65x` does on the 6569 (Q11).
  ```

- Section 15:

  ```markdown
  ### 15. Phase 3: pixels

  The first story of [#6] draws standard text mode and standard bitmap mode with the border closed. The shape is the
  oracle's, read in [virtualc64-vicii.md](../references/virtualc64-vicii.md), "The drawing functions", and the rules are
  Bauer's, 3.7.3 ([vic-ii-bauer.md](../references/vic-ii-bauer.md)).

  - **The frame.** `Vic.frame` is a `Uint8Array` of palette indexes, `frameWidth` by `frameHeight` pixels, 504 by 312 on
    the 6569, laid out as [the whole design](emulator-design.md), section 4.2, gives it: the pixel of line `y`, cycle `n`
    and position `p` is byte `y * frameWidth + (n - 1) * 8 + p`, with `y` the line of the frame, `VIC_LINE`. The chip owns
    the array and writes it; the Worker of E4 copies it into a slot of the video buffer. It is no state: `flush()` writes
    none of it and a block that `adopt()` takes changes none of it, as section 4.5 of the whole design says of the frame
    buffers.
  - **What a step draws.** The step of cycle `n` writes the eight bytes of cycle `n`, before its bus access, and they are
    the pixels at the X coordinates `8 * (n - 15)` to `8 * (n - 15) + 7`, modulo the line's width: the oracle's cycle
    function draws those in its part "Phi1.2 Draw". The lookup's `x` for cycle 16 is `$014`, so they lie 12 pixels behind
    the X coordinate the cycle starts at, the delay Bauer gives between an access and its display: "there is in fact a
    delay of 12 pixels" (3.6.3). Column `c` of a frame row is X coordinate `c - 112`, modulo the width: X 24, the left
    edge of the 40-column window (Bauer 3.4), is column 136, the first pixel of cycle 18.
  - **The register pipeline** of section 11. `VIC_REGS_DELAYED` holds the registers one step behind `VIC_REGS`: `write()`
    sets `VIC_REGS_PENDING` for a register it stores, and the next step copies the registers at its end and clears it, as
    the oracle's `processDelayedActions` does with `reg.delayed = reg.current`. So the step after a write of cycle `c`
    draws with the value before the write in the delayed registers and the written value in the registers, and the
    oracle's `drawCanvasSlowPath` and `drawBorder` say which of its eight pixels take which: the border colour and
    background colour 0 show from the second pixel; a mode bit the write set in `$D011` shows from the fifth and one it
    cleared from the seventh; XSCROLL is the delayed register's for all eight. The mode bits of `$D016` change at the
    fifth pixel in the oracle; the multicolour story builds that with MCM.
  - **The sequencer.** "The heart of the sequencer is an 8-bit shift register that is shifted by 1 bit for every pixel,
    and reloaded with new graphics data after each g-access. With XSCROLL from register $d016 the reloading can be delayed
    by 0-7 pixels" (Bauer 3.7.3). `VIC_G1` holds what the newest g-access read, the byte with the video matrix byte and
    the colour nibble at VMLI, and a bit `G_FRESH`; each step moves it to `VIC_G2` and clears the bit in `VIC_G1`, as the
    oracle's `gAccessResult`, a delay of two cycles, does. The step of cycle `n` therefore finds in `VIC_G2` the g-access
    of cycle `n - 2` with `G_FRESH` set, and loads it into `VIC_SR_DATA`, `VIC_SR_CHAR` and `VIC_SR_COLOR` at the pixel
    whose position equals XSCROLL. The g-accesses of cycles 16 to 55 load in cycles 18 to 57, the cycles the oracle's
    `sr.canLoad` allows. A g-access in idle state gives its byte with the video matrix byte and the colour nibble 0: "the
    video matrix data, normally read in the c-accesses, being all "0" bits" (Bauer 3.7.3.9).
  - **The colours.** Standard text mode: a "1" bit is the colour nibble and a "0" bit is `$D021`, "the foreground color is
    given by the color nybble from the video matrix for each character, the background color is set globally with register
    $d021" (Bauer 3.7.3.1). Standard bitmap mode: a "1" bit is the video matrix byte's bits 4 to 7 and a "0" bit its bits
    0 to 3 (Bauer 3.7.3.3). Until their stories build them, MCM and ECM are not read by the drawing: a screen that sets
    one is drawn as the standard mode BMM selects. YSCROLL moves the display through the bad line condition of section 8
    and needs nothing of the sequencer.
  - **The border, closed.** Until the border story builds the flip-flops of Bauer 3.9, the border is a fixed window: a
    step draws graphics where `VIC_G2` is fresh and the raster line is 51 to 250, the display window of RSEL and CSEL set
    (Bauer 3.4), and the border colour `$D020` everywhere else, the blanking included, which the presenter crops. Under
    the border the shift register is emptied. RSEL, CSEL and DEN change nothing in the border; with DEN clear no bad line
    occurs, so the window shows the idle state's graphics where the chip shows the border.
  - **One character at a time.** A step with XSCROLL 0 and no write pending writes its eight pixels as two 32-bit words
    from the loaded byte; every other step runs the loop of eight pixels. The two give the same pixels and the same
    fields, and the unit tests of both compare whole lines.
  - **Golden frames.** `test/vic/golden/` holds whole frames as text, a header line `#ncode-c64-frame <width> <height>`
    and one line per raster line of runs `<index>*<count>`, the index one hexadecimal digit. A test compares a frame with
    its file through vitest's `toMatchFileSnapshot`, which writes a file that is missing and, where `CI` is set, fails
    instead. A golden frame proves that the frame is unchanged; that it is right is a second test's, which draws the
    screen's memory by the mode's rule and compares the window.
  - **What the later stories of [#6] build on this:** the multicolour and extended colour modes and the invalid modes in
    the colours' branch, with the mode bits of `$D016`; the border's flip-flops in place of the fixed window; the sprites
    with `spriteDma`, the second-phase s-accesses and `SprExp` (Q6); the collision registers and their interrupts; the
    light pen with scheduler slot `LIGHT_PEN`; and the address a g-access reads after a write that sets BMM onto the
    character ROM (Q11).
  ```

- D11:

  ```markdown
  ### D11. A step draws the eight pixels 12 behind its cycle

  Options: draw the pixels at the X coordinates of the step's own cycle, which a write of the same cycle can still change,
  so the chip needs a second call after the CPU's access or must redraw; draw the pixels the oracle's cycle function
  draws.

  Chosen: the oracle's. Those pixels lie 12 behind the cycle's X coordinate, the delay Bauer gives, so nothing after the
  step can change them, one call per cycle stands (D2), and each rule of the oracle's drawing functions ports as it is
  written. The cost is that the frame's columns are neither the chip's X coordinates nor a cycle's own pixels: column `c`
  is X coordinate `c - 112`, which section 15 and the presenter's rectangle carry.
  ```

- The cells of the rows Q6 and Q11, columns "Choice" and "Settled by", in that order:

  ```markdown
  Settled for the oracle: a step mark. Its `cycle56` toggles the flip-flop from the written `$D017` before the CPU's access of that cycle, so a write of cycle 56 is not seen ([virtualc64-vicii.md](../references/virtualc64-vicii.md))
  VICE's `VICII/spritedma`, in the sprites story of [#6]
  BMM is set when the written or the delayed register has it (section 14); the mixed address is not built
  The oracle's trace in scope `c64`; VICE's `VICII/split-tests/modesplit`, in a story of [#6] that also builds the mixed address, for which `VicMemory` must say whether an address is in the character ROM
  ```

### docs/designs/emulator-design.md
- Section 4.2, the paragraph "The pixel of raster line":

  ```markdown
  The pixel of raster line `y`, cycle `n` (1-based, as [vic-ii-bauer.md](../references/vic-ii-bauer.md) numbers them) and
  position `p` (0–7) within the cycle is byte `y * width + (n - 1) * 8 + p`. Columns follow cycle order, not the VIC-II's
  X coordinate: the VIC-II's step of cycle `n` writes that cycle's eight bytes, which on the 6569 are the pixels at the X
  coordinates `8 * (n - 15) + p` modulo the width ([the VIC-II's design](vic-ii.md), section 15). The presenter crops to
  the visible window with a per-model rectangle from `VIC_GEOMETRY` of the cycle lookup.
  ```

## Out of scope
- The multicolour, extended colour and invalid modes, the border's flip-flops, sprites, collisions and the light pen: later stories of the epic.
- The mixed g-access address of Q11, and any change to `VicMemory`.
- The video buffer of the Worker, the presenter and the palette: E4.
- The benchmark gate, `tools/bench.mjs` and ADR-1023.
- The epic's issue text.

## Steps

### [ ] 1. Commit the example plan
- Files: docs/plans/vic-graphics-mode.md
- Change: The file is already in the worktree, untracked. Change nothing in it; this step stages and commits it.
- Pattern: `docs/plans/suite-vice.md`.
- Done when: `$ErrorActionPreference = 'Stop'; $t = Get-Content -Raw docs/plans/vic-graphics-mode.md; node .template/check-markdown.mjs; if ($LASTEXITCODE -eq 0 -and $t.Contains('## What changes from one member to the next')) { exit 0 } else { exit 1 }`

### [ ] 2. Summarise the sequencer's sources
- Files: docs/references/vic-ii-bauer.md, docs/references/virtualc64-vicii.md
- Change: From the facts under `### docs/references/vic-ii-bauer.md`: put "The new section" right before the heading `## 3.8 Sprites (rules, verbatim essentials; cycle numbers valid for 6569)`, a blank line on each side. From the facts under `### docs/references/virtualc64-vicii.md`: put "The sources bullet" right before the heading `## Licence and headers`; put "The drawing functions" right before the heading `## What this summary did not read`; under that heading, replace the first bullet, which starts `- The cycle functions' bodies for the sprite cycles 59 to 65`, with the given one, and delete the last bullet, which starts `- The drawing functions: whether`.
- Pattern: the sections already in each file.
- Done when: `$ErrorActionPreference = 'Stop'; $b = Get-Content -Raw docs/references/vic-ii-bauer.md; $v = Get-Content -Raw docs/references/virtualc64-vicii.md; node .template/check-markdown.mjs; if ($LASTEXITCODE -eq 0 -and $b.Contains('## 3.7.3 Graphics data sequencer') -and $b.Contains('a delay of 12 pixels') -and $v.Contains('## The drawing functions, ') -and $v.Contains('75e81f3cf17b9d64783b922711ecaae68900c5ec6dd4d80a58727eb4aadd00d1') -and -not $v.Contains('- The drawing functions: whether') -and -not $v.Contains('(E3''s), the drawing functions,')) { exit 0 } else { exit 1 }`

### [ ] 3. Write the pixels' design
- Files: docs/designs/vic-ii.md, docs/designs/emulator-design.md
- Change: In `docs/designs/vic-ii.md`, from the facts under its name: set the status line to `- **Status:** In progress (phase 3 of 3)`; in section 3 write `layout version 3, 256 bytes` for `layout version 2, 184 bytes` and `version 3, length 256` for `version 2, length 184`, replace the table's last row, the padding at offset 181, with the given rows, and replace the bullet that starts `- A change that adds fields raises the layout version`; in section 11 replace the bullet that starts `- For pixels, a write of cycle`; in section 14 replace the bullet that starts `- **The registers.**`; replace the whole of section 15, its heading `### 15. Phase 3: what [#6] builds on this` included, up to the heading `## Security Analysis`; add D11 after D10's text, right before `## Open Questions`; and in the Open Questions table replace the third and fourth cells of the rows `Q6` and `Q11`. In `docs/designs/emulator-design.md`, section 4.2, replace the paragraph that starts `The pixel of raster line` with the given one.
- Pattern: sections 14 and D10 of `docs/designs/vic-ii.md`.
- Done when: `$ErrorActionPreference = 'Stop'; $d = Get-Content -Raw docs/designs/vic-ii.md; $e = Get-Content -Raw docs/designs/emulator-design.md; node .template/check-markdown.mjs; if ($LASTEXITCODE -eq 0 -and $d.Contains('### 15. Phase 3: pixels') -and $d.Contains('### D11. A step draws the eight pixels 12 behind its cycle') -and $d.Contains('version 3, length 256') -and $d.Contains('VIC_REGS_DELAYED') -and $d.Contains('In progress (phase 3 of 3)') -and $d.Contains('the mixed address is not built') -and -not $d.Contains('Open; a step mark until then') -and -not $d.Contains('which no summary has read yet') -and -not $d.Contains('what [#6] builds on this') -and $e.Contains('8 * (n - 15) + p')) { exit 0 } else { exit 1 }`

### [ ] 4. Lay out the pixels' state
- Files: packages/core/src/state/layout.ts, test/core/layout.test.ts
- Change: In `packages/core/src/state/layout.ts`:

  Replace

  ```ts
  // The `VIC ` block, layout version 2 (docs/designs/vic-ii.md section 3).
  export const VIC_FOURCC = 0x56494320;
  export const VIC_VERSION = 2;
  export const VIC_SIZE = 184;
  ```

  with

  ```ts
  // The `VIC ` block, layout version 3 (docs/designs/vic-ii.md section 3).
  export const VIC_FOURCC = 0x56494320;
  export const VIC_VERSION = 3;
  export const VIC_SIZE = 256;
  ```

  After

  ```ts
  export const VIC_MATRIX_SIZE = 40;
  ```

  add

  ```ts
  export const VIC_REGS_PENDING = 181; // Uint8: 1 from a register write to the end of the next step
  export const VIC_SR_DATA = 182; // Uint8: the graphics sequencer's shift register
  export const VIC_SR_CHAR = 183; // Uint8: the video matrix byte of the character being shifted out
  export const VIC_SR_COLOR = 184; // Uint8: its colour nibble
  export const VIC_G1 = 185; // Uint8 x 3: the newest g-access's byte, video matrix byte, and colour nibble and fresh bit
  export const VIC_G2 = 188; // Uint8 x 3: the same, one cycle older
  export const VIC_REGS_DELAYED = 191; // Uint8 x 64: the registers one step behind VIC_REGS
  ```

  In `test/core/layout.test.ts`:

  After

  ```ts
    ['VIC_COLOR_LINE', L.VIC_COLOR_LINE, 141, 40, 1],
  ```

  add

  ```ts
    ['VIC_REGS_PENDING', L.VIC_REGS_PENDING, 181, 1],
    ['VIC_SR_DATA', L.VIC_SR_DATA, 182, 1],
    ['VIC_SR_CHAR', L.VIC_SR_CHAR, 183, 1],
    ['VIC_SR_COLOR', L.VIC_SR_COLOR, 184, 1],
    ['VIC_G1', L.VIC_G1, 185, 3, 1],
    ['VIC_G2', L.VIC_G2, 188, 3, 1],
    ['VIC_REGS_DELAYED', L.VIC_REGS_DELAYED, 191, 64, 1],
  ```

  Replace

  ```ts
      expect(L.VIC_SIZE).toBe(184);
      expect(L.VIC_SIZE % 8).toBe(0);
      expect(L.VIC_VERSION).toBe(2);
  ```

  with

  ```ts
      expect(L.VIC_SIZE).toBe(256);
      expect(L.VIC_SIZE % 8).toBe(0);
      expect(L.VIC_VERSION).toBe(3);
  ```
- Pattern: the `VIC ` block's other constants and the `vicFields` table.
- Done when: `pnpm exec vitest run test/core/layout.test.ts; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm run build; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm run lint; exit $LASTEXITCODE`

### [ ] 5. Draw eight pixels in every step
- Files: packages/core/src/vic/vic.ts, test/vic/vic-pixels.test.ts
- Change: In `packages/core/src/vic/vic.ts`, add to the import from `'../state/layout.ts'` the names `VIC_G1`, `VIC_G2`, `VIC_REGS_DELAYED`, `VIC_REGS_PENDING`, `VIC_SR_CHAR`, `VIC_SR_COLOR` and `VIC_SR_DATA`, each at its place in the list's alphabetical order. Then:

  After

  ```ts
  export const REG_COLOR_FIRST = 0x20; // $D020: the first colour register
  ```

  add

  ```ts
  export const REG_BORDER = 0x20; // $D020: the border colour EC
  export const REG_BACKGROUND0 = 0x21; // $D021: background colour 0, B0C
  ```

  After

  ```ts
  export const CTRL1_RST8 = 0x80;
  ```

  add

  ```ts
  export const CTRL2_XSCROLL = 0x07;
  ```

  Before

  ```ts
  export interface VicMemory {
  ```

  add

  ```ts
  // The frame (docs/designs/emulator-design.md, section 4.2; docs/designs/vic-ii.md, section 15): a cycle is eight
  // pixels wide (Bauer 3.4).
  export const PIXELS_PER_CYCLE = 8;
  // The display window's first and last raster line with RSEL set (Bauer 3.4): outside them the border is closed.
  export const WINDOW_FIRST_LINE = 0x33;
  export const WINDOW_LAST_LINE = 0xfa;

  // A g-access's result as VIC_G1 and VIC_G2 hold it, three bytes each: its byte, the video matrix byte and the colour
  // nibble of its character, and a bit that is set until the result is one cycle old (gAccessResult of VICII.h).
  export const G_DATA = 0xff;
  export const G_CHAR_SHIFT = 8;
  export const G_COLOR_SHIFT = 16;
  export const G_FRESH = 1 << 20;
  const G_MASK = 0x1fffff;

  // Four pixels of one colour as a little-endian word of the frame, and for each four bits of graphics data the bytes
  // of its set bits, the leftmost pixel in the lowest byte.
  const WORD_OF_COLOR = 0x01010101;
  const NIBBLE_MASKS = new Uint32Array(16);
  for (let n = 0; n < 16; n++) {
    NIBBLE_MASKS[n] =
      ((n & 8) !== 0 ? 0xff : 0) |
      ((n & 4) !== 0 ? 0xff00 : 0) |
      ((n & 2) !== 0 ? 0xff0000 : 0) |
      ((n & 1) !== 0 ? 0xff000000 : 0);
  }
  ```

  After

  ```ts
    displayState = 0; // 1 in display state, 0 in idle state
  ```

  add

  ```ts
    regsPending = 0; // 1 from a register write to the end of the next step
    srData = 0; // the graphics sequencer's shift register
    srChar = 0; // the video matrix byte of the character being shifted out
    srColor = 0; // its colour nibble
    g1 = 0; // the newest g-access's result
    g2 = 0; // the result one cycle older, which the sequencer loads
    /**
     * The frame: one palette index per pixel, `frameWidth` by `frameHeight`, rows by the line of the frame and columns
     * in cycle order (docs/designs/vic-ii.md, section 15). It is no part of the state block.
     */
    readonly frame: Uint8Array;
    private readonly frame32: Uint32Array;
    readonly frameWidth: number;
    readonly frameHeight: number;
  ```

  After

  ```ts
    private readonly regs: Uint8Array;
  ```

  add

  ```ts
    /** The registers one step behind `regs`: what the pixels of a step's first part are drawn from. */
    private readonly regsDelayed: Uint8Array;
  ```

  After

  ```ts
      this.regs = new Uint8Array(block, VIC_REGS, 64);
  ```

  add

  ```ts
      this.regsDelayed = new Uint8Array(block, VIC_REGS_DELAYED, 64);
      this.frameWidth = geometry.cyclesPerLine * PIXELS_PER_CYCLE;
      this.frameHeight = geometry.lines;
      this.frame = new Uint8Array(this.frameWidth * this.frameHeight);
      this.frame32 = new Uint32Array(this.frame.buffer);
  ```

  After

  ```ts
      this.colorLine.fill(0);
  ```

  add

  ```ts
      this.regsDelayed.fill(0);
      this.regsPending = 0;
      this.srData = 0;
      this.srChar = 0;
      this.srColor = 0;
      this.g1 = 0;
      this.g2 = 0;
      this.frame.fill(0);
  ```

  Replace

  ```ts
      const e = this.table[k]!;
      let address = ADDRESS_IDLE; // the idle access, and a sprite's data while its DMA is off
  ```

  with

  ```ts
      this.draw(k);
      // The g-access results grow one cycle older: gAccessResult of VICII.h, a TimeDelayed of two cycles.
      this.g2 = this.g1;
      this.g1 &= ~G_FRESH;
      const e = this.table[k]!;
      let address = ADDRESS_IDLE; // the idle access, and a sprite's data while its DMA is off
      let latch = 0; // a g-access's fresh bit, video matrix byte and colour nibble
  ```

  Replace

  ```ts
          // gAccess of VICIICycles.cpp, with the registers as written (docs/designs/vic-ii.md, section 14; Q11).
          const ctrl1 = regs[REG_CTRL1]!;
          if (this.displayState !== 0) {
            address =
              (ctrl1 & CTRL1_BMM) !== 0
  ```

  with

  ```ts
          // gAccess and gAccessAddr65x of VICIICycles.cpp: BMM is set when the register has it or had it a step ago,
          // and ECM is the register's (docs/designs/vic-ii.md, section 14; Q11).
          const ctrl1 = regs[REG_CTRL1]!;
          latch = G_FRESH;
          if (this.displayState !== 0) {
            address =
              ((ctrl1 | this.regsDelayed[REG_CTRL1]!) & CTRL1_BMM) !== 0
  ```

  After

  ```ts
                : ((regs[REG_MEMPTR]! & MEMPTR_CB) << 10) | (this.videoMatrix[this.vmli]! << 3) | this.rc;
  ```

  add

  ```ts
            latch |= (this.videoMatrix[this.vmli]! << G_CHAR_SHIFT) | (this.colorLine[this.vmli]! << G_COLOR_SHIFT);
  ```

  After

  ```ts
      this.lastPhi1 = this.memory.vicRead(address) & 0xff;
  ```

  add

  ```ts
      if (latch !== 0) this.g1 = latch | this.lastPhi1;
  ```

  Replace

  ```ts
      else lines.irqLine &= ~IRQ_VIC;
    }
  ```

  with

  ```ts
      else lines.irqLine &= ~IRQ_VIC;
      if (this.regsPending !== 0) {
        // processDelayedActions of VICII.cpp: reg.delayed = reg.current, at the end of the step after a write.
        this.regsDelayed.set(regs);
        this.regsPending = 0;
      }
    }

    /**
     * Writes the eight pixels of cycle `k` into the frame (docs/designs/vic-ii.md, section 15): the border's, or the
     * graphics sequencer's in standard text mode and in standard bitmap mode. Ported from drawBorder,
     * drawCanvasSlowPath, drawCanvasPixel and loadShiftRegister of VICIIDraw.cpp.
     */
    private draw(k: number): void {
      const regs = this.regs;
      const delayed = this.regsDelayed;
      const p = this.line * this.frameWidth + (k - 1) * PIXELS_PER_CYCLE;
      const q = p >> 2;
      const frame32 = this.frame32;
      const g = this.g2;
      if ((g & G_FRESH) === 0 || this.raster < WINDOW_FIRST_LINE || this.raster > WINDOW_LAST_LINE) {
        // The border is closed. A colour written in the cycle before shows from the second pixel.
        const border = (regs[REG_BORDER]! & COLOR_BITS) * WORD_OF_COLOR;
        frame32[q] = (border & 0xffffff00) | (delayed[REG_BORDER]! & COLOR_BITS);
        frame32[q + 1] = border;
        this.srData = 0; // eight shifts under the border empty the register
        return;
      }
      const xscroll = delayed[REG_CTRL2]! & CTRL2_XSCROLL;
      if (xscroll === 0 && this.regsPending === 0) {
        const data = g & G_DATA;
        const char = (g >> G_CHAR_SHIFT) & 0xff;
        const color = (g >> G_COLOR_SHIFT) & COLOR_BITS;
        this.srChar = char;
        this.srColor = color;
        this.srData = 0;
        let one = color;
        let zero = regs[REG_BACKGROUND0]! & COLOR_BITS;
        if ((regs[REG_CTRL1]! & CTRL1_BMM) !== 0) {
          one = char >> 4;
          zero = char & COLOR_BITS;
        }
        const base = zero * WORD_OF_COLOR;
        const flip = (one ^ zero) * WORD_OF_COLOR;
        frame32[q] = base ^ (flip & NIBBLE_MASKS[data >> 4]!);
        frame32[q + 1] = base ^ (flip & NIBBLE_MASKS[data & 0x0f]!);
        return;
      }
      const frame = this.frame;
      let ctrl1 = delayed[REG_CTRL1]!;
      let background = delayed[REG_BACKGROUND0]! & COLOR_BITS;
      let data = this.srData;
      for (let i = 0; i < PIXELS_PER_CYCLE; i++) {
        if (i === xscroll) {
          data = g & G_DATA;
          this.srChar = (g >> G_CHAR_SHIFT) & 0xff;
          this.srColor = (g >> G_COLOR_SHIFT) & COLOR_BITS;
        }
        // A write of the cycle before: a colour shows from the second pixel, the bits it set in $D011 from the fifth
        // and the bits it cleared from the seventh.
        if (i === 1) background = regs[REG_BACKGROUND0]! & COLOR_BITS;
        else if (i === 4) ctrl1 |= regs[REG_CTRL1]!;
        else if (i === 6) ctrl1 = regs[REG_CTRL1]!;
        const one = (data & 0x80) !== 0;
        if ((ctrl1 & CTRL1_BMM) !== 0) frame[p + i] = one ? this.srChar >> 4 : this.srChar & COLOR_BITS;
        else frame[p + i] = one ? this.srColor : background;
        data = (data << 1) & 0xff;
      }
      this.srData = data;
    }
  ```

  After

  ```ts
          this.regs[REG_CTRL1] = v;
  ```

  add

  ```ts
          this.regsPending = 1;
  ```

  Replace

  ```ts
          if (r < REG_UNUSED_FIRST) this.regs[r] = v;
  ```

  with

  ```ts
          if (r < REG_UNUSED_FIRST) {
            this.regs[r] = v;
            this.regsPending = 1;
          }
  ```

  After

  ```ts
      this.u8[VIC_DISPLAY_STATE] = this.displayState;
  ```

  add

  ```ts
      this.u8[VIC_REGS_PENDING] = this.regsPending;
      this.u8[VIC_SR_DATA] = this.srData;
      this.u8[VIC_SR_CHAR] = this.srChar;
      this.u8[VIC_SR_COLOR] = this.srColor;
      this.u8[VIC_G1] = this.g1 & 0xff;
      this.u8[VIC_G1 + 1] = (this.g1 >> 8) & 0xff;
      this.u8[VIC_G1 + 2] = this.g1 >> 16;
      this.u8[VIC_G2] = this.g2 & 0xff;
      this.u8[VIC_G2 + 1] = (this.g2 >> 8) & 0xff;
      this.u8[VIC_G2 + 2] = this.g2 >> 16;
  ```

  After

  ```ts
      this.displayState = this.u8[VIC_DISPLAY_STATE]! & DISPLAY_STATE_MASK;
  ```

  add

  ```ts
      this.regsPending = this.u8[VIC_REGS_PENDING]! & 1;
      this.srData = this.u8[VIC_SR_DATA]!;
      this.srChar = this.u8[VIC_SR_CHAR]!;
      this.srColor = this.u8[VIC_SR_COLOR]! & COLOR_BITS;
      this.g1 = (this.u8[VIC_G1]! | (this.u8[VIC_G1 + 1]! << 8) | (this.u8[VIC_G1 + 2]! << 16)) & G_MASK;
      this.g2 = (this.u8[VIC_G2]! | (this.u8[VIC_G2 + 1]! << 8) | (this.u8[VIC_G2 + 2]! << 16)) & G_MASK;
  ```

  Create `test/vic/vic-pixels.test.ts` with:

  ```ts
  // Copyright © NCode Group
  // SPDX-License-Identifier: GPL-3.0-or-later

  // The VIC-II's pixels on the 6569: where the frame holds each pixel, standard text mode and standard bitmap mode, the
  // closed border, and when a register write shows (docs/designs/vic-ii.md, section 15).

  import { describe, expect, it } from 'vitest';
  import { VIC_G1, VIC_REGS_PENDING, VIC_SR_COLOR } from '../../packages/core/src/state/layout.ts';
  import { byteAt, colorAt, createVic, runTo, type VicRig } from './helpers.ts';

  const WIDTH = 504; // 63 cycles of 8 pixels
  const HEIGHT = 312;
  // The display window with RSEL and CSEL set: lines 51 to 250 and X coordinates 24 to 343 (Bauer 3.4). The frame holds
  // X coordinate 0 in column 112, so the window starts in column 136.
  const FIRST_LINE = 51;
  const FIRST_COLUMN = 136;
  const WINDOW_WIDTH = 320;
  const WINDOW_HEIGHT = 200;
  const BORDER = 14;
  const BACKGROUND = 6;
  const TEXT = 0x1b; // $D011: DEN, RSEL, YSCROLL 3
  const BITMAP = 0x3b; // the same with BMM
  // The cycle the timing tests write in, and the first column of the cycle after it.
  const WRITE_CYCLE = 30;
  const NEXT_COLUMN = WRITE_CYCLE * 8;

  type Pixel = (row: number, x: number) => number;

  /**
   * A VIC-II that has drawn two frames, so no pixel is from before the registers were written: the video matrix at
   * `$0400`, 40 columns, and `d011`, `d018` and `d016` as given.
   */
  function drawn(d011: number, d018: number, d016 = 0x08): VicRig {
    const rig = createVic();
    rig.vic.write(0x18, d018);
    rig.vic.write(0x11, d011);
    rig.vic.write(0x16, d016);
    rig.vic.write(0x20, BORDER);
    rig.vic.write(0x21, BACKGROUND);
    runTo(rig.vic, HEIGHT - 1, 63);
    runTo(rig.vic, HEIGHT - 1, 63);
    return rig;
  }

  /** A pixel of standard text mode: the character generator at `$1000`, the bit's colour from the colour line. */
  function textPixel(vc: number, rc: number, bit: number, background = BACKGROUND): number {
    const data = byteAt(0x1000 | (byteAt(0x0400 | vc) << 3) | rc);
    return (data & (0x80 >> bit)) !== 0 ? colorAt(vc) : background;
  }

  /** A pixel of standard bitmap mode: the bitmap at `$2000`, both colours from the video matrix byte. */
  function bitmapPixel(vc: number, rc: number, bit: number): number {
    const data = byteAt(0x2000 | (vc << 3) | rc);
    const char = byteAt(0x0400 | vc);
    return (data & (0x80 >> bit)) !== 0 ? char >> 4 : char & 0x0f;
  }

  const textScreen: Pixel = (row, x) => textPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);
  const bitmapScreen: Pixel = (row, x) => bitmapPixel(40 * (row >> 3) + (x >> 3), row & 7, x & 7);

  /** One hexadecimal digit per pixel of `count` pixels of a frame line, from `column`. */
  function digits(frame: Uint8Array, line: number, column: number, count: number): string {
    let text = '';
    for (let i = 0; i < count; i++) text += frame[line * WIDTH + column + i]!.toString(16);
    return text;
  }

  /** The display window's lines `from` to `to`, a string of digits each. */
  function windowLines(frame: Uint8Array, from = 0, to = WINDOW_HEIGHT - 1): string[] {
    const lines: string[] = [];
    for (let row = from; row <= to; row++) lines.push(digits(frame, FIRST_LINE + row, FIRST_COLUMN, WINDOW_WIDTH));
    return lines;
  }

  /** The same lines as `pixel` gives them. */
  function expectedLines(pixel: Pixel, from = 0, to = WINDOW_HEIGHT - 1): string[] {
    const lines: string[] = [];
    for (let row = from; row <= to; row++) {
      let text = '';
      for (let x = 0; x < WINDOW_WIDTH; x++) text += pixel(row, x).toString(16);
      lines.push(text);
    }
    return lines;
  }

  describe('Vic pixels', () => {
    it('has a frame of 504 by 312 pixels', () => {
      const { vic } = createVic();
      expect([vic.frameWidth, vic.frameHeight, vic.frame.length]).toEqual([WIDTH, HEIGHT, WIDTH * HEIGHT]);
    });

    it('draws the 40 by 25 characters of standard text mode in the display window (Bauer 3.7.3.1)', () => {
      const { vic } = drawn(TEXT, 0x14);
      expect(windowLines(vic.frame)).toEqual(expectedLines(textScreen));
    });

    it('draws the 320 by 200 pixels of standard bitmap mode in the display window (Bauer 3.7.3.3)', () => {
      const { vic } = drawn(BITMAP, 0x18);
      expect(windowLines(vic.frame)).toEqual(expectedLines(bitmapScreen));
    });

    it('draws the border colour in every pixel outside the display window', () => {
      const { vic } = drawn(TEXT, 0x14);
      const inside = (line: number, column: number): boolean =>
        line >= FIRST_LINE &&
        line < FIRST_LINE + WINDOW_HEIGHT &&
        column >= FIRST_COLUMN &&
        column < FIRST_COLUMN + WINDOW_WIDTH;
      let others = 0;
      for (let line = 0; line < HEIGHT; line++) {
        for (let column = 0; column < WIDTH; column++) {
          if (!inside(line, column) && vic.frame[line * WIDTH + column] !== BORDER) others++;
        }
      }
      expect(others).toBe(0);
    });

    it('delays the characters by XSCROLL pixels and fills the gap with the background (Bauer 3.7.3)', () => {
      const { vic } = drawn(TEXT, 0x14, 0x0b);
      const shifted: Pixel = (row, x) => (x < 3 ? BACKGROUND : textScreen(row, x - 3));
      expect(windowLines(vic.frame)).toEqual(expectedLines(shifted));
    });

    it('draws the byte at $3FFF in black on the background in idle state (Bauer 3.7.3.9)', () => {
      // YSCROLL 7 puts the first bad line at line 55, so the window's first four lines are drawn in idle state.
      const { vic } = drawn(0x1f, 0x14);
      const idle: Pixel = (_row, x) => ((byteAt(0x3fff) & (0x80 >> (x & 7))) !== 0 ? 0 : BACKGROUND);
      expect(windowLines(vic.frame, 0, 3)).toEqual(expectedLines(idle, 0, 3));
    });

    it('shows a background colour from the second pixel of the cycle after its write', () => {
      const { vic } = drawn(TEXT, 0x14);
      const line = 100;
      runTo(vic, line, WRITE_CYCLE);
      vic.write(0x21, 2);
      runTo(vic, line, 63);
      const row = line - FIRST_LINE;
      const split: Pixel = (r, x) =>
        textPixel(40 * (r >> 3) + (x >> 3), r & 7, x & 7, FIRST_COLUMN + x <= NEXT_COLUMN ? BACKGROUND : 2);
      expect(windowLines(vic.frame, row, row)).toEqual(expectedLines(split, row, row));
    });

    it('shows a border colour from the second pixel of the cycle after its write', () => {
      const { vic } = drawn(TEXT, 0x14);
      const line = 20;
      runTo(vic, line, WRITE_CYCLE);
      vic.write(0x20, 2);
      runTo(vic, line, 63);
      expect(digits(vic.frame, line, 0, WIDTH)).toBe('e'.repeat(NEXT_COLUMN + 1) + '2'.repeat(WIDTH - NEXT_COLUMN - 1));
    });

    it('draws bitmap mode from the fifth pixel of the cycle after a write that sets BMM', () => {
      const { vic } = drawn(TEXT, 0x14);
      const line = 100;
      runTo(vic, line, WRITE_CYCLE);
      vic.write(0x11, BITMAP);
      runTo(vic, line, WRITE_CYCLE + 1);
      const vc = 40 * ((line - FIRST_LINE) >> 3) + ((NEXT_COLUMN - FIRST_COLUMN) >> 3);
      const rc = (line - FIRST_LINE) & 7;
      const char = byteAt(0x0400 | vc);
      const data = byteAt(0x1000 | (char << 3) | rc);
      let want = '';
      for (let i = 0; i < 8; i++) {
        const one = (data & (0x80 >> i)) !== 0;
        const text = one ? colorAt(vc) : BACKGROUND;
        const bitmap = one ? char >> 4 : char & 0x0f;
        want += (i < 4 ? text : bitmap).toString(16);
      }
      expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
    });

    it('draws text mode from the seventh pixel of the cycle after a write that clears BMM', () => {
      const { vic } = drawn(BITMAP, 0x18);
      const line = 100;
      runTo(vic, line, WRITE_CYCLE);
      vic.write(0x11, TEXT);
      runTo(vic, line, WRITE_CYCLE + 1);
      const vc = 40 * ((line - FIRST_LINE) >> 3) + ((NEXT_COLUMN - FIRST_COLUMN) >> 3);
      const rc = (line - FIRST_LINE) & 7;
      const char = byteAt(0x0400 | vc);
      const data = byteAt(0x2000 | (vc << 3) | rc);
      let want = '';
      for (let i = 0; i < 8; i++) {
        const one = (data & (0x80 >> i)) !== 0;
        const text = one ? colorAt(vc) : BACKGROUND;
        const bitmap = one ? char >> 4 : char & 0x0f;
        want += (i < 6 ? bitmap : text).toString(16);
      }
      expect(digits(vic.frame, line, NEXT_COLUMN, 8)).toBe(want);
    });

    it('reads the bitmap in the g-access of the cycle after a write that clears BMM, and the characters after it', () => {
      const { vic, memory } = drawn(BITMAP, 0x18);
      const line = 100;
      runTo(vic, line, WRITE_CYCLE);
      vic.write(0x11, TEXT);
      memory.addresses.length = 0;
      vic.cycle();
      vic.cycle();
      // The g-accesses start in cycle 16, so the one of the cycle after the write reads character 15 of the row. With
      // $D018 $18 the bitmap and the character generator are both at $2000.
      const vc = 40 * ((line - FIRST_LINE) >> 3) + (WRITE_CYCLE + 1 - 16);
      const rc = (line - FIRST_LINE) & 7;
      expect(memory.addresses).toEqual([0x2000 | (vc << 3) | rc, 0x2000 | (byteAt(0x0400 | (vc + 1)) << 3) | rc]);
    });

    it('adopts the pixel pipeline in the middle of a line', () => {
      const a = drawn(TEXT, 0x14, 0x0b);
      const line = 100;
      runTo(a.vic, line, WRITE_CYCLE);
      a.vic.write(0x21, 2);
      a.vic.flush();
      const b = createVic();
      new Uint8Array(b.vic.block).set(new Uint8Array(a.vic.block));
      b.vic.adopt();
      runTo(a.vic, line, 63);
      runTo(b.vic, line, 63);
      const rest = WIDTH - NEXT_COLUMN;
      expect(digits(b.vic.frame, line, NEXT_COLUMN, rest)).toBe(digits(a.vic.frame, line, NEXT_COLUMN, rest));
    });

    it('masks the fields of the pixel pipeline it adopts', () => {
      const { vic } = createVic();
      vic.flush();
      const view = new DataView(vic.block);
      view.setUint8(VIC_REGS_PENDING, 0xfe);
      view.setUint8(VIC_SR_COLOR, 0xf5);
      view.setUint8(VIC_G1 + 2, 0xff);
      vic.adopt();
      expect([vic.regsPending, vic.srColor, vic.g1]).toEqual([0, 5, 0x1f0000]);
    });

    it('clears the frame and the pixel pipeline at power-on', () => {
      const { vic } = drawn(TEXT, 0x14, 0x0b);
      runTo(vic, 100, WRITE_CYCLE);
      vic.powerOn();
      expect([vic.regsPending, vic.srData, vic.srChar, vic.srColor, vic.g1, vic.g2]).toEqual([0, 0, 0, 0, 0, 0]);
      expect(vic.frame.every((pixel) => pixel === 0)).toBe(true);
    });
  });
  ```
- Pattern: `cycle()`, `flush()` and `adopt()` of `vic.ts`; `test/vic/vic-display.test.ts`.
- Done when: `pnpm exec vitest run test/vic test/core; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm run build; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm run lint; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm trace:compare test/trace/c64-vic-raster-irq.start.json --require-oracle; exit $LASTEXITCODE`

### [ ] 6. Compare two screens with golden frames
- Files: test/vic/vic-frames.test.ts, test/vic/golden/open-roms-start.frame.txt, test/vic/golden/bitmap.frame.txt
- Change: Create `test/vic/vic-frames.test.ts` with the text below. Then run the Done-when command: the test writes the two golden frames, which this step commits as they are.

  ```ts
  // Copyright © NCode Group
  // SPDX-License-Identifier: GPL-3.0-or-later

  // Whole frames of the machine against golden frames (docs/designs/vic-ii.md, section 15): the Open ROMs' start
  // screen in standard text mode, and a bitmap screen on a machine whose KERNAL is one jump to itself. Each screen is
  // also compared with its memory drawn by the mode's rule, which holds whoever wrote the golden frame.

  import { fileURLToPath } from 'node:url';
  import { describe, expect, it } from 'vitest';
  import type { C64Machine, RomSet } from '../../packages/core/src/index.ts';
  // @ts-expect-error the tools are plain JavaScript modules without type declarations
  import { readOpenRoms } from '../../tools/roms.mjs';
  import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
  import { bootToReady, machineOn, runFrames } from '../machine-helpers.ts';
  import { OPEN_ROMS_FETCHED } from '../roms.ts';

  const TIMEOUT = 60_000;
  const GOLDEN = fileURLToPath(new URL('./golden/', import.meta.url));
  // The display window with RSEL and CSEL set: lines 51 to 250, and X coordinates 24 to 343 (Bauer 3.4), which the
  // frame holds from column 136 (docs/designs/vic-ii.md, section 15).
  const FIRST_LINE = 51;
  const FIRST_COLUMN = 136;
  const COLUMNS = 40;
  const ROWS = 25;
  const SCREEN = 0x0400;
  const BITMAP = 0x2000;

  /**
   * A frame as the golden frames hold it: a header line, then one line per raster line, each a list of runs
   * `<index>*<count>` with the palette index as one hexadecimal digit.
   */
  function frameText(m: C64Machine): string {
    const { frame, frameWidth, frameHeight } = m.vic;
    const lines = [`#ncode-c64-frame ${frameWidth} ${frameHeight}`];
    for (let y = 0; y < frameHeight; y++) {
      const runs: string[] = [];
      let x = 0;
      while (x < frameWidth) {
        const index = frame[y * frameWidth + x]!;
        let end = x + 1;
        while (end < frameWidth && frame[y * frameWidth + end] === index) end++;
        runs.push(`${index.toString(16)}*${end - x}`);
        x = end;
      }
      lines.push(runs.join(' '));
    }
    return `${lines.join('\n')}\n`;
  }

  /** A frame's display window, one string of hexadecimal digits per line. */
  function windowLines(m: C64Machine): string[] {
    const { frame, frameWidth } = m.vic;
    const lines: string[] = [];
    for (let y = 0; y < ROWS * 8; y++) {
      let text = '';
      for (let x = 0; x < COLUMNS * 8; x++) {
        text += frame[(FIRST_LINE + y) * frameWidth + FIRST_COLUMN + x]!.toString(16);
      }
      lines.push(text);
    }
    return lines;
  }

  /** The window as `pixel` gives each bit of each character cell. */
  function drawnBy(pixel: (cell: number, y: number, bit: number) => number): string[] {
    const lines: string[] = [];
    for (let y = 0; y < ROWS * 8; y++) {
      let text = '';
      for (let x = 0; x < COLUMNS * 8; x++) text += pixel(COLUMNS * (y >> 3) + (x >> 3), y & 7, x & 7).toString(16);
      lines.push(text);
    }
    return lines;
  }

  /** The Open ROMs at their start screen, two frames after `READY.` is in screen memory. */
  function startScreen(): C64Machine {
    const m = machineOn(readOpenRoms());
    bootToReady(m);
    runFrames(m, 2);
    return m;
  }

  /** A KERNAL that is one jump to itself at the reset vector's address, and empty BASIC and character images. */
  function idleRoms(): RomSet {
    const kernal = new Uint8Array(0x2000);
    kernal.set([0x4c, 0x00, 0xe0], 0); // $E000: JMP $E000
    kernal.set([0x00, 0xe0], 0x1ffc); // the reset vector, $FFFC
    return { basic: new Uint8Array(0x2000), kernal, chargen: new Uint8Array(0x1000) };
  }

  /** A machine that has drawn two frames of a bitmap at `$2000` with its colours in the video matrix at `$0400`. */
  function bitmapScreen(): C64Machine {
    const m = machineOn(idleRoms());
    for (let cell = 0; cell < COLUMNS * ROWS; cell++) {
      const row = Math.floor(cell / COLUMNS);
      const column = cell % COLUMNS;
      m.bus.ram[SCREEN + cell] = (((column % 15) + 1) << 4) | (row % 16);
      for (let y = 0; y < 8; y++)
        m.bus.ram[BITMAP + cell * 8 + y] = [0xf0, 0x0f, 0xff, 0x3c, 0x81][(column + row + y) % 5]!;
    }
    m.vic.write(0x11, 0x3b); // DEN, BMM, RSEL, YSCROLL 3
    m.vic.write(0x16, 0x08); // CSEL, XSCROLL 0
    m.vic.write(0x18, 0x18); // the video matrix at $0400, the bitmap at $2000
    m.vic.write(0x20, 14);
    runFrames(m, 2);
    return m;
  }

  describe('the frame of a text screen', () => {
    const skip = !OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA;

    it.skipIf(skip)(
      "draws the Open ROMs' start screen as screen memory and the character ROM give it",
      { timeout: TIMEOUT },
      () => {
        const m = startScreen();
        const base = (m.vic.read(0x18) & 0x0e) << 10;
        const background = m.vic.read(0x21) & 0x0f;
        const want = drawnBy((cell, y, bit) => {
          const data = m.bus.vicRead(base | (m.bus.ram[SCREEN + cell]! << 3) | y);
          return (data & (0x80 >> bit)) !== 0 ? m.bus.colorRam[cell]! & 0x0f : background;
        });
        expect(windowLines(m)).toEqual(want);
      },
    );

    it.skipIf(skip)("draws the golden frame of the Open ROMs' start screen", { timeout: TIMEOUT }, async () => {
      const m = startScreen();
      await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}open-roms-start.frame.txt`);
    });
  });

  describe('the frame of a bitmap screen', () => {
    it('draws a bitmap as its bytes and the video matrix give it', () => {
      const m = bitmapScreen();
      const want = drawnBy((cell, y, bit) => {
        const colors = m.bus.ram[SCREEN + cell]!;
        return (m.bus.ram[BITMAP + cell * 8 + y]! & (0x80 >> bit)) !== 0 ? colors >> 4 : colors & 0x0f;
      });
      expect(windowLines(m)).toEqual(want);
    });

    it('draws the golden frame of the bitmap screen', async () => {
      const m = bitmapScreen();
      await expect(frameText(m)).toMatchFileSnapshot(`${GOLDEN}bitmap.frame.txt`);
    });
  });
  ```
- Pattern: `test/headless/c64-start-states.test.ts` for the skip on missing ROMs; `test/core/boot.test.ts` for `bootToReady`.
- Done when: `$ErrorActionPreference = 'Stop'; pnpm exec vitest run test/vic/vic-frames.test.ts --reporter=json --outputFile=.cache/vic-frames.json; $r = Get-Content -Raw .cache/vic-frames.json | ConvertFrom-Json; $a = (Get-FileHash test/vic/golden/open-roms-start.frame.txt -Algorithm SHA256).Hash; $b = (Get-FileHash test/vic/golden/bitmap.frame.txt -Algorithm SHA256).Hash; pnpm run build; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm run lint; if ($LASTEXITCODE -eq 0 -and $r.numPassedTests -eq 4 -and $r.numFailedTests -eq 0 -and $a -eq '8234f819c3ae584bc851b2b32c954e69caa07fb3bfb09dccd1f8568cc88ddbae' -and $b -eq '18c18320aca468968f93a4902c2c59159677fd03e4632167696262e422f58f59') { exit 0 } else { exit 1 }`

### [ ] 7. Add the changelog entry
- Files: changelog.d/20261212-vic-graphics-kickoff.md
- Change: Create the file with exactly:

  ```markdown
  ### Added

  - The VIC-II's pixels on the 6569, in the class `Vic` of the core package: a frame of palette indexes, 504 by 312, that each cycle's step writes eight pixels of, in standard text mode and standard bitmap mode with XSCROLL, the idle state's graphics, and the border colour outside a fixed window of 40 columns and 25 rows. A write to a colour register or to a mode bit of `$D011` shows at the pixel the chip changes at: a colour from the second pixel of the next cycle's eight, a mode bit set from the fifth and one cleared from the seventh. The g-access reads the bitmap's address in the cycle after a write that clears BMM. The drawing is ported from VirtualC64 v6.2, [docs/designs/vic-ii.md](docs/designs/vic-ii.md), section 15, is its design, and tests compare the Open ROMs' start screen and a bitmap screen with golden frames. ([#151](https://github.com/NCodeGroup/c64/issues/151))
  ```
- Pattern: `changelog.d/20261208-issue-60.md`.
- Done when: `$ErrorActionPreference = 'Stop'; $t = Get-Content -Raw changelog.d/20261212-vic-graphics-kickoff.md; if (-not ($t.StartsWith('### Added') -and $t.Contains('issues/151'))) { exit 1 }; node .template/check-markdown.mjs; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm run lint; if ($LASTEXITCODE -ne 0) { exit 1 }; pnpm run test; exit $LASTEXITCODE`

## Review checklist
- `vic.ts` names every offset, register, mask and width through a constant; the only bare numbers in `draw()` are the pixel positions 1, 4 and 6 of the oracle's `drawCanvasSlowPath`, each explained by the comment above them.
- The whole-character path and the loop of eight pixels give the same pixels: the tests of XSCROLL 0 and XSCROLL 3 both compare whole lines.
- `flush()` writes and `adopt()` reads every new field, and `docs/designs/vic-ii.md`, section 3, lists each at the offset `layout.ts` gives it.
- Each test asserts one behaviour and the values it names; none stands a size or a non-empty check for a value.
- The design's hardware claims each name Bauer or the oracle's summary; nothing in it reads as open that this plan settled (section 11, Q6, Q11).
- The golden frames are the ones the tests wrote; their SHA-256 are step 6's.
- CI's `Oracle (ubuntu-latest)` and `Oracle (windows-latest)` jobs pass: the g-access's BMM is the one trace-visible change.
- The `Benchmark` check's result is reported with its figures; see the decision on the gate.

## Follow-ups
- Decide how the benchmark gate treats the VIC-II's pixel output: `tools/bench-gate.mjs` fails a pull request whose average frame time is more than 10% above its base (ADR-1023, item 5), and drawing eight pixels in every cycle costs more than that in `Vic.draw` of `packages/core/src/vic/vic.ts`; the choices are a decision record that lets a story which adds a chip's output land above the threshold with its figures recorded, or a faster drawing path, such as one that draws a whole line at its end when no register was written during it. A person decides which, and [#157](https://github.com/NCodeGroup/c64/issues/157) tracks it.
