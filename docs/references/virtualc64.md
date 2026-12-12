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
- What proves MSVC here: this repository's CI job `Oracle (windows-latest)` builds the patched `VCCore` and the runner with the runner image's CMake and its default Visual Studio generator, each project's files compiled in parallel with `/MP`, which `tools/oracle/src/CMakeLists.txt` adds, and compares the traces on every push; a push whose build inputs CI has cached reuses that build. No build with MSVC was made outside that job.

## Stepping the core synchronously

- Every public way to step runs on the emulator thread: `VirtualC64::stepInto()` (`VirtualC64.h`, line 2495), `stepOver()` (2522), `stepCycle()` (2536), `finishLine()` and `finishFrame()` call `Emulator::stepInto` and the others (`Infrastructure/Emulator.cpp`, lines 371 to 420), which throw `CoreError::RUNNING` while the emulator runs, set a run-loop flag (`RL::SINGLE_STEP`, `SINGLE_CYCLE`, `FINISH_LINE`, `FINISH_FRAME`) and call `run()`. The header says: "The function returns when the emulator has been started for the step. It is paused again when the step is done." The work happens in `Thread::runLoop` (`Thread.cpp`, lines 134 to 157), started by `Emulator::launch` (`Emulator.cpp`, lines 44 to 58), and ends with a `StateChangeException` thrown from `C64::processFlags()` (`C64.cpp`, lines 1048 to 1110); the caller learns of it through the message queue (`Msg::STEP`). None of them is synchronous.
- The whole machine's synchronous functions are private: `C64::computeFrame()` (`C64.cpp`, line 934), `execute<bool,bool,bool>()` (971) and `executeCycle<...>()` (1004) are declared under `private:` in `C64.h` (lines 535 to 538) with `friend class Emulator;` only, and `Emulator::main` is private. Scope `c64` steps the whole machine through `C64::oracleCycle()`, a public member that `tools/oracle/patches/0002-whole-machine-step.patch` adds (see Stepping the whole machine); scope `cpu` needs no patch.
- Peddle steps synchronously through its public non-template members (`Peddle.h`): `reset()` (line 255), `execute()` (259), `execute(int)`, `executeInstruction()` (267), `finishInstruction()` (275), `inFetchPhase() const` (230), `pullDownIrqLine`, `releaseIrqLine`, `pullDownNmiLine`, `releaseNmiLine`, `pullDownRdyLine`, `releaseRdyLine` (291 to 298), `getIrqLine()`, `getNmiLine()`, `getRdyLine()`, `setModel(CPURevision)` (212), and the public data `i64 clock` (75) and `Registers reg` (95). Measured: a program that calls only these, with no thread, writes this project's interrupt trace byte for byte.
- The template forms (`reset<C>()`, `execute<C>()`) are declared public and are not linkable from outside the library (measured: `undefined reference to Peddle::reset<(CPURevision)0>()`).
- A `Peddle` needs a `C64&`, and a `C64` an `Emulator&`: `vc64::Emulator` has a public default constructor and `vc64::C64` the public constructor `C64(class Emulator& ref, isize id)` (`C64.h`, line 300). Constructing both without `launch()` starts no thread and runs no `initialize()`; `~Emulator` calls `halt()`, which does nothing then. An `Emulator` holds two machines (`RUN_AHEAD_FRAMES`, `vcconfig.h`, line 56), so the runner allocates it on the heap.
- A subclass of `Peddle` must define `getDescriptions()`, `getOptions()`, `getFallback(Opt)` and the serializers (`SERIALIZERS`, `Serializable.h`, lines 787 to 792). `CPU` (`Components/CPU/CPU.h`, line 23) is `final` and needs the whole machine.
- Peddle never advances `clock`: `reset()` sets it to 0 (`PeddleExec_cpp.h`, line 327) and `C64::executeCycle` increments it (`C64.cpp`, line 1027). The interrupt detectors (`TimeDelayed<u8,1>`, `Peddle.h`, lines 143 and 153) read it, so a caller that steps Peddle alone advances it once per cycle.

## Stepping the whole machine

