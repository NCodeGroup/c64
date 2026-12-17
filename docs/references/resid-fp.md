# reSIDfp (SID emulation) via libsidplayfp / libresidfp

## Sources

- https://github.com/libsidplayfp/libsidplayfp holds only the builder wrapper `src/builders/residfp-builder/` (4 files: `residfp-builder.cpp`, `residfp-emu.cpp`, `residfp-emu.h`, `residfp.h`). There is no `residfp/` engine directory in it. Its `configure.ac` detects the engine as a separate package: `PKG_CHECK_MODULES([RESIDFP], [libresidfp >= 1.0.0], ...)`.
- The engine is its own repository: https://github.com/libsidplayfp/libresidfp. A sibling repo https://github.com/libsidplayfp/resid is the classic reSID (GitHub reports no licence for it).

## Pinned versions

- libresidfp: tag `v1.3.0` -> `5393471a02a505ff43aa710148b2d35289b72c31` (release 2026-11-13); HEAD when read `0056f9bde6d9802fb348a1fd0d3f5cadec59b73d`.
- libresidfp is vendored at that commit, unmodified: `packages/sid-wasm/vendor/libresidfp/` holds its `src/` tree, 52 files, with `COPYING`, `README.md` and `AUTHORS`, and `packages/sid-wasm/vendor/libresidfp.lock.json` names the tag and commit and pins each file's SHA-256 ([ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)). `node tools/vendor-libresidfp.mjs --update` fetches the commit with git and writes them, and `pnpm run lint` runs its offline `--check`.
- The two headers autotools generates, `siddefs-fp.h` from `src/siddefs-fp.h.in` and `residfp/sidversion.h` from `src/residfp/sidversion.h.in`, are in `packages/sid-wasm/vendor/libresidfp-generated/`, each `@NAME@` filled with the value `configure.ac` gives a release build: `RESIDFP_BRANCH_HINTS` 1 (`--enable-branch-hints` is the default), `HAVE_BUILTIN_EXPECT` 1 (clang has `__builtin_expect`), `RESIDFP_INLINING` 1 and `RESIDFP_INLINE` `inline` (no `--enable-debug`), `PACKAGE_VERSION` `1.3.0`, and `LIB_MAJOR` 1, `LIB_MINOR` 3 and `LIB_LEVEL` 0 (its `m4_define`s).
- wasi-sdk: tag `wasi-sdk-35` -> `cd0673eeb91c404ee808e4215dbc157ee9a5cca4` (release 2026-12-11, read 2026-12-16), <https://github.com/WebAssembly/wasi-sdk>. `tools/toolchains.lock.json` pins the URL, size and SHA-256 of its six platform archives, `https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-<arch>-<os>.tar.gz` for `x86_64` and `arm64` on `linux`, `windows` and `macos`, as the release's API lists them, and `node tools/fetch-toolchains.mjs` unpacks the one for the machine into `.cache/toolchains/wasi-sdk/` without its top folder, `wasi-sdk-35.0-<arch>-<os>/` ([ADR-1010](../decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md)). Its `VERSION` file names `35.0+m`, LLVM 23.1.6 and the commit's first twelve digits. The x86_64 Linux archive holds 81 relative symbolic links, such as `bin/clang++ -> clang`, and no licence file; the x86_64 Windows archive holds no symbolic link, since Windows' `tar` unpacked it whole where it cannot make the Linux archive's (read 2026-12-16).
- libsidplayfp: tag `v3.2.0` -> `0ec6e4a4bc66dde05fb79e3d47cae988cb7d7030` (release 2026-12-06; notes mention "Support new residfp caps and noise level tunables").
- Pin the engine (libresidfp); the player is not needed.

## Licence

- libresidfp: GitHub SPDX `GPL-2.0`; README: "GNU General Public License ... either version 2 of the License, or (at your option) any later version" -> GPL-2.0-or-later; `COPYING` is "Version 2, June 1991". Copyright Dag Lem (reSID 0.16), Antti Lankila, Leandro Nini.
- libsidplayfp: SPDX `GPL-2.0`; README gives the same "version 2 ... or any later version".
- Consequence: the project is GPL-3.0-or-later ([ADR-1000](../decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md)), and libresidfp's "version 2 ... or any later version" lets the SID module that compiles it in be distributed under version 3 or later (ADR-1000, item 3). libresidfp is compiled as it is ([ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md), item 4), unmodified, under `packages/sid-wasm/vendor/libresidfp/` ([ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)).

