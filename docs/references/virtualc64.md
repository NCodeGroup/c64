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

That text still says the core lives in `Emulator/` and Peddle in `Emulator/Components/CPU/Peddle`. At v6.2 the core directory is `VCCore/` and there is no `Emulator/`.

Source files carry a dual header, e.g. `VCCore/Headless.h`: "This FILE is dual-licensed. You are free to choose between: The GNU General Public License v3 (or any later version) - The Mozilla Public License v2 ... SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0". `Peddle*` files say "Published under the terms of the MIT License". reSID under `VCCore/Components/SID/resid` is GPL.

Use: a core file whose header offers `GPL-3.0-or-later OR MPL-2.0` is taken under GPL-3.0-or-later, the project's own licence, and its port lives among the project's files; a file with an MPL-2.0 notice only stays MPL-2.0, under `packages/core/src/vendor/virtualc64/` ([ADR-1000](../decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md), item 1; [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)). VirtualC64 is the first port source of every chip ([ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md)) and the reference oracle ([ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)).

## What the emulator uses it for

A second, independent open-source cycle-based core (next to VICE) to cross-check traces, with a native headless build that can run PRGs.

## Core layout (`VCCore/`, v6.2)

Top level: `CMakeLists.txt`, `Headless.cpp`, `Headless.h`, `VirtualC64.cpp`, `VirtualC64.h`, `VirtualC64Types.h`, `vcconfig.h`, `vcdebug.*`, `utlib/`, `rvlib/`, `Infrastructure/`, `Components/`, `Ports/`, `Peripherals/`, `Media/`, `Misc/`. `RemoteServers/` and `RetroShell/` are under `Misc/`, not at the top level.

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
- Targets: `add_library(VCCore VirtualC64.cpp vcdebug.cpp)` and `add_executable(VC64Headless Headless.cpp vcdebug.cpp)` linked to `VCCore`. `VCCore` links `utlib rvlib resid Threads::Threads`, plus ZLIB if found (optional). Windows adds `ws2_32`. GCC/Clang use `-Wall -Werror`, MSVC `/W4 /WX`, until the oracle's patch removes `-Werror` and `/WX` (see Which compilers build it).
- Native build recipe, from the CMake file: `cmake -S VCCore -B build -DCMAKE_BUILD_TYPE=Release` then `cmake --build build --target VC64Headless`. The configure step and a build of the `VCCore` target were run, as Which compilers build it says; the `VC64Headless` target was not built.
- `VC64Headless` usage: `[-fsdvm] [<script>]`: `-f` report object sizes, `-s` smoke tests, `-d` diagnose (launch the emulator thread), `-v` print executed script lines, `-m` observe the message queue; `<script>` is a RetroShell script run via `retroShell.execScriptAsync`. Return code 1 on `Msg::RSH_ERROR`; 500 s timeout in `runScript`.
- `Headless::runScript` calls `c64.c64.installOpenRoms()` and disconnects both drives (`DRV_CONNECT` false), so the headless smoke path boots on MEGA65 Open ROMs.

### Which compilers build it

- Measured on 2026-12-07 on Ubuntu 24.04 with CMake 3.28.3: `cmake -S VCCore -B build -DCMAKE_BUILD_TYPE=Release` and a build of the `VCCore` target pass with g++ 13.3.0 (1 min 50 s on four cores) and with clang++ 18.1.3 (1 min 41 s), with the file's own `-Wall -Werror` and no warning, unpatched. The library links into a program of another CMake project through `add_subdirectory(<checkout>/VCCore)` and `target_link_libraries(<program> VCCore)`; the only library outside the tree is zlib, optional (`find_package(ZLIB QUIET)`).
- The compile options, `-Wall -Werror` and `/W4 /WX`, are `PUBLIC` on `VCCore`, so they reach every target that links it; `rvlib/CMakeLists.txt` sets them too. The oracle's patch removes `-Werror` and `/WX` from both ([ADR-1010](../decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md), item 2).
- MSVC: the sources provide for it: the `if(MSVC)` branch of `VCCore/CMakeLists.txt` (`/W4 /WX /Zc:preprocessor` and five `/wd` options); `_MSC_VER` branches in `utlib/include/utl/hints.h`, `Components/CPU/Peddle/PeddleUtils.h` (lines 20 to 31) and `utlib/include/utl/support/Bits.h` (lines 100 to 107); `_WIN32` branches in `Misc/RemoteServers/Socket.h` (lines 18 to 36) and `StdioTransport.cpp`. The core uses `std::source_location`, C++20 designated initializers and `<bit>`, and no GNU-only construct outside guarded branches. Upstream's `.github/workflows/cmake-multi-platform.yml` builds `VCCore` on `windows-latest` with `cl` and on `ubuntu-latest` with gcc and clang; whether those runs passed at the pin was not read.
- What proves MSVC here: this repository's CI job `Oracle (windows-latest)` builds the patched `VCCore` and the runner with the runner image's CMake and its default Visual Studio generator on every push, and compares the traces; no build with MSVC was made outside that job.

