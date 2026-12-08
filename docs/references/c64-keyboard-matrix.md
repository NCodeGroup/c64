# C64 keyboard matrix, joystick lines and ghosting

## Sources (fetched 2026-12-06)

1. **C64-Wiki "Keyboard"** <https://www.c64-wiki.com/wiki/Keyboard> (matrix table; licence UNCONFIRMED, wiki).
2. **C64 OS "How the Keyboard Works"** <https://c64os.com/post/howthekeyboardworks> (explanatory, port wiring and pull-ups; only skimmed for the statements quoted; licence UNCONFIRMED).
3. **Elite on the BBC / "Reading the Commodore 64 keyboard matrix"** <https://elite.bbcelite.com/deep_dives/reading_the_commodore_64_keyboard_matrix.html> (ghosting statement, quoted).
4. 6526 datasheet (see `cia-6526.md`) for port behaviour.
5. VIC article section 3.11 (light pen / `$DC01` bit 4), see `vic-ii-bauer.md`.
6. **VICE** `vice/src/c64/c64cia1.c` at tag `3.10.0`, mirror commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`, 525 lines, SHA-256 `d09183226bb6a63aee01f0847ce81fe3843d043adb33ea4fef651ad5d0e428c0` (read 2026-12-08; GPL-2.0-or-later, see `vice.md`): its matrix solver, lines 185 to 284, `read_ciapa`, lines 286 to 342, `ciapb_forcelow`, lines 344 to 363, and `read_ciapb`, lines 365 to 434. Read for what it does; no code is ported from it.
7. **VirtualC64** v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` (read 2026-12-08; see `virtualc64.md`): `Keyboard::getColumnValues`, `getRowValues` and its form with a threshold, and `press`, at lines 21, 40, 59 and 135 of `VCCore/Peripherals/Keyboard/Keyboard.cpp`; `CIA1::computePA` and `computePB`, at lines 634 and 688 of `VCCore/Components/CIA/CIA.cpp`.

## What the emulator uses it for

Host key events -> a 8x8 matrix state; CIA1 PRA (`$DC00`) drives the row (column-select) lines, PRB (`$DC01`) reads back; joysticks share the same lines; ghosting must be reproduced from the matrix when several keys are held; RESTORE goes to the NMI line (CIA2 NMI line), not the matrix.

## Matrix (C64-Wiki; reading convention)

Software writes a 0 bit to the PRA line to select a row, then reads PRB: a pressed key in the selected row reads as 0 in its PB column bit. Example from the wiki: "lda #%11111101 ; testing column 1 (COL1) of the matrix" then read `$DC01`. (The wiki calls the PRA lines "columns" in the example comments, and "PA" rows in the table: naming varies; the table below is indexed by PA bit (written) and PB bit (read).)

| Select (PRA bit low) | PB7 | PB6 | PB5 | PB4 | PB3 | PB2 | PB1 | PB0 |
|---|---|---|---|---|---|---|---|---|
| PA7 | STOP | Q | C= | SPACE | 2 | CTRL | <- (left arrow) | 1 |
| PA6 | / | ^ (up arrow) | = | RSHIFT | HOME | ; | * | GBP (pound) |
| PA5 | , | @ | : | . | - | L | P | + |
| PA4 | N | O | K | M | 0 | J | I | 9 |
| PA3 | V | U | H | B | 8 | G | Y | 7 |
| PA2 | X | T | F | C | 6 | D | R | 5 |
| PA1 | LSHIFT | E | S | Z | 4 | A | W | 3 |
| PA0 | CRSR DN | F5 | F3 | F1 | F7 | CRSR RT | RETURN | DELETE |

"The matrix directly covers 64 out of the 66 keys. The remaining two are Restore which is tied to the NMI line and not part of the matrix, and Shift Lock which is tied to the same wire as LSHIFT."

The wiki table was flattened in the fetch; the column order (PB7..PB0 left to right) follows the page's header order and matches the example code, but UNCONFIRMED against a second source (check e.g. the Programmer's Reference Guide keyboard table, not fetched).

## Joystick lines on the same ports (C64-Wiki table margins)