## What the emulator uses it for

The 6581/8580 SID engine (cycle-exact, analogue filter modelled), compiled to WebAssembly behind the project's C wrapper, `packages/sid-wasm/src/sid.cpp`, which `node tools/build-sid.mjs` builds into `packages/sid-wasm/dist/sid.wasm`; its design is `docs/designs/sid.md`.

## libresidfp layout (v1.3.0)

`src/`: `SID.cpp/.h`, `Voice.h`, `WaveformGenerator.*`, `WaveformCalculator.*`, `EnvelopeGenerator.*`, `Filter.*`, `Filter6581.*`, `Filter8580.*`, `FilterModelConfig*.cpp/.h`, `Integrator*.cpp/.h`, `OpAmp.*`, `Spline.*`, `Dac.*`, `ExternalFilter.*`, `Noise.h`, `Limiter.h`, `State.*`, `array.h`, `siddefs-fp.h.in`, `version.cc`; `src/resample/` (`SincResampler.*`, `TwoPassSincResampler.h`, `ZeroOrderResampler.h`, `PassThrough.h`, `Resampler.h`, `test.cpp`); `src/residfp/` (`residfp.cpp/.h`, `residfp_defs.h`, `sidversion.h.in`). Build system: autotools (`configure.ac`, `Makefile.am`); also `tests/`, `docs/`.

README: "Cycle exact SID emulation ... replicate the SID as faithfully as possible while keeping good performance for realtime use. Both the 6581 and the 8580 models are emulated." and "reSIDfp is a fork of Dag Lem's reSID 0.16".

## Public API (from `src/SID.h` at v1.3.0, member names confirmed)

`SID()`, `setChipModel(ChipModel)`, `setCombinedWaveforms(CombinedWaveforms)`, `reset()`, `write(int offset, uint8_t)`, `read(int offset)`, `peek(int offset) const`, `input(int)`, `clock(unsigned cycles, int16_t* buf)`, `clock(int16_t* buf, int bufSize)`, `clockDigital(cycles)`, `clockSilent(cycles)`, `setFilter6581Curve/Range`, `setFilter8580Curve`, `enableFilter(bool)`, `setPaddle(x,y)`, `setDacLeakage`, `setOffset6581`, `setDCBRes`, `set6581caps(CapsType)`, `enableStrongPS`, `setNoiseLevel(int)`.

- `setSamplingParameters(clockFrequency, method, samplingFrequency)` (`src/SID.cpp` lines 526-550) makes the resampler; for `RESAMPLE`, the two-pass one (`create` in `src/resample/TwoPassSincResampler.h`), which passes 20 kHz above a rate of 44,000 Hz and 0.45 of the rate otherwise, through an intermediate rate of `2 * pass + sqrt(2 * pass * clock * (rate - 2 * pass) / rate)`, about 121 kHz at 48,000 Hz on PAL. Above about 219 kHz on PAL the intermediate rate is below the output rate (computed), so the wrapper takes at most 192,000 Hz.
- Each pass steps by `cyclesPerSample`, its rates' ratio in 1024ths of a cycle, truncated (`src/resample/SincResampler.cpp` line 191), so the output rate is a little above nominal: 48,011 frames in 985,248 cycles at 48,000 Hz and 44,110 at 44,100 Hz, on the PAL clock of 17,734,475 / 18 Hz (measured 2026-12-16 on x86_64 Linux with wasi-sdk 35.0 and Node.js 26.15.0 on an Intel Xeon at 2.10 GHz, when the module was first built; no CI job measures it).
- `clock(cycles, buf)` (`src/SID.cpp` line 432) writes at most one mono `int16_t` sample a cycle and allocates nothing; the engine adds its own noise and clips softly (`src/SID.h` line 187). Runs of 1, 97, 2,627 and 32,768 cycles over the same cycles and writes give the same samples (measured 2026-12-16 on x86_64 Linux with wasi-sdk 35.0 and Node.js 26.15.0 on an Intel Xeon at 2.10 GHz, when the module was first built; no CI job measures it).

## The build for WebAssembly

Paths in `src/` are under `packages/sid-wasm/vendor/libresidfp/`. Measured figures: measured 2026-12-16 on x86_64 Linux with wasi-sdk 35.0 and Node.js 26.15.0 on an Intel Xeon at 2.10 GHz, when the module was first built; no CI job measures it.

