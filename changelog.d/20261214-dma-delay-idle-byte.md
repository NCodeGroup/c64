### Added

- The VIC-II reads `$38FF` in the idle g-access of the cycle that triggers a DMA delay, the step that finds a bad line condition in idle state, as the 6569s that VICE's `VICII/vsp-tester` was measured on do: the program passes, on the Open ROMs on every push and on Commodore's ROMs in the ROM tests ([docs/designs/vic-ii.md](docs/designs/vic-ii.md), Q17; [docs/references/vice-testprogs.md](docs/references/vice-testprogs.md), "`VICII/vsp-tester`"; [#233](https://github.com/NCodeGroup/c64/issues/233)).