- Joystick port 2 appears on CIA1 port A bits: bit 4 Fire, bit 3 Right, bit 2 Left, bit 1 Down, bit 0 Up (read through `$DC00`).
- Joystick port 1 appears on CIA1 port B bits: bit 4 Fire, bit 3 Right, bit 2 Left, bit 1 Down, bit 0 Up (read through `$DC01`).
- Active low (switch closes line to ground), per the matrix principle above. The C64-Wiki table prints the joystick lines in the margins of the matrix rows, i.e. the joystick switches are wired to the same CIA1 port lines as the matrix, so a held joystick direction can disturb the key matrix read on the other port. The Elite article's ghost example: "the player actually holding down 'A', 'S' and 'X' (i.e. up, down and fire)" produces a ghost 'C'.
- Light pen: VIC LP input is wired to CIA1 port B bit 4 (`$DC01` bit 4), per Bauer 3.11.

## Open-line behaviour

C64 OS: when a port pin is "connected to nothing, it is internally pulled up" and reads 1; "Since the keyboard joins the bits of Port A to the bits of Port B ... the trick is to set one of the ports as all inputs and the other as all outputs. Then we set the value of the output port as all low." (Datasheet: reads of port pins with DDR = 0 return pin levels, passive pull-ups.)

## Ghosting

- Elite deep dive: "Ghost key presses can occur on the Commodore 64 when three keys are held down that form a right angle in the keyboard scan matrix, in which case a fourth key can also appear to be 'pressed'."
- Explanation of the mechanism (no diodes in the C64 matrix): closing three corners of a rectangle (two keys in one row-line, one key sharing a column with one of them) connects the fourth crossing, so reading the column in the fourth row also yields 0. A simple emulation: treat the matrix as an electrical network of 8 row lines and 8 column lines; a selected (low) row drives all columns connected through any closed switch; propagate through closed switches transitively (row -> column -> other row -> ...). Whether the real C64 propagates only one level (3-key right angle) or transitively through the output-driven lines (rows are driven outputs, so they cannot be pulled by other rows; but unselected rows are inputs/high-Z or high-driven depending on PRA/DDRA) is NOT stated in the fetched sources: UNCONFIRMED. VICE's matrix solver propagates transitively, and the core follows it; no hardware reference was read, so the analog side stays UNCONFIRMED (see "The two emulators' ports" below).
- Source for the mechanism statement above: general matrix-keyboard descriptions (Deskthority/Wikipedia "Keyboard matrix circuit", seen only as search snippets): UNCONFIRMED for the C64 specifically.

## The two emulators' ports (read 2026-12-08)

- VICE (source 6) solves the matrix "digitally", as its comment at line 189 says: `matrix_activate_row` and `matrix_activate_column` follow closed switches from a line to every line it reaches, port A line to port B line to port A line, until no new line is reached. `read_ciapb` pulls low every port B line that a low port A line reaches, and every port B line that a low port B line reaches; `read_ciapa` does the same for port A. A line counts as low when its pin reads 0 or its control port's switch is closed: control port 2 on port A, control port 1 on port B. Each port's value is then ANDed with its control port's lines, so a held joystick switch reads 0 whatever the port's direction.
- VICE's two analog exceptions, both from VICE's test program `CIA/ciaports`: a port B line that is an output at 1 reads 0 only when two or more low port A lines reach it, or SHIFT LOCK joins it to PA1 (`ciapb_forcelow`); and when the port B lines a low port B line reaches include an output at 1, port A takes only that line's own keys, without their ghosts (lines 307 to 317).
- VirtualC64 (source 7) computes no ghosts: `getColumnValues` and `getRowValues` AND the keys of each selected line, one level deep, and `CIA1::computePA` and `computePB` AND that into the port's value, then the control port's lines. A selected line is a port bit that is an output at 0 and whose control port line is open. On port B the timers' PB6 and PB7 replace the keys' bits, before control port 1. SHIFT LOCK clears PB7 when PA1 is selected, LEFT SHIFT's wire. When port B has outputs at 1, `getRowValues` with a threshold needs two keys on such a line, as VICE does.
- RESTORE: VirtualC64's `Keyboard::press` pulls the CPU's NMI line with a source bit of its own, `INTSRC_KBD`, and `release` lets it go; RESTORE has no position in the matrix.

## Open items

- A second source for the matrix order and for the CIA2/RESTORE wiring.
- The exact analog behaviour of ghosting with PRA/DDRA outputs: UNCONFIRMED. VICE's two exceptions above are its model of it, from its `CIA/ciaports` test program, not a hardware reference.
