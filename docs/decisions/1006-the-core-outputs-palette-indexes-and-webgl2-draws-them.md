# 1006. The core outputs palette indexes, and WebGL2 draws them

- **Status:** Accepted (amended by 1020)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The VIC-II produces one of sixteen colours per pixel, eight pixels per cycle, on every cycle of every line, borders
included ([vic-ii-bauer.md](../references/vic-ii-bauer.md)). Which RGB value a colour has depends on the palette the
user picks and on the television being imitated, neither of which is the chip's behaviour. Tests compare frames with
reference screenshots, which VICE takes with the Pepto palette
([vice-testprogs.md](../references/vice-testprogs.md)). The terms under which the Colodore and Pepto values may be
reused are stated nowhere ([palettes.md](../references/palettes.md)).

## Decision

1. **In the core:** the VIC-II writes one palette index, a `Uint8` from 0 to 15, per pixel of the whole raster:
   504 × 312 on PAL, 520 × 263 on NTSC and 512 × 262 on old NTSC, which is cycles per line times 8 by lines per frame
   ([clocks-and-video-standards.md](../references/clocks-and-video-standards.md)). Columns follow the cycles of the
   line from cycle 1. The core knows no RGB value.
2. **Between threads:** frames pass through a lock-free triple buffer in shared memory, or as transferred buffers on
   the fallback, so the presenter always gets the newest complete frame and neither side waits
   ([the design](../designs/emulator-design.md), sections 4.2 and 4.6).
3. **On the main thread:** each `requestAnimationFrame` copies the newest frame out of shared memory, uploads it as
   an `R8` texture, and a WebGL2 pipeline looks the colours up in a palette texture, crops to the visible window,
   corrects the pixel aspect ratio and draws the TV look: scanlines, shadow mask, curvature, bloom and, as an option,
   PAL blending between lines. The canvas is created with `desynchronized: true`.
4. **Display rates:** a display of any refresh rate shows the newest frame. Frames are never interpolated; blending
   two frames is a later option.
5. **Palettes are data** in `packages/web/src/lookups/`, sixteen RGB triples each, with the source of each named:
   Colodore by default, Pepto for comparing with VICE's reference screenshots. The values are the ones
   [palettes.md](../references/palettes.md) lists, credited in `NOTICE.md` as facts about the chip's output. Their terms
   being unstated, Marcin decides before E3's first page ships whether they stay as copied values or are computed by the
   project's own code from the published model.
6. **Tests compare index frames,** mapped through the Pepto palette where a reference screenshot is the expectation.
   Shader output is never a test's expectation.

## Options considered

- **RGBA from the core.** Rejected: four times the memory traffic per frame, and the palette and the TV look would be
  the core's concern.
- **Only the visible window from the core.** Rejected: border tricks and the tests' screenshots need defined
  positions, and the crop differs by model; cropping is one rectangle in the presenter.
- **Canvas 2D with `putImageData`.** Rejected: a colour conversion on the main thread per frame and no shader.
- **WebGPU.** Rejected: not in every target browser.
- **Indexes, a triple buffer and WebGL2 (chosen).**

## Consequences

- A palette change, the TV look and the aspect ratio never touch the machine or a snapshot.
- A frame is at most 162,240 bytes; the presenter copies it once per display frame.
- A VIC-II model whose picture differs only in colour, such as a first-revision chip's five luma levels
  ([vic-ii-models.md](../references/vic-ii-models.md)), is a palette, not a core change.
- The visible window, the pixel aspect ratios and the palettes are lookups with their own sources, not constants in
  shader code.

## References

- [The original brief](../designs/emulator-prompt.md), decision 7.
- [The design](../designs/emulator-design.md), sections 4.2 and 8.