- The patch `tools/oracle/patches/0002-whole-machine-step.patch` adds `C64::oracleCycle()` (line numbers in this section are those of the unpatched pin), declared public in `C64.h` after the constructor and destructor (lines 300 and 301) and defined in `C64.cpp` after `executeCycle` (line 1045). It calls `executeCycle<false, false, false>()` (no drive, no expansion port) and then `if (++rasterCycle > vic.getCyclesPerLine()) endScanline();`, the step that `execute<...>()` takes (`C64.cpp`, lines 980 to 990) without `processFlags()`. `endScanline()` (lines 1289 to 1296) increments both CIAs' time of day, calls `vic.endScanline()`, sets `rasterCycle = 1` and counts the line. `executeCycle` increments `cpu.clock`, processes the events (the CIAs), runs the VIC-II's handler for `rasterCycle` and then the CPU (lines 1027 to 1041). The same patch taps the C64's CPU in `CPU.cpp` and `CPU.h`: `CPU::read`, `CPU::write`, `readPort`, `readPortDir`, `writePort`, `writePortDir`, `irqWillTrigger`, `nmiWillTrigger` and `cpuDidJam` record the access, the interrupt entry and the JAM in `CPU::oracle`.
- The configuration: a bare `C64` has a zeroed configuration (`CIAConfig config = { };`, `CIA.h`, line 138; `VICIIConfig config = { };`, `VICII.h`, line 256), which selects `VICIIRev::PAL_6569_R1` (the first value, `VICIITypes.h`, line 92) and no timer B bug. `resetConfig()` (`CoreComponent.cpp`, lines 127 to 132) loads every option from the defaults (`Configurable::resetConfigItems`, `Configurable.cpp`, lines 59 to 69), whose fallbacks (`Defaults.cpp`, lines 39 to 43) are `CIARev::MOS_6526`, the timer B bug on and `VICIIRev::PAL_8565`; the runner then sets `Opt::VICII_REVISION` to `PAL_6569_R3`, and the whole machine is a 6569 R3 with two 6526 and the timer B bug.
- Power-on and the hard reset: `C64::_didReset` loads the program counter from the reset vector at once (`cpu.reg.pc = cpu.reg.pc0 = mem.resetVector()`, `C64.cpp`, lines 320 to 339), so the machine has no vector read of its own. `CPU::_didReset` calls `Peddle::reset()` on a hard reset only (`CPUBase.cpp`, lines 162 to 166). `Peddle::reset()` (`PeddleExec_cpp.h`, lines 324 to 347) sets `clock = 0`, clears `reg` (so `sp = 0`), sets `reg.pport.data = 0xFF` and the B and I flags. `Memory::_didReset` refills RAM on a hard reset only (`Memory.cpp`, lines 103 to 108).
- The soft reset: `C64::operator<<(SerResetter &)` returns early (`C64.cpp`, line 368), and so do the VIC-II's serializer (`VICII.h`, line 906) and the memory's (`Memory.h`, line 118), so the VIC-II keeps its raster counter, line cycle and registers. `SerResetter` sets every member it reads to 0 (`Serializable.h`, lines 660 to 664). `CPU`'s serializer (`CPU.h`, lines 119 to 169) zeroes pc, pc0, sp, a, x, y, the flags, the port's data and direction, `rdyLine`, `irqLine` and `nmiLine`, and returns before `clock`, which it keeps; `CPU::_didReset` does nothing on a soft reset, so the program counter comes from `C64::_didReset` and the stack pointer from 0.
- The 6510's accesses to `$0000` and `$0001` go to `readPort`, `readPortDir`, `writePort` and `writePortDir`, never to `Memory` (`PeddleMemory_cpp.h`, lines 21 to 36, 54 to 56, 69 to 71, 92 to 94 and 104 to 106). `CPU::writePort` and `writePortDir` also copy the VIC-II's last data byte into RAM at `$0001` and `$0000` and switch the memory banks (`CPU.cpp`, lines 31 to 74).
- JAM: `JAM` calls `cpuDidJam()` and `JAM_2` is `POLL_INT; DONE` (`PeddleExec_cpp.h`, lines 403 to 411), so Peddle executes on after a JAM opcode; a runner that wants the CPU to stop holds it, as the oracle's does through RDY.
- RDY: the read macros of Peddle's micro-instructions begin with `if (likely(!rdyLine))` and otherwise return (`PeddleExec_cpp.h`, lines 65 to 115), with one exception among the cycles that matter here: cycle 3 of PLA, `PLA_2` (`reg.sp++; CONTINUE`, lines 1954 to 1957), makes no access and RDY does not hold it. The oracle's runner holds the CPU there itself (ADR-1026, [peddle.md](peddle.md)).
- `vic.baLine` is a `TimeDelayed<u16,3>` (`VICII.h`, line 664): `.current()` reads the newest value (`TimeDelayed.h`, line 134) and `.delayed()` the value from three cycles back (line 137, used by `BApulledDownForAtLeastThreeCycles()`, `VICII.h`, line 1360).
- The keyboard: `Keyboard::press(C64Key)` (`Keyboard.cpp`, line 122) clears bit `key.col` of `kbMatrixRow[key.row]` and bit `key.row` of `kbMatrixCol[key.col]` (lines 146 to 153), and `releaseAll()` (line 203) releases every key but the shift lock. `CIA1::computePB` selects rows with the lines PA drives low (`columnMask = ~PRA & DDRA & ...`, `CIA.cpp`, lines 693 to 696; `Keyboard::getRowValues`, lines 40 to 48), and `computePA` selects the other way with PB (lines 639 to 642), so in `C64Key(row, col)` (`C64Key.cpp`, line 129) the row is the PA line and the column the PB line.
- Throughput, measured on 2026-12-08 on a local Windows machine, not a CI runner, for scope `c64` on `test/trace/c64-boot.start.json` (1,000,000 cycles, the trace written to a file, the median of three runs, process start included): about 1.6 million traced cycles per second for the core's `node tools/trace.mjs --start test/trace/c64-boot.start.json --out <file>` (0.62 s), and about 0.95 million for the oracle's `.cache/oracle/build/bin/oracle.exe --start test/trace/c64-boot.start.json --out <file>` (1.05 s).

