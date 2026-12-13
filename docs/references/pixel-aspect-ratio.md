# The pixel aspect ratio of the VIC-II's picture

Retrieved 2026-12-13 with `curl` from `raw.githubusercontent.com`.

## Sources

- VICE `vice/src/viciisc/vicii.c` at tag 3.10.0, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`, of
  <https://github.com/VICE-Team/svn-mirror>: 736 lines, SHA-256
  `e61451296c0084b8506bf808a1fcac6109fca81bc3c126fa75f68231ad7c09ba`.
- VICE `vice/src/arch/gtk3/opengl_renderer.c` at the same commit, SHA-256
  `1feb8e33b9c6946d6c0325c515fcd071b246c8eced115cc593da5d15397c1253`.
- The page `vicii.c` names as its basis, <http://codebase64.com/doku.php?id=base:pixel_aspect_ratio>. On 2026-12-13 it
  answers "This page does not exist anymore", and the export of its one old revision listed, `rev=1429238001`, returns
  the same page.

## Licence

Both files say "either version 2 of the License, or (at your option) any later version" in their headers, lines 11 to
14 of `vicii.c` and 13 to 15 of `opengl_renderer.c`. The four numbers are copied as facts about VICE's output, and no
code is copied.

## What the emulator uses it for

The presenter's letterbox. The picture's shown width is its width in pixels times the ratio, for its height in pixels.

## Facts

- `vicii.c`, lines 135 to 155: the comment "return pixel aspect ratio for current video mode / based on
  http://codebase64.com/doku.php?id=base:pixel_aspect_ratio", then `vicii_get_pixel_aspect()`, which returns, by the
  resource `MachineVideoStandard`, this table:

  | Video standard | Returned |
  | --- | --- |
  | `MACHINE_SYNC_PAL` | `0.93650794f` |
  | `MACHINE_SYNC_PALN` | `0.90769231f` |
  | `MACHINE_SYNC_NTSC` | `0.75000000f` |
  | `MACHINE_SYNC_NTSCOLD` | `0.76171875f` |

  Any other standard returns `1.0f`.
- `vicii.c`, line 195, in `vicii_set_geometry()`: `vicii.raster.geometry->pixel_aspect_ratio =
  vicii_get_pixel_aspect();`.
- `opengl_renderer.c`, lines 794 to 808: `emulated_aspect = (float)context->current_frame_width /
  (float)context->current_frame_height;`. Then, in the "true" aspect mode, `emulated_aspect *=
  context->pixel_aspect_ratio;`. The picture is scaled down in X when `emulated_aspect` is less than the viewport's
  width over its height, and in Y otherwise. So the ratio is a pixel's width over its height.
- Which chip runs which standard in VICE: the 6569 PAL, the 6567R8 NTSC and the 6567R56A NTSCOLD
  ([vice-testprogs.md](vice-testprogs.md), "Reference screenshots").
- The values rest on VICE alone: the page it cites is gone, so no second source was read. UNCONFIRMED against a source
  that derives them.
