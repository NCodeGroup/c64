# 1036. The oracle comparison compares the last whole frame of a run

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Marcin Polewski
- **Amends:** 1014

## Context

[ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) compares the two emulators
through a trace of bus accesses and registers and has "pixels by screenshot from E3" (item 5), without saying whose
screenshot, of which frame, or in what form. The trace of scope `c64` has no pixel column, so a start state that opens
the border, such as `c64-vic-side-border`, proves the cycle of the write and nothing of what the border then shows.

At its pin the oracle's VIC-II draws each frame into a texture of RGBA texels, each one of the 16 colours
`VICII::getColor()` returns, in lines 16 to 299 and columns 104 to 487 only. The last finished frame's texture is behind
the private `getStableBuffer()`; `VideoPort::getTexture()`, the public way, returns it only on a powered-on emulator,
whose thread the runner does not use ([virtualc64-vicii.md](../references/virtualc64-vicii.md), "The frame's texture").

## Decision

1. **Pixels are compared as a frame file, apart from the trace.** In scope `c64` each runner takes `--frame <frame
   file>` and writes one frame as text: a header `#ncode-c64-frame <width> <height> <first line> <first column>`, then
   one line of runs `<palette index>*<count>` per row.
2. **The frame is the last whole frame of the run,** as it stands after the last cycle of the last frame that ends at or
   before `stop.cycles`, in the window the oracle draws: 384 by 284 pixels from line 16 and column 104. A start state
   names nothing new, and `--frame` refuses a run that ends before its first frame is complete.
3. **The oracle's runner reads the texture through a third patch,** `0003-stable-frame.patch`, a public accessor that
   returns `getStableBuffer()` and changes no behaviour. The runner maps each texel to its index through `getColor()`
   and writes `?` for a texel that is none of the 16 colours, which no reader accepts.
4. **`pnpm trace:compare <file.start.json> --frame`** compares the two frames pixel by pixel once the traces are equal,
   prints the first pixel that differs with both colours, and exits 1 on a difference.
5. **No skip masks a pixel.** `tools/oracle/skips.json` masks columns of the trace only: a frame that differs fails the
   comparison until the chip is fixed, or a later record decides how a pixel the oracle gets wrong is masked.
6. **CI's Oracle jobs compare the frame** of every start state of scope `c64` whose run holds a whole frame, and a step
   that changes what the VIC-II draws runs the comparison with `--frame` on a start state that shows the change.

## Options considered

- **PNG screenshots.** Rejected: both sides hold palette indexes, or colours that map back to them
  ([ADR-1006](1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md)), and a text file of runs needs no encoder
  and shows a differing row as it is.
- **A pixel column in the trace.** Rejected: eight pixels a cycle multiply the trace's size, and two emulators need not
  draw a pixel in the same cycle to draw the same frame.
- **No patch.** Rejected: `VideoPort::getTexture()` gives no frame without the emulator's thread, and redefining
  `private` in the runner hides what a patch of three lines states.
- **The frame as it stands at the stop.** Rejected: it mixes two frames, and the oracle's finished texture holds whole
  frames only.
- **The last whole frame as a frame file, read through a patch that changes no behaviour (chosen).**

## Consequences

- A start state proves its pixels in the oracle's window, an opened border's included; the pixels outside it stay with
  the unit tests and the golden frames.
- A new patch changes the key of CI's oracle cache, so the first run with it builds VirtualC64 whole.

## References

- [The design](../designs/emulator-design.md), section 11.5.
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
