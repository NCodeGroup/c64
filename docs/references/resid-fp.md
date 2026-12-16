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

The 6581/8580 SID engine (cycle-exact, analogue filter modelled), either compiled to WASM behind a small C API or used only as an audio oracle.

## libresidfp layout (v1.3.0)

`src/`: `SID.cpp/.h`, `Voice.h`, `WaveformGenerator.*`, `WaveformCalculator.*`, `EnvelopeGenerator.*`, `Filter.*`, `Filter6581.*`, `Filter8580.*`, `FilterModelConfig*.cpp/.h`, `Integrator*.cpp/.h`, `OpAmp.*`, `Spline.*`, `Dac.*`, `ExternalFilter.*`, `Noise.h`, `Limiter.h`, `State.*`, `array.h`, `siddefs-fp.h.in`, `version.cc`; `src/resample/` (`SincResampler.*`, `TwoPassSincResampler.h`, `ZeroOrderResampler.h`, `PassThrough.h`, `Resampler.h`, `test.cpp`); `src/residfp/` (`residfp.cpp/.h`, `residfp_defs.h`, `sidversion.h.in`). Build system: autotools (`configure.ac`, `Makefile.am`); also `tests/`, `docs/`.

README: "Cycle exact SID emulation ... replicate the SID as faithfully as possible while keeping good performance for realtime use. Both the 6581 and the 8580 models are emulated." and "reSIDfp is a fork of Dag Lem's reSID 0.16".

## Public API (from `src/SID.h` at v1.3.0, member names confirmed)

`SID()`, `setChipModel(ChipModel)`, `setCombinedWaveforms(CombinedWaveforms)`, `reset()`, `write(int offset, uint8_t)`, `read(int offset)`, `peek(int offset) const`, `input(int)`, `clock(unsigned cycles, int16_t* buf)`, `clock(int16_t* buf, int bufSize)`, `clockDigital(cycles)`, `clockSilent(cycles)`, `setFilter6581Curve/Range`, `setFilter8580Curve`, `enableFilter(bool)`, `setPaddle(x,y)`, `setDacLeakage`, `setOffset6581`, `setDCBRes`, `set6581caps(CapsType)`, `enableStrongPS`, `setNoiseLevel(int)`. Resampler/sampling-method setup was not read in detail: UNCONFIRMED.

## Wrapping in C for WebAssembly (plan, not verified)

- Export a flat C API over `SID`: `sid_create/destroy`, `sid_set_model`, `sid_reset`, `sid_write(reg,val)`, `sid_read(reg)`, `sid_clock(cycles, int16_t* out, max)` returning the sample count, plus setters for the tunables. Use `extern "C"`; whether the sources tolerate `-fno-exceptions -fno-rtti`: UNCONFIRMED.
- Clock strategy: call `clock(cycles, buf)` once per audio quantum after batching register writes with cycle stamps (cycle-exact digi and effects need the stamps).
- The autotools build generates `siddefs-fp.h` and `sidversion.h` from `.in` files; replicate those substitutions by hand or run `./configure` once. `siddefs-fp.h.in` gates `[[likely]]` on C++20 and has C++17/23 variants.

## Toolchain notes (latest at lookup, 2026-12-06)

- Emscripten: latest GitHub release `7.0.2` (2026-12-06, emscripten-core/emscripten). emsdk tags: `7.0.3` (`6f5f24bb9f054458008a460357f4c012f5808513`), `7.0.2`, `7.0.1`. The emsdk 7.0.3 versus emscripten 7.0.2 mismatch is as found and unexplained. emsdk licence: GitHub `NOASSERTION` (UNCONFIRMED).
- wasi-sdk: latest release `wasi-sdk-35` (2026-12-11, read 2026-12-16), licence Apache-2.0 (GitHub SPDX); the project pins it, as Pinned versions says.
- Trade-off (reasoned, not measured): for a pure compute module with an exported C API, wasi-sdk (`--target=wasm32-wasi`, `-O2`, `-Wl,--no-entry`, explicit `--export=` flags) gives a small `.wasm` with no JS glue that any host can instantiate; libc++ availability and exception support must be checked. Emscripten adds JS glue, `AudioWorklet` support and more size overhead.