## Stepping the core synchronously

- Every public way to step runs on the emulator thread: `VirtualC64::stepInto()` (`VirtualC64.h`, line 2495), `stepOver()` (2522), `stepCycle()` (2536), `finishLine()` and `finishFrame()` call `Emulator::stepInto` and the others (`Infrastructure/Emulator.cpp`, lines 371 to 420), which throw `CoreError::RUNNING` while the emulator runs, set a run-loop flag (`RL::SINGLE_STEP`, `SINGLE_CYCLE`, `FINISH_LINE`, `FINISH_FRAME`) and call `run()`. The header says: "The function returns when the emulator has been started for the step. It is paused again when the step is done." The work happens in `Thread::runLoop` (`Thread.cpp`, lines 134 to 157), started by `Emulator::launch` (`Emulator.cpp`, lines 44 to 58), and ends with a `StateChangeException` thrown from `C64::processFlags()` (`C64.cpp`, lines 1048 to 1110); the caller learns of it through the message queue (`Msg::STEP`). None of them is synchronous.
- The whole machine's synchronous functions are private: `C64::computeFrame()` (`C64.cpp`, line 934), `execute<bool,bool,bool>()` (971) and `executeCycle<...>()` (1004) are declared under `private:` in `C64.h` (lines 535 to 538) with `friend class Emulator;` only, and `Emulator::main` is private. Scope `c64` needs one of them, through a patch or a friend; scope `cpu` does not.
- Peddle steps synchronously through its public non-template members (`Peddle.h`): `reset()` (line 255), `execute()` (259), `execute(int)`, `executeInstruction()` (267), `finishInstruction()` (275), `inFetchPhase() const` (230), `pullDownIrqLine`, `releaseIrqLine`, `pullDownNmiLine`, `releaseNmiLine`, `pullDownRdyLine`, `releaseRdyLine` (291 to 298), `getIrqLine()`, `getNmiLine()`, `getRdyLine()`, `setModel(CPURevision)` (212), and the public data `i64 clock` (75) and `Registers reg` (95). Measured: a program that calls only these, with no thread, writes this project's interrupt trace byte for byte.
- The template forms (`reset<C>()`, `execute<C>()`) are declared public and are not linkable from outside the library (measured: `undefined reference to Peddle::reset<(CPURevision)0>()`).
- A `Peddle` needs a `C64&`, and a `C64` an `Emulator&`: `vc64::Emulator` has a public default constructor and `vc64::C64` the public constructor `C64(class Emulator& ref, isize id)` (`C64.h`, line 300). Constructing both without `launch()` starts no thread and runs no `initialize()`; `~Emulator` calls `halt()`, which does nothing then. An `Emulator` holds two machines (`RUN_AHEAD_FRAMES`, `vcconfig.h`, line 56), so the runner allocates it on the heap.
- A subclass of `Peddle` must define `getDescriptions()`, `getOptions()`, `getFallback(Opt)` and the serializers (`SERIALIZERS`, `Serializable.h`, lines 787 to 792). `CPU` (`Components/CPU/CPU.h`, line 23) is `final` and needs the whole machine.
- Peddle never advances `clock`: `reset()` sets it to 0 (`PeddleExec_cpp.h`, line 327) and `C64::executeCycle` increments it (`C64.cpp`, line 1027). The interrupt detectors (`TimeDelayed<u8,1>`, `Peddle.h`, lines 143 and 153) read it, so a caller that steps Peddle alone advances it once per cycle.

## What a headless trace runner would hook

- `tools/oracle/src/` is that runner for scope `cpu`. With `PEDDLE_SIMPLE_MEMORY_API` every access, idle ones included, goes through `read` and `write`.
- CPU: Peddle virtual hooks in `Peddle.h` (names confirmed): `read(u16)`, `write(u16,u8)`, `readDasm(u16) const`, `readPort()/writePort()`, `cpuDidJam()`, `irqWillTrigger/irqDidTrigger`, `nmiWillTrigger/nmiDidTrigger`, `breakpointReached`, `watchpointReached`, `instructionLogged() const`, `jumpedTo(u16)`. Stepping: `execute<C>()` per cycle, `executeInstruction<C>()` per instruction. `PeddleConfig.h` sets `PEDDLE_EMULATE_IDLE_ACCESSES true` and `PEDDLE_ENABLE_WATCHPOINTS true`.
- Bus-level trace: wrap `Memory` reads and writes (every CPU cycle, idle accesses included).
- VIC state per cycle: functions in `VICIICycles.cpp`.
- Results: `Misc/RegressionTester` has options `Opt::DBG_DEBUGCART` and `Opt::DBG_WATCHDOG`, a `retValue` "returned to the test script" on exit, and screenshots written under a default `/tmp` directory over a cropped pixel area (X 104..488, Y 17..291). It looks like the VICE debug-cartridge convention; confirm the register address in `RegressionTester.cpp` before relying on it (UNCONFIRMED).