## What a headless trace runner would hook

- `tools/oracle/src/` is that runner, in two scopes that `main.cpp` picks from the start state's `scope`. Scope `cpu` (`cpu-scope.h`) is a `Peddle` subclass over 64 KB of RAM; with `PEDDLE_SIMPLE_MEMORY_API` every access, idle ones included, goes through `read` and `write`. Scope `c64` (`c64-scope.h`, `c64-start-state.h`) steps the whole `C64` with `oracleCycle()` and reads the chips' registers after every cycle.
- CPU: Peddle virtual hooks in `Peddle.h` (names confirmed): `read(u16)`, `write(u16,u8)`, `readDasm(u16) const`, `readPort()/writePort()`, `cpuDidJam()`, `irqWillTrigger/irqDidTrigger`, `nmiWillTrigger/nmiDidTrigger`, `breakpointReached`, `watchpointReached`, `instructionLogged() const`, `jumpedTo(u16)`. Stepping: `execute<C>()` per cycle, `executeInstruction<C>()` per instruction. `PeddleConfig.h` sets `PEDDLE_EMULATE_IDLE_ACCESSES true` and `PEDDLE_ENABLE_WATCHPOINTS true`.
- Bus-level trace: scope `cpu` records the accesses in its own `read` and `write`; scope `c64` taps the C64's `CPU` (the patch above) and writes the accesses the tap does not see, the held cycles and the reset sequence, itself.
- VIC-II, CIA and port state per cycle: scope `c64` reads `vic.spypeek` (`$D011`, `$D012`, `$D019`), `cia1` and `cia2` `spypeek` (timers, `$0D`, `$0E`, `$0F`) and `cpu.readPortDir()` and `readPort()`; the VIC-II's own handlers are in `VICIICycles.cpp`.
- Results: `Misc/RegressionTester` has options `Opt::DBG_DEBUGCART` and `Opt::DBG_WATCHDOG`, a `retValue` "returned to the test script" on exit, and screenshots written under a default `/tmp` directory over a cropped pixel area (X 104..488, Y 17..291). It looks like the VICE debug-cartridge convention; confirm the register address in `RegressionTester.cpp` before relying on it (UNCONFIRMED).
