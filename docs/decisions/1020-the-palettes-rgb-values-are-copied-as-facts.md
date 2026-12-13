# 1020. The palettes' RGB values are copied as facts

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski
- **Amends:** 1006

## Context

[ADR-1006](1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md), item 5, makes a palette sixteen RGB
triples of data and leaves one choice open: whether the values stay as copied or are computed by the project's own
code from the published colour model.

The values come from VICE's palette files `colodore.vpl`, `pepto-pal.vpl`, `pepto-ntsc.vpl` and `vice.vpl`, which
name Colodore and Pepto's article as their models. None of the three states terms for reusing the numbers: the files
carry no header, Colodore's site offers its palette for download "in PNG format" for use "in pixel apps of your
choice", and Pepto's article states none ([palettes.md](../references/palettes.md), read 2026-12-06).

## Decision

The sixteen RGB values of each palette are copied as facts into
[the palette lookup](../../packages/web/src/lookups/palettes.ts), from the table in
[palettes.md](../references/palettes.md), and `NOTICE.md` credits Colodore, Pepto and VICE for them. No code of the
project computes a palette from the colour model.

Each palette in the lookup names its source and its credit, and the lookup's test holds the summary's table as text
and compares every value with it.

## Options considered

- **Compute the palettes from Pepto's published model.** Rejected: the summary relays the article's formulas with the
  warning to verify them on the page before reuse, and the screenshot tests need VICE's Pepto values exactly, since
  VICE's reference screenshots are taken with them ([vice-testprogs.md](../references/vice-testprogs.md)).
- **Ship no palette and let the user load one.** Rejected: the screen needs sixteen colours to show anything.
- **Copy the sixteen values of each palette, with credit (chosen):** sixteen measured colours are facts about the
  chip's output, and the credit says whose measurement and model they are.

## Consequences

- A further palette is one more entry of sixteen values with its source and credit, and one more line in `NOTICE.md`.
- No source has granted terms, so the question stays in
  [the index of sources](../references.md#open-licence-questions). When a palette's author asks for it to be removed,
  that palette is removed, or replaced by values the project computes.
- The palettes stay outside the core: a palette is the presenter's data, never the machine's.

## References

- [palettes.md](../references/palettes.md).
- [The lookups' README](../lookups/README.md).
