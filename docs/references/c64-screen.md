# C64 screen RAM and screen codes

## Sources (fetched 2026-12-08)

1. **C64-Wiki "Screen RAM"** <https://www.c64-wiki.com/wiki/Screen_RAM> (the page as fetched; licence not seen).
2. **"Commodore 64 screen codes"**, sta.c64.org, <https://sta.c64.org/cbm64scr_orig.html> (the page as fetched; no
   licence seen). The table gives each code's glyph as an image whose `ALT` text names it; the facts below read the
   `ALT` texts.

## What the emulator uses it for

The boot tests read the text screen from RAM: `test/core/boot.test.ts` turns screen RAM's codes into text to find
`READY.` and the characters a test typed.

## Screen RAM

- "By default, the 1 kB of screen RAM or screen memory resides in memory at 1024-2023 ($0400-$07E7)" (source 1).
- The cells are "40 columns by 25 rows"; "The values placed in each location are "screen codes" (not PETSCII)", and
  "`POKE 1024,1` will show the character A in the left upper corner of the screen" (source 1).
- "In the default character set values 128-255 display the same glyphs as values 0-127 but with inverted foreground
  and background colours" (source 1); "Codes $80-$FF are the reverse equivalents of codes $00-$7F" (source 2).

## Screen codes `$00` to `$3F` (source 2, the uppercase and graphics set)

| Codes | Glyphs |
| --- | --- |
| `$00` | `@` |
| `$01` to `$1A` | `A` to `Z` |
| `$1B`, `$1C`, `$1D` | `[`, pound, `]` |
| `$1E`, `$1F` | up arrow, left arrow |
| `$20` | space |
| `$21` to `$3F` | `!` `"` `#` `$` `%` `&` `'` `(` `)` `*` `+` `,` `-` `.` `/` `0` to `9` `:` `;` `<` `=` `>` `?`, the ASCII characters of the same codes |
