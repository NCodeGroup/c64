# VirtualC64 (candidate second reference core)

## Sources

- https://github.com/dirkwhoffmann/VirtualC64 (default branch `master`). Dirk W. Hoffmann's emulator, with a macOS app and a web build (vc64web, which C64 Tank Wars embeds).

## Pinned version

- Latest release `v6.2` (published 2026-10-31) -> commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`.
- `master` HEAD when read: `0e724e1ccf7610ad4bf363d2ea9549f3e9671b02` (2026-11-25).
- File paths below were read at `v6.2`.

## Licence

GitHub reports `NOASSERTION` (mixed). Root `LICENSE` ("LICENSE INFORMATION"):

> 1. The VirtualC64 application ... License: GPL-3.0-or-later
> 2. Core emulator (except reSID) ... License: MPL-2.0
> 3. CPU emulator (Peddle) ... License: MIT
> 4. reSID ... License: GPL-2.0-or-later

That text still says the core lives in `Emulator/` and Peddle in `Emulator/Components/CPU/Peddle`. At v6.2 the core directory is `VCCore/` and there is no `Emulator/`. The brief said "core in Emulator/": CORRECTED to `VCCore/`.

Source files carry a dual header, e.g. `VCCore/Headless.h`: "This FILE is dual-licensed. You are free to choose between: The GNU General Public License v3 (or any later version) - The Mozilla Public License v2 ... SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0". `Peddle*` files say "Published under the terms of the MIT License". reSID under `VCCore/Components/SID/resid` is GPL.

Use: a core file whose header offers `GPL-3.0-or-later OR MPL-2.0` is taken under GPL-3.0-or-later, the project's own licence, and its port lives among the project's files; a file with an MPL-2.0 notice only stays MPL-2.0, under `packages/core/src/vendor/virtualc64/` ([ADR-1000](../decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md), item 1; [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)). VirtualC64 is the first port source of every chip ([ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md)) and the reference oracle ([ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)).

## What the emulator uses it for

A second, independent open-source cycle-based core (next to VICE) to cross-check traces, with a native headless build that can run PRGs.

## Core layout (`VCCore/`, v6.2)

Top level: `CMakeLists.txt`, `Headless.cpp`, `Headless.h`, `VirtualC64.cpp`, `VirtualC64.h`, `VirtualC64Types.h`, `vcconfig.h`, `vcdebug.*`, `utlib/`, `rvlib/`, `Infrastructure/`, `Components/`, `Ports/`, `Peripherals/`, `Media/`, `Misc/`, `RemoteServers/`, `RetroShell/`.

- `Components/C64.cpp`, `C64.h`: the machine; subcomponents `CIA`, `CPU`, `Memory`, `SID`, `VICII`.
- `Components/CPU/`: `CPU.cpp/.h` wrapper plus `Peddle/` (`Peddle.cpp/.h`, `PeddleExec_cpp.h`, `PeddleInit_cpp.h`, `PeddleMemory_cpp.h`, `PeddleDebugger.*`, `PeddleDisassembler.*`, `PeddleConfig.h`).
- `Components/VICII/`: `VICII.cpp`, `VICIICycles.cpp` (per-cycle handlers), `VICIIDraw.cpp`, `VICIISprites.cpp`, `VICIIMemory.cpp`, `VICIITable.cpp`, `BusTypes.h`, `Texture.*`, `XRay.*`.
- `Components/CIA/`: `CIA.cpp`, `CIARegs.cpp`, `TOD.cpp`.
- `Components/Memory/`: `Memory.cpp` (PLA banking, RAM/ROM), `MemoryDebugger.*`, `Heatmap.*`.
- `Components/SID/`: `SID.cpp`, `SIDBridge.cpp`, `ReSID.cpp`, `resid/`, audio stream.
- `Peripherals/Drive/`: `Drive.cpp`, `VIA.cpp`, `PIA.cpp`, `FloppyDisk.cpp`, `Codecs.cpp` (GCR), `DriveMemory.cpp`, `ParallelCable.cpp`, `DiskAnalyzer.cpp`; also `Datasette/`, `Joystick/`, `Keyboard/`, `Mouse/`, `Paddle/`, `Monitor/`, `Network/`.
- `Ports/`: `SerialPort`, `ExpansionPort`, `ControlPort`, `UserPort`, `VideoPort`, `AudioPort`, `PowerPort`.
- `Misc/RegressionTester/`: `RegressionTester.cpp/.h`.

## Headless build (confirmed from `VCCore/CMakeLists.txt`)

- `cmake_minimum_required(VERSION 3.20)`, `project(VCCore)`, C++20, default build type Release.
- Targets: `add_library(VCCore VirtualC64.cpp vcdebug.cpp)` and `add_executable(VC64Headless Headless.cpp vcdebug.cpp)` linked to `VCCore`. `VCCore` links `utlib rvlib resid Threads::Threads`, plus ZLIB if found (optional). Windows adds `ws2_32`. GCC/Clang use `-Wall -Werror`, MSVC `/W4 /WX`.
- Native build recipe (derived from the CMake file, not run): `cmake -S VCCore -B build -DCMAKE_BUILD_TYPE=Release` then `cmake --build build --target VC64Headless`. Whether it builds cleanly on MSVC or GCC today: UNCONFIRMED.
- `VC64Headless` usage: `[-fsdvm] [<script>]`: `-f` report object sizes, `-s` smoke tests, `-d` diagnose (launch the emulator thread), `-v` print executed script lines, `-m` observe the message queue; `<script>` is a RetroShell script run via `retroShell.execScriptAsync`. Return code 1 on `Msg::RSH_ERROR`; 500 s timeout in `runScript`.
- `Headless::runScript` calls `c64.c64.installOpenRoms()` and disconnects both drives (`DRV_CONNECT` false), so the headless smoke path boots on MEGA65 Open ROMs.
- The core runs its own emulator thread with a command queue. A trace runner wants synchronous stepping; the exact entry points are UNCONFIRMED.

## What a headless trace runner would hook

- CPU: Peddle virtual hooks in `Peddle.h` (names confirmed): `read(u16)`, `write(u16,u8)`, `readDasm(u16) const`, `readPort()/writePort()`, `cpuDidJam()`, `irqWillTrigger/irqDidTrigger`, `nmiWillTrigger/nmiDidTrigger`, `breakpointReached`, `watchpointReached`, `instructionLogged() const`, `jumpedTo(u16)`. Stepping: `execute<C>()` per cycle, `executeInstruction<C>()` per instruction. `PeddleConfig.h` sets `PEDDLE_EMULATE_IDLE_ACCESSES true` and `PEDDLE_ENABLE_WATCHPOINTS true`.
- Bus-level trace: wrap `Memory` reads and writes (every CPU cycle, idle accesses included).
- VIC state per cycle: functions in `VICIICycles.cpp`.
- Results: `Misc/RegressionTester` has options `Opt::DBG_DEBUGCART` and `Opt::DBG_WATCHDOG`, a `retValue` "returned to the test script" on exit, and screenshots written under a default `/tmp` directory over a cropped pixel area (X 104..488, Y 17..291). It looks like the VICE debug-cartridge convention; confirm the register address in `RegressionTester.cpp` before relying on it (UNCONFIRMED).
