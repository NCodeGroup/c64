# VIC-II palettes (Colodore, Pepto, VICE)

Retrieved 2026-12-06 (WebFetch + `gh api`).

## Sources

- Colodore app: https://www.colodore.com/ (page text only; shows no RGB table).
- Pepto's article with the maths: https://www.pepto.de/projects/colorvic/ (the URL in the task, `.../projects/colorvariations/`, returned HTTP 404).
- RGB values below are read from VICE's palette files (`.vpl`), which state their derivation: https://github.com/VICE-Team/svn-mirror/tree/main/vice/data/C64 (`colodore.vpl`, `pepto-pal.vpl`, `pepto-ntsc.vpl`, `vice.vpl`, `pepto-palold.vpl`, also `c64hq.vpl`, `c64s.vpl`, `ccs64.vpl`, `cjam.vpl`, `community-colors.vpl`, `deekay.vpl`, `frodo.vpl`, `godot.vpl`, `lemon64.vpl`, `pc64.vpl`, `pixcen.vpl`, `ptoing.vpl`, `rgb.vpl`, `the64.vpl`, `palette_6569R1_v1r.vpl`, `palette_6569R5_v1r.vpl`, `palette_8565R2_v1r.vpl`, ...).

## Pin

`VICE-Team/svn-mirror` branch `main`; `vice/data/C64/colodore.vpl` last changed in commit `120a9957e260908e6ccf046e0802396e6cec32da`. The repository head when read was `72b2ec50a890083ab94f228015bf18904d01298d` (2026-12-06). The data files are read as of the head; per-file pins for the other `.vpl` files are UNCONFIRMED, except `pepto-ntsc.vpl`, read again at VICE's tag 3.10.0, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`, on 2026-12-13: SHA-256 `10763039b2282e24f737c6ffae40c92e68407e13a5eda76acfd67612591d2365`, with the sixteen values of the Pepto (NTSC) column below.

## Licence and terms of reuse

- VICE data files: VICE is GPL (`COPYING` is "GNU GENERAL PUBLIC LICENSE Version 2, June 1991"; "or later" wording not checked: UNCONFIRMED). The `.vpl` files carry no separate licence header; the colour numbers are factual data, but the licence of those files is UNCONFIRMED.
- Colodore: the site says "you may download the palette in PNG format from the gear-menu on the upper-right and use it in pixel apps of your choice." No licence is stated; terms for embedding the values in an emulator are UNCONFIRMED.
- Pepto article: no licence or terms stated.

## What the emulator uses it for

The default display palette for the framebuffer (RGB output) and the palette used when comparing screenshots with VICE reference screenshots (those use the "pepto" PAL palette, see `vice-testprogs.md`).

## Colour index and name

0 black, 1 white, 2 red, 3 cyan, 4 purple, 5 green, 6 blue, 7 yellow, 8 orange, 9 brown, A light red, B dark grey, C medium grey, D light green, E light blue, F light grey (names as in the VICE files; the Pepto article uses "Lt. Red", "Dk. Grey", "Md. Grey").

## RGB values (hex RRGGBB), from VICE `.vpl` files

| idx | Colodore (PAL) | Pepto (PAL) | Pepto (NTSC) | VICE original |
|---|---|---|---|---|
| 0 black | 000000 | 000000 | 000000 | 000000 |
| 1 white | ffffff | ffffff | ffffff | fdfefc |
| 2 red | 96282e | 68372b | 67372b | be1a24 |
| 3 cyan | 5bd6ce | 70a4b2 | 70a3b1 | 30e6c6 |
| 4 purple | 9f2dad | 6f3d86 | 6f3d86 | b41ae2 |
| 5 green | 41b936 | 588d43 | 588c42 | 1fd21e |
| 6 blue | 2724c4 | 352879 | 342879 | 211bae |
| 7 yellow | eff347 | b8c76f | b7c66e | dff60a |
| 8 orange | 9f4815 | 6f4f25 | 6f4e25 | b84104 |
| 9 brown | 5e3500 | 433900 | 423800 | 6a3304 |
| A light red | da5f66 | 9a6759 | 996659 | fe4a57 |
| B dark grey | 474747 | 444444 | 434343 | 424540 |
| C medium grey | 787878 | 6c6c6c | 6b6b6b | 70746f |
| D light green | 91ff84 | 9ad284 | 9ad183 | 59fe59 |
| E light blue | 6864ff | 6c5eb5 | 6b5eb5 | 5f53fe |
| F light grey | aeaeae | 959595 | 959595 | a4a7a2 |

File headers (quoted): `colodore.vpl`: "VIC-II palette based on http://www.colodore.com/", NAME "Colodore (PAL)". `pepto-pal.vpl`: "this palette was calculated for PAL according to http://www.pepto.de/projects/colorvic/". `pepto-ntsc.vpl`: "calculated for NTSC according to ... using the FCC sanctioned decoder matrix - this is almost identical to the PAL palette!" (some values in that file are unpadded, e.g. `0 0 0`, `42 38 0`; read as 00,00,00 and 42,38,00). `vice.vpl`: NAME "original VICE palette". `pepto-palold.vpl`: "using the 5 lumas present in R1 chips" (values: red 58291d, cyan 91c6d5, purple 915ca8, green 588d43, blue 352879, yellow b8c76f, orange 916f43, brown 433900; remaining entries not extracted: UNCONFIRMED).

## The Pepto / Colodore model (from the colorvic article, via WebFetch summary; verify on the page before reusing the formulas)

The article's text states the Colodore results only as code and an image (`vic2.png`), which the fetch could not read, so the RGB table above is the authoritative numeric source.

- Luma levels by index, "most common" (mc) and first-revision (fr) VIC-II: black 0/0, white 32/32, red 10/8, cyan 20/24, purple 12/16, green 16/16, blue 8/8, yellow 24/24, orange 12/16, brown 8/8, light red 16/16, dark grey 10/8, medium grey 15/16, light green 24/24, light blue 15/16, light grey 20/24.
- Hue: 16 sectors of 22.5 degrees, angle = 11.25 + sector x 22.5 degrees. Sectors: purple 2; red and light red 4; orange 5; brown 6; yellow 7; green and light green 10 (2 + 8); cyan 12 (4 + 8); blue and light blue 15 (7 + 8). The greys have no hue.
- Defaults: brightness 50, contrast 100, saturation 50; screen factor 1/5 (saturation scaled by 1 - 1/5); luma = 8 x level + brightness - 50.
- YUV to RGB: R = Y + 1.140 V; G = Y - 0.396 U - 0.581 V; B = Y + 2.029 U (as relayed; note these are PAL-style coefficients).
- Gamma: source 2.8 (PAL) to target 2.2 (sRGB), values clamped to 0..255 before conversion.
- "Pepto" is the 2001 "basic model" that people "started just calling it pepto"; Colodore is the later model with measured luma and the parameters above.

## Notes

- Common emulator practice: Colodore as the default for display; Pepto (PAL) for screenshot comparison with VICE references. The choice is a project decision, not a confirmed standard.
- Other palettes (`c64hq`, `frodo`, `ccs64`, ...) exist in the VICE folder; their values were not extracted (UNCONFIRMED).
