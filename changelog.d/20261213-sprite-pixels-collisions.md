### Added

- The VIC-II draws its sprites' pixels and finds their collisions on the 6569, ported from the slow path of VirtualC64 v6.2's `VICIISprites.cpp`: X expansion, multicolour, the priority of `$D01B` against the foreground, the lower sprite in front and the border over all of them. `$D01E` and `$D01F` take the bits of the sprites that meet each other and the foreground, and set IMMC and IMBC in `$D019` where the register was empty. Section 18 of [docs/designs/vic-ii.md](docs/designs/vic-ii.md) is the design. ([#192](https://github.com/NCodeGroup/c64/issues/192))