- Target `wasm32-wasip1`: `--target=wasm32-wasi` compiles and fails to link, since the SDK's libraries are only under `share/wasi-sysroot/lib/wasm32-wasip1/` (measured 2026-12-16, same machine).
- Compiled: the engine's `.cpp` files but `residfp/residfp.cpp` (the facade), `resample/test.cpp` and `version.cc`.
- `-fno-rtti` builds every file. `-fno-exceptions` fails only on `SID.cpp`, at its three `throw SIDError` (lines 251, 310, 545: an unknown chip model, combined waveforms or sampling method), each reached only with an enum value out of range; `SID.cpp` alone gets `-fexceptions`, and `stubs.cpp` defines `__cxa_allocate_exception` and `__cxa_throw` as traps (measured 2026-12-16, same machine).
- Threads: the first `new SID` builds the filter tables on `std::thread` or `std::jthread` under `std::call_once` (`src/FilterModelConfig6581.cpp` lines 92-96 and 292-294, `FilterModelConfig8580.cpp` lines 119-123 and 197-199), and `WaveformCalculator.cpp` line 254 locks a `std::mutex`. wasip1 has one thread: the headers in `packages/sid-wasm/src/shim/`, first on the include path, run a thread's function in its constructor and make a lock do nothing.
- With the two headers and `stubs.cpp` the module imports nothing: the linker reads the project's objects before the SDK's archives (measured 2026-12-16, same machine).
- `-mexec-model=reactor` exports `_initialize`, which runs the static constructors once; a second call traps. Exports are named by `__attribute__((export_name))`; `-Wl,--strip-all` strips the module, which is the same byte for byte from another source and output folder (measured 2026-12-16, same machine).
- A host needs bulk memory, non-trapping float-to-int, sign extension and the reference-types encoding of `call_indirect`, which the SDK's libc uses (measured 2026-12-16, same machine).
- The module, with the wrapper's thirteen functions, is 69,104 bytes, and a build, 20 compiles in turn and a link, takes about 12 seconds (measured 2026-12-17, same machine). The first `new SID` builds 21,945,764 bytes of filter tables and 246,072 of pulldown tables, in about 0.47 seconds; later SIDs reuse them. In a fixed memory the module needs 344 pages for one SID at 48,000 Hz, 347 for three, and 349 to pass forty rounds of re-initializing and changing the rate over eleven rates from 8,000 to 192,000 Hz; a prototype of the state region, 100,224 bytes, needs two pages more each. Out of memory is a trap, `RuntimeError: unreachable`. A second of PAL, 985,248 cycles in runs of 2,627, takes 122 ms for a 6581 at 48,000 Hz and 94 ms for an 8580 at 44,100 Hz (measured 2026-12-16, same machine).
- The autotools build generates `siddefs-fp.h` and `sidversion.h` from `.in` files; both are in `packages/sid-wasm/vendor/libresidfp-generated/`, filled in as Pinned versions says. `siddefs-fp.h.in` gates `[[likely]]` on C++20 and has C++17/23 variants.

## What the engine does

Paths in `src/` are under `packages/sid-wasm/vendor/libresidfp/`. Measured figures: measured 2026-12-16 on x86_64 Linux with wasi-sdk 35.0 and Node.js 26.15.0 on an Intel Xeon at 2.10 GHz, when the module was first built; no CI job measures it.

- A new `SID` is an 8580 with its filter on (`src/SID.cpp` line 165, `Filter.h` line 104) and its accumulators at `$555555` (`WaveformGenerator.h` line 123). `reset()` does not restart the noise generator of `src/Noise.h`.
- `Params`' filter fields are unset until their setters run, and `State::saveState` reads them, so the wrapper calls `setFilter6581Curve(0.5)`, `setFilter6581Range(19.0 / 39.0)`, `setFilter8580Curve(0.5)` and `set6581caps(CAPS470)` on a new SID. These are the constructor's values: the range sets uCox to `(1 + 39 * range) * 1e-6` (`src/FilterModelConfig6581.cpp` line 111), the constructor's is 20e-6 (line 161), and a second of samples hashes the same with and without the calls (measured 2026-12-16, same machine). The 6581's range and capacitors belong to one object all SIDs share.
- `State::saveState` writes 33,384 bytes for a SID that resamples, the 616-byte `State` object and two 16,384-byte rings, and leaves out the noise generator's `m_wnoise` and `m_hpnoise`. `State::restoreState` calls `setChipModel` and `setCombinedWaveforms` with the saved values (`src/State.cpp` lines 209-212) and `setSamplingParameters` with the saved clock, method and rate (line 260). In this build the `State` object holds the model at offset 12, the combined waveforms at 16, the clock at 552, the rate at 560 and the method at 568. A prototype of the state functions reaches the noise words and those five fields, all private, through explicit template instantiations that name them, with no change to the vendored headers and no diagnostic under `-Wall -Wextra -Wpedantic`; with the noise words restored too, a new instance continues bit for bit, for two SIDs of different models and pans (measured 2026-12-16, same machine). `src/residfp/residfp.h` says the state "is not portable across different builds".
- A read of a write-only register returns the bus value, the last value written or read, which falls to 0 after `0x1d00` cycles on a 6581 and `0xa2000` on an 8580 (`src/SID.cpp` lines 137-138).

## When a host clocks the engine

- For a CPU access in the cycle numbered N from 1, libsidplayfp v3.2.0 (commit `0ec6e4a4bc66dde05fb79e3d47cae988cb7d7030`, `src/builders/residfp-builder/residfp-emu.cpp` lines 82-99) clocks the engine N cycles, the access cycle included, then applies the access; VirtualC64 v6.2 (commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`, `VCCore/Components/SID/SIDBridge.cpp` lines 52 and 123, `C64.cpp` line 1027) does the same with its reSID 1.0; VICE 3.10.0 x64sc (commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`, `vice/src/sid/sid.c` lines 259-261, `vice/src/sound.c` line 1397) clocks N - 1 (read 2026-12-16).

## What POTX and POTY read

- libresidfp: a new `SID` holds `paddleX` and `paddleY` at `0xff` (`src/SID.h` lines 122-123), `setPaddle(x, y)` sets them (`src/SID.cpp` lines 617-621), and `read` of register `0x19` or `0x1a` returns `paddleX` or `paddleY` and makes it the bus value (`src/SID.cpp` lines 376-384). The wrapper's `sid_set_paddles(index, x, y)` calls `setPaddle` on SID `index` (`packages/sid-wasm/src/sid.cpp`).
- VirtualC64 v6.2 (commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`, read 2026-12-17): `SIDBridge::peek` answers a read of register `0x19` or `0x1A` of SID 0 with `readPotX()` or `readPotY()`, never with reSID's register (`VCCore/Components/SID/SIDBridge.cpp` lines 56-70). `readPotX` starts from `0xFF` and ANDs control port 1's `readPotX()` when bit 7 of `cia1.getPA()` is 0 and control port 2's when bit 6 is 0 (lines 92-101); `readPotY` does the same with `readPotY()` (lines 103-112). `getPA()` is CIA 1's port A as `updatePA` last stored it ([virtualc64-cia.md](virtualc64-cia.md), "The C64's wiring of CIA 1").
- VirtualC64 v6.2: `ControlPort::readPotX` and `readPotY` return the mouse's count when a mouse is plugged in and `0xFF` for any other device or none (`VCCore/Ports/ControlPort.cpp` lines 75-97).
- The files read, fetched as `https://raw.githubusercontent.com/dirkwhoffmann/VirtualC64/9ca323a3d51a68aa7a888ad7d948fac8b26ac89a/VCCore/<file>`, and the SHA-256 of each: `Components/SID/SIDBridge.cpp` `9b731430d46bfaeae1dff180ad9c00ca6a0876e15fd811162e81d8bd35dae150`, `Ports/ControlPort.cpp` `d08fdf69193ceb77f9bbb045453d5b017eb6144ba4e7f028c4b5c2e31f16e8e9`.

## Toolchain notes (latest at lookup, 2026-12-06)

- Emscripten: latest GitHub release `7.0.2` (2026-12-06, emscripten-core/emscripten). emsdk tags: `7.0.3` (`6f5f24bb9f054458008a460357f4c012f5808513`), `7.0.2`, `7.0.1`. The emsdk 7.0.3 versus emscripten 7.0.2 mismatch is as found and unexplained. emsdk licence: GitHub `NOASSERTION` (UNCONFIRMED).
- wasi-sdk: licence Apache-2.0 (GitHub SPDX); the release the project pins is under Pinned versions.
- wasi-sdk builds the module as The build for WebAssembly says, and Emscripten would add JavaScript glue it does not need.
