# Design: the SID

- **Status:** Done
- **Date:** 2026-12-16
- **Issue:** [#298](https://github.com/NCodeGroup/c64/issues/298), the kickoff of the epic
  [#295](https://github.com/NCodeGroup/c64/issues/295) under E4, [#7](https://github.com/NCodeGroup/c64/issues/7), in
  [ROADMAP.md](../../ROADMAP.md)
- **Authors:** Marcin Polewski

This document is the design of the emulator's SID: the module that holds libresidfp behind the project's C wrapper, what
the wrapper's calls do, the write log and when the core runs the engine, the resampler and the frames, the fixed memory,
and the two blocks a snapshot keeps. It follows [the whole design](emulator-design.md), whose sections 4.5 and 6 it
fixes. Both phases are built: phase 1, the module with ten of its thirteen functions and its tests, and phase 2, the
last three functions, which save and load a state, and everything the core does: its log, its catch-up, its frames, its
two blocks with their `flush()` and `adopt()`, and the changes of model, pan and rate.

A fact about the engine or the build links [resid-fp.md](../references/resid-fp.md), where it has its source. A figure
marked measured is the figure of the date it gives, on x86_64 Linux with wasi-sdk 35.0 and Node.js 26.15.0 on an Intel
Xeon at 2.10 GHz, unless the text beside it names another machine or links the CI job that measured it. The registers
are those of [sid-6581-8580.md](../references/sid-6581-8580.md).

## Summary

The SID is one WebAssembly module, `packages/sid-wasm/dist/sid.wasm`: libresidfp, unmodified, behind a C wrapper of
thirteen functions. It imports nothing, has a fixed memory of 384 pages and holds up to three SIDs clocked together. The
core never calls it per cycle: it appends each CPU write to a log, stamped with the cycle, and calls the module to run
the engine over a stretch of cycles, which applies each write at its stamp and returns stereo `Float32` frames at the
host's sample rate. A snapshot keeps the state the wrapper saves, not the module's memory.

The central decisions:

1. [D1](#d1-an-access-clocks-the-engine-through-its-own-cycle): an access clocks the engine through its own cycle, to
   `clock.cycle + 1`, before it lands.
2. [D2](#d2-a-stamp-counts-cycles-of-the-run-and-one-call-does-a-catch-up): a log entry's stamp counts the run's cycles
   before the write lands, and one call does a catch-up.
3. [D3](#d3-the-wrapper-holds-three-sids): the wrapper holds up to three SIDs, each with a pan.
4. [D4](#d4-the-resampler-is-the-two-pass-sinc-of-the-engine): the resampler is the engine's two-pass sinc, at the
   AudioContext's rate.
5. [D5](#d5-the-memory-is-fixed-at-384-pages): the memory is fixed at 384 pages.
6. [D6](#d6-a-snapshot-keeps-the-saved-state-not-the-memory): a snapshot keeps the saved state, not the memory
   ([ADR-1043](../decisions/1043-a-snapshot-keeps-the-sid-modules-saved-state-not-its-memory.md)).
7. [D7](#d7-a-load-checks-the-state-before-it-changes-anything): a load checks the state before it changes anything.

## Goals and Non-Goals

- **G1.** One module holds the engine, with no import and a fixed memory.
- **G2.** A write lands at its cycle, and one call does each catch-up.
- **G3.** A snapshot restores the SIDs bit for bit in 100,240 bytes.
- **G4.** The same cycles and writes give the same frames, however they are cut into runs.

Non-goals: the ring, the pacing and the AudioWorklet, which are other stories of E4; SIDs at other addresses; VICE's SID
test programs. No trace comparison covers the SID: the oracle's SID is reSID 1.0 and its trace has no SID column ([the
whole design](emulator-design.md), section 11.2).

## Context

[ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md) fixes the loop: a register the CPU writes
in cycle c is first seen by a chip's step of c + 1 ([the whole
design](emulator-design.md#2-order-of-events-within-a-cycle), section 2).
[ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md) fixes the state
blocks, [ADR-1010](../decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md) the build with wasi-sdk,
and [ADR-1043](../decisions/1043-a-snapshot-keeps-the-sid-modules-saved-state-not-its-memory.md) amends it where the
build shows otherwise: the module's memory is never in a snapshot, and the module is a WASI reactor for `wasm32-wasip1`
that imports nothing.

The engine is libresidfp v1.3.0, vendored unmodified under `packages/sid-wasm/vendor/libresidfp/`
([resid-fp.md](../references/resid-fp.md), "Pinned versions"). Its host, libsidplayfp, and the oracle, VirtualC64, clock
it as D1 says. The oracle's own SID is reSID 1.0, so the module's sound is not compared with the oracle's, and the tests
play a known register sequence through the wrapper and compare the SHA-256 of the frames.

## Design

### 1. Shape

```text
the core (phase 2)                    sid.wasm
  write log  --- sid_log_ptr() --->   4,096 entries of 8 bytes
  sid_run(cycles, entries) ------->   the wrapper, packages/sid-wasm/src/sid.cpp
  frames     <-- sid_out_ptr() ----   one to three libresidfp SIDs, clocked together
```

- **The module.** `node tools/build-sid.mjs` compiles the engine's `.cpp` files, all but the facade
  `residfp/residfp.cpp`, `resample/test.cpp` and `version.cc`, and the wrapper's `sid.cpp` and `stubs.cpp`, with the
  wasi-sdk that `tools/toolchains.lock.json` pins, and links them into `packages/sid-wasm/dist/sid.wasm`. The target is
  `wasm32-wasip1`: `--target=wasm32-wasi` compiles and fails to link, since the SDK's libraries are only under that
  target's folder (measured 2026-12-16, [resid-fp.md](../references/resid-fp.md)). The module is a WASI reactor, so it
  exports `_initialize`, which runs the static constructors once and traps when called a second time. The core calls it
  once and instantiates the module with no import object. A build, 20 compiles in turn and a link, takes about 12
  seconds (measured 2026-12-17). It links a module of 69,288 bytes on x86_64 Windows (measured 2026-12-17) and of 69,272
  bytes on CI's x86_64 Linux runner (measured 2026-12-17,
  [job](https://github.com/NCodeGroup/c64/actions/runs/50138026285/job/154602717590)), so the two builds differ (Q5).
- **The exports.** The wrapper names each export with `__attribute__((export_name))` in `sid.cpp`, and `-Wl,--strip-all`
  strips the module, which is the same byte for byte from another source and output folder (measured 2026-12-16). The
  module also exports `memory` and `_initialize`.
- **The stand-ins.** The first `new SID` builds the filter tables on `std::thread` or `std::jthread` under
  `std::call_once`, and `WaveformCalculator.cpp` locks a `std::mutex`. wasip1 has one thread, so the headers `thread`
  and `mutex` in `packages/sid-wasm/src/shim/`, first on the include path, run a thread's function in its constructor
  and make a lock do nothing.
- **The stubs.** `-fno-rtti` builds every file. `-fno-exceptions` fails only on `SID.cpp`, at its three
  `throw SIDError`, each reached only with an enum value out of range, so `SID.cpp` alone is built with exceptions and
  `stubs.cpp` defines `__cxa_allocate_exception` and `__cxa_throw` as traps. `stubs.cpp` also defines the symbols whose
  archive members would link WASI calls, such as `abort` and the C++ runtime's message handler, as traps. The linker
  reads the project's objects before the SDK's archives, so with the two headers and the stubs the module imports
  nothing (measured 2026-12-16).
- **The host.** The module needs bulk memory, non-trapping float-to-int, sign extension and the reference-types encoding
  of `call_indirect`, which the SDK's libc uses (measured 2026-12-16). A host that lacks one fails to instantiate it.
- **The build's exits.** Where the wasi-sdk is missing, `tools/build-sid.mjs` skips the build and exits 0, and the
  page's build then fails, naming the command that builds the module; with `--require-toolchain`, which CI passes, it
  exits 3. An unchanged build prints `build-sid: up to date`. Each object takes its source's place in the list of
  sources into its name, so the engine's `SID.cpp` and the wrapper's `sid.cpp` make two objects on a file system that
  ignores case, as on Windows and macOS.
- **The page.** The page's build carries the module as an asset of its own, served from the page's origin:
  `packages/web/src/app/App.tsx` imports `@ncode-c64/sid-wasm/sid.wasm?url`, which the `exports` of
  `packages/sid-wasm/package.json` map to `dist/sid.wasm`, and Vite copies the module byte for byte into the build's
  `assets/` folder, under a name that holds its hash, as it does the page's other assets. `@ncode-c64/web` depends on
  `@ncode-c64/sid-wasm`, so `pnpm run build` builds the module before the page, and the plugin `ncode-c64:sid-module`
  of `packages/web/vite.config.ts` fails a build that cannot read the module, naming `node tools/build-sid.mjs`. The
  page fetches the module from its URL, compiles it with `WebAssembly.compile` and sends it to the Worker in `init`, as
  `sidModule` ([the whole design](emulator-design.md#5-the-worker-and-main-thread-protocol), section 5), so the core
  reads no URL and calls no browser API; a page that cannot fetch the module shows why and starts no machine. The page
  and its Worker both reach the asset under the isolation headers of
  [ADR-1004](../decisions/1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md).

### 2. The wrapper's API

Phase 1 builds the ten functions that make sound, and phase 2 the last three, which save and load a state.

```c
/* An int result is 0 or the value on success, -1 (SID_ERR_ARGUMENT) for an argument out of range and
   -2 (SID_ERR_NOT_READY) before the first sid_init. A refusal changes nothing. */

/* Makes sid_count SIDs, 1 to 3, on a clock of 900,000 to 1,100,000 Hz and a sample rate of 8,000 to 192,000 Hz. */
int      sid_init(double clock_hz, double sample_rate, int sid_count);
/* Rebuilds each SID's resampler for a rate of 8,000 to 192,000 Hz; the same rate changes nothing. */
int      sid_set_sample_rate(double sample_rate);
/* index 0 to sid_count - 1; model 0 is a 6581, 1 an 8580. */
int      sid_set_model(int index, int model);
/* Each side's gain, 0.0 to 1.0. */
int      sid_set_pan(int index, float left, float right);
/* The paddles that POTX and POTY read, 0 to 255 each. */
int      sid_set_paddles(int index, int x, int y);
/* The reset line: reset() on each SID. */
int      sid_reset(void);
/* The write log, 4,096 entries of 8 bytes (section 3). */
uint8_t* sid_log_ptr(void);
/* The frames sid_run writes, 32,768 frames of two Float32 (section 5). */
float*   sid_out_ptr(void);
/* Runs the first `entries` entries of the log over `cycles` cycles, 0 to 32,768, and returns the frames written. */
int      sid_run(unsigned cycles, int entries);
/* The register's byte, 0 to 255; reg is masked with 0x1f. */
int      sid_read(int index, int reg);

/* The state (phase 2): section 7. */
uint8_t* sid_state_ptr(void);          /* the state region, 100,224 bytes */
int      sid_state_save(void);         /* writes the region and returns its bytes */
int      sid_state_load(int bytes);    /* restores the region's state, or refuses it */
```

The ranges are the constants at the top of `packages/sid-wasm/src/sid.cpp`. `sid_init` and `sid_set_sample_rate` are the
only calls that take a clock or a rate; a call with an argument out of range returns -1 and leaves every SID as it was.
`sid_set_paddles` gives the engine's `setPaddle`, which POTX and POTY (`$D419` and `$D41A`) read. The core calls it for
SID 0 before each CPU read of either register, with the counts of the control ports that CIA 1's PA7 and PA6 select
from the input block's `I_POT1` and `I_POT2` words ([emulator-design.md](emulator-design.md), sections 4.3 and 6).

### 3. The write log and a run

The log is 4,096 entries of 8 bytes at `sid_log_ptr()`, little-endian, which the core writes through typed-array views:

| Offset | Type | Field | Meaning |
| --- | --- | --- | --- |
| 0 | `Uint32` | `cycles` | The stamp: the number of the run's cycles after which the write lands. |
| 4 | `Uint8` | `sid` | The SID's index. |
| 5 | `Uint8` | `reg` | The register; the wrapper masks it with `0x1f`. |
| 6 | `Uint8` | `value` | The byte written. |
| 7 | `Uint8` | reserved | 0 |

`sid_run(cycles, entries)` reads the first `entries` entries in order. For each, it clocks every SID to the entry's
stamp, limited to the run's length and never backwards, then applies the write to the entry's SID; it skips an entry for
a SID that is not there. It then clocks the rest of the run and returns the number of frames it wrote, from frame 0 of
the region at `sid_out_ptr()`. A run of more than 32,768 cycles or a count outside 0 to 4,096 is refused.

A catch-up is one call because the stamps count from the run's start, so the core needs no second call to tell the
module how many entries it wrote (D2). The log's counts, the register and the index are checked in the wrapper, so a bad
log gives a wrong sound and never a write outside the module's memory.

### 4. When the engine runs

The engine is clocked through the cycle of an access before the access lands, to `clock.cycle + 1` (D1). The core, `Sid`
in `packages/core/src/sid/sid.ts`, keeps E, the master cycles the engine has clocked, and:

- **A write** in cycle c appends an entry stamped c + 1 - E and keeps the value in a shadow register. A
  read-modify-write instruction's two writes are two entries.
- **Three cases run the engine.** Slot `SID_FLUSH`, which fires in `runDue(c)` before the chips of cycle c step, runs
  `clock.cycle - E` cycles. A CPU read of any SID register in cycle c runs c + 1 - E cycles, then calls `sid_read`:
  every read needs the engine's present state, since a read of a write-only register returns the bus value, which falls
  to 0 after `0x1d00` cycles on a 6581 and `0xa2000` on an 8580, and POTX, POTY, OSC3 and ENV3 are the read-only
  registers ([resid-fp.md](../references/resid-fp.md), "What the engine does"). The write that fills the log runs
  `c + 1 - E` cycles.
- **A reset, a change of model, pan or rate, and a snapshot** first run the engine to `clock.cycle`, at a cycle
  boundary. `setModel(index, model)`, `setPan(index, left, right)` and `setSampleRate(rate)` then call the module's
  setter and keep the model or the pan in the `SID ` block and the rate in the core; a refusal throws a `RangeError` and
  keeps the value as it was.
- **No run exceeds 32,768 cycles.** `SID_FLUSH` fires at least every 128 frames, at most 17,600 cycles (a rate of 8,000
  Hz and a clock of 1,100,000 Hz), and the engine gives at most one sample for each cycle it clocks, so a run's frames
  fit the output region.
- **The audio block** is `floor(128 * clock / rate)` cycles, 2,627 on the PAL clock at 48,000 Hz, counted from the cycle
  of the power-on or of the last change of rate. The handler of slot `SID_FLUSH` arms the next block from its own cycle,
  and the machine ends the run with `STOP_AUDIO`.
- **The frames** of each run go to a store of 32,768 frames in the core. `takeAudio(out)` moves out the oldest that
  `out` has room for and runs no engine. When nobody takes them, the oldest are dropped and counted. A power-on keeps
  the frames, and no block holds them.
- **A machine has a SID** only once its host gives it the exports of an instance of the module, with `attachSid(engine,
  clockHz, sampleRate)`; the core never names `WebAssembly`. Until then `$D400-$D7FF` are open addresses, slot
  `SID_FLUSH` is never armed and `takeAudio` gives no frame, so a host that blocks WebAssembly runs a silent machine.
- **The Worker** attaches the SID on `init`. The page's Worker entry, `packages/web/src/worker.ts`, gives the shell of
  `packages/core/src/worker/shell.ts` the hook `instantiateSid` of `packages/web/src/machine/sid-instance.ts`, which
  makes an instance of the `sidModule` that `init` carries, with no import object, and calls its `_initialize`; the
  shell then calls `attachSid` with the instance's exports, the machine's clock and the `sampleRate` of `init`. At each
  `STOP_AUDIO` the shell moves the block's frames out with `takeAudio`: while the audio clock paces, it writes them into
  the audio ring, or on the transfer path into its `audio` messages, and while the timer paces, it drops them ([the
  whole design](emulator-design.md#7-pacing-and-drift-control), section 7). On both paths, an `audioClock` with
  `running` true whose rate is not the SID's makes the shell call `setSampleRate` of its machine, which
  `C64ShellMachine` of `packages/core/src/worker/machine.ts` passes to the SID's `setSampleRate` at the cycle boundary
  the machine is at, and drop the frames the SID held at the old rate. A rate outside the engine's range of 8,000 to
  192,000 Hz, which `SID_RATE_MIN` and `SID_RATE_MAX` of `packages/core/src/sid/engine.ts` hold, answers an `error` of
  code `message` before the shell calls the machine, and a rate the engine refuses answers the same; either leaves the
  SID's rate, its frames and the run as they are ([the whole
  design](emulator-design.md#5-the-worker-and-main-thread-protocol), section 5). An `init` without a `sidModule`, a
  shell without the hook, a `sampleRate` that is not a number, a value that is not a module, an instance that fails and
  a rate the engine refuses each leave a silent machine: `init` still answers `ready`, and the Worker posts a `log`
  message of level `warn` that names why.
- **One SID** answers at `$D400-$D7FF`, its 32 registers mirrored through the 1 KB
  ([c64-memory-map.md](../references/c64-memory-map.md)). A write to `$D7FF` reaches the debug cartridge and the SID's
  register 31.
- **A clock or a rate the engine refuses** throws a `RangeError` from `attachSid` and leaves the machine as it was. A
  frame count of `sid_run` outside 0 to 32,768 is limited to that range, and the answer of `sid_read` to 8 bits.

### 5. The resampler and the frames

The resampler is the engine's two-pass sinc (`RESAMPLE`) at the AudioContext's rate, on the machine's exact phi2 (D4).
`setSamplingParameters` makes it: the first pass passes 20 kHz above a rate of 44,000 Hz and 0.45 of the rate below it,
through an intermediate rate of `2 * pass + sqrt(2 * pass * clock * (rate - 2 * pass) / rate)`, about 121 kHz at 48,000
Hz on PAL. Above about 219 kHz on PAL the intermediate rate is below the output rate (computed), so the wrapper takes at
most 192,000 Hz, and at least 8,000 Hz.

The engine's `clock(cycles, buf)` writes at most one mono `int16_t` sample for each cycle and allocates nothing; it adds
its own noise and clips softly. The wrapper turns each sample into a frame of two `Float32` values: the sample over
32,768, times each side's pan, summed over the SIDs and not clipped. The SIDs share the clock and the resampler's setup,
so each gives the same number of samples in a run. Runs of 1, 97, 2,627 and 32,768 cycles over the same cycles and
writes give the same samples (measured 2026-12-16), which is G4.

Each pass steps by `cyclesPerSample`, its rates' ratio in 1024ths of a cycle, truncated, so the output rate is a little
above nominal: 48,011 frames in 985,248 cycles at 48,000 Hz and 44,110 at 44,100 Hz, on the PAL clock of 17,734,475 / 18
Hz (measured 2026-12-16). That is about 0.02% above nominal. The Worker emulates the cycles that give the frames the
sound device consumes, so the machine runs that part slower than the sound card's clock and the sound is about 0.4 of a
cent lower; the worklet's drift control leaves it (Q1).

### 6. Memory

The memory is 384 pages of 65,536 bytes, 25,165,824 bytes, initial and maximum alike, and the module never grows it
(D5). The engine's first `new SID` in an instance builds 21,945,764 bytes of filter tables and 246,072 of pulldown
tables, in about 0.47 seconds (measured 2026-12-16); later SIDs reuse them. The wrapper's own regions are the log,
32,768 bytes, the output, 262,144 bytes, a scratch buffer of mono samples, 65,536 bytes, and the state region, 100,224
bytes.

In a fixed memory the module without its state region needs 344 pages for one SID at 48,000 Hz, 347 for three, and 349
to pass forty rounds of re-initializing and changing the rate over eleven rates from 8,000 to 192,000 Hz; the state
region adds two pages to each, so 351 (measured 2026-12-16, with a prototype of the region). The SDK's allocator,
dlmalloc, stays, since it frees. A second of PAL, 985,248 cycles in runs of 2,627, takes 122 ms for a 6581 at 48,000 Hz
and 94 ms for an 8580 at 44,100 Hz (measured 2026-12-16). Running out of memory is a trap, a
`RuntimeError: unreachable`.

### 7. State and snapshots

Phase 2 built what this section describes. The engine's figures were measured 2026-12-16
([resid-fp.md](../references/resid-fp.md), "What the engine does"), and the blocks follow section 4.5 of [the whole
design](emulator-design.md#45-chip-state-and-snapshots): a 16-byte header, then the fields from the widest element to
the narrowest, as the `SID ` block and the four header fields of `SIDW` lay them out. Each SID's part of `SIDW` is the
module's own layout instead, its engine's bytes before its noise words and its pan, which the core copies whole and
never reads.

`State::saveState` writes 33,384 bytes for a SID that resamples, the 616-byte `State` object and two 16,384-byte rings,
and leaves out the noise generator's two words, and the `State` object keeps each filter's 11-bit cutoff in a byte. The
wrapper's functions add the words, the pans and the clock and rate, keep each filter's whole cutoff in the `State`
object's two fields of the zero-order resampler, at offsets 572 and 576, which a SID that resamples never reads, and
reach the words, the cutoffs and the private fields they need through explicit template instantiations, with no change
to the vendored headers. `State::saveState` copies a local `State` object whole, its padding and the fields of the
resamplers a SID that resamples doesn't use included, so `tools/build-sid.mjs` builds `State.cpp` alone with
`-ftrivial-auto-var-init=zero`, which zeroes those bytes, and every save of one state gives the same bytes.
`sid_state_ptr()` returns the state region, `sid_state_save()` writes it and returns its bytes, and
`sid_state_load(bytes)` restores it.

`SID `, version 1, 144 bytes, holds what the core keeps outside the engine:

| Offset | Type | Field | Meaning |
| --- | --- | --- | --- |
| 0 | header (16 bytes) | | FourCC `SID `, version 1, length 144 |
| 16 | `Float32` x 6 | `pan` | Left, then right, for each SID. |
| 40 | `Uint8` | `count` | The number of SIDs, 1 to 3. |
| 41 | `Uint8` x 3 | `model` | Each SID's model, 0 for a 6581, 1 for an 8580. |
| 44 | `Uint8` x 96 | `regs` | The last value written to each register, 32 for each SID. |
| 140 | `Uint8` x 4 | reserved | 0 |

`SIDW`, version 1, 100,240 bytes, holds the state region's image, 100,224 bytes, after its header:

| Offset | Type | Field | Meaning |
| --- | --- | --- | --- |
| 0 | header (16 bytes) | | FourCC `SIDW`, version 1, length 100,240 |
| 16 | `Float64` | `clock` | The clock in Hz the SIDs run on. |
| 24 | `Float64` | `sampleRate` | The sample rate in Hz of the resamplers. |
| 32 | `Uint32` | `count` | The number of SIDs, 0 to 3. |
| 36 | `Uint32` | `engineBytes` | 33,384, the engine's bytes for each SID. |
| 40 + 33,400 i | 33,384 bytes | `engine` | SID i's `State::saveState`. |
| 33,424 + 33,400 i | `Uint32` and `Int32` | `noise` | The noise generator's two words, which the engine leaves out. |
| 33,432 + 33,400 i | `Float32` x 2 | `pan` | SID i's left and right pan. |

The bytes after the last SID are zero. In the table, i is the SID's index, so SID 0's engine bytes start at 40, and each
SID takes 33,400 bytes. A `SIDW` whose `count` is 0 is the power-on image.

Neither block holds the log or E. `flush()` runs the engine to `clock.cycle`, which empties the log, calls
`sid_state_save` and copies the region into `SIDW`, zero after the last SID, and throws where the module answers a size
other than the header and one to `SID_MAX` SIDs, which `packages/core/src/state/layout.ts` sets to 3. The `SID ` block
is the home of its fields and needs no flush. `adopt()` first checks both blocks' headers, the `SID ` block's count, 1
to `SID_MAX`, its models and its pans, 0 to 1, and that a `SIDW` that holds SIDs holds as many as the `SID ` block, on
the machine's clock, and refuses a block that fails, changing nothing. It then loads the blocks as below, drops the log
and sets E to `clock.cycle`, and the frames held stay.

**Loading** a `SIDW` whose count is 0 means `sid_init` on the machine's clock and the host's rate, then the models, the
pans and each shadow register as a write, in a run of no cycles. Otherwise the core first calls `sid_set_sample_rate`
with the host's rate, so a rate the module refuses fails the adopt before the load replaces the SIDs. It then copies the
image to `sid_state_ptr()` and calls `sid_state_load(24 + count * 33,400)`, which refuses, changing nothing, a state
whose sizes, pans or engine fields do not fit (D7), and else recreates the SIDs at the saved clock and rate and restores
them with their noise words and whole cutoffs. The engine's model sits at offset 12 of a SID's `State` object, the
combined waveforms at 16, the clock at 552, the rate at 560 and the resampling method at 568; the wrapper checks each
against the values it accepts, which `State::restoreState` would pass to setters that throw or allocate. It also checks
each field the engine uses as an index against the range the engine's own code keeps it in: each voice's accumulator and
ring modulation mask, at offsets 156 and 72, within 24 bits, its waveform output and its triangle and sawtooth pipeline,
at 144 and 180, within 12 bits, its attack, decay and release, at 384, 387 and 393, and each filter's volume, at 434,
within 4 bits, each filter's whole cutoff, at 572 and 576, within 11 bits and with the low byte the engine keeps at 432,
and each resampler's ring index, at 588, within 0 to 2,047, and its sample offset, at 596, not negative. The core then
calls `sid_set_sample_rate` with the host's rate again, which the module took before the load. The snapshot header's
SHA-256 of the module guards the load first, since the engine's state is the build's: `residfp.h` says the state "is not
portable across different builds".

`test/sid/sid-state.test.ts` checks that a state saved after the known register sequence continues bit for bit in a new
instance, for two SIDs of different models and pans, also after a write to FC LO, and that `sid_state_load` refuses each
state this section names, changing nothing. `test/sid/sid-core-snapshot.test.ts` checks that the core's SIDs, an 8580 at
pan 0.5 and 0.25, continue bit for bit on a new instance after `flush()` and `adopt()`, and
`test/sid/sid-core-state.test.ts` checks each refusal of the two on a stand-in for the module.

### 8. Power-on and reset

A new libresidfp `SID` is an 8580 with its filter on, and its accumulators start at `$555555`. `sid_init` makes each SID
a 6581 with its filter on, combined waveforms `AVERAGE`, resampling at the host's rate and pan 1 and 1, and calls the
four filter setters the engine's `State::saveState` needs, `setFilter6581Curve(0.5)`, `setFilter6581Range(19.0 / 39.0)`,
`setFilter8580Curve(0.5)` and `set6581caps(CAPS470)`, since the engine leaves those fields unset until they run. The
values are the constructor's own, and a second of samples hashes the same with and without the calls (measured
2026-12-16). The 6581's range and capacitors belong to one object that all SIDs share. `sid_init` discards every SID and
makes new ones, so the core calls it for a power-on, with the machine's clock, the host's rate and the SID count of the
configuration, then sets each model and pan. An instance's first call builds the tables (section 6).

`sid_reset` is the reset line: it calls `reset()` on each SID, after the core has run the engine to `clock.cycle`. The
engine's `reset()` does not restart the noise generator, so a reset leaves the noise as it is. When the module traps,
the call into it throws a `RuntimeError`, which neither `Sid` nor `C64Machine` catches: it reaches the host's call into
the core, and the core makes no new instance. In the Worker, a trap while the machine runs stops the pacer, makes the
run state 4 and posts an `error` of code `internal` with the trap's text, as any exception there does ([the whole
design](emulator-design.md#5-the-worker-and-main-thread-protocol), section 5), and so does a trap in a `reset`, in a
power-on or in the change of rate of an `audioClock`, so no run goes on in the instance that trapped. A trap in the
`attachSid` of `init` leaves a silent machine and a `log` message (section 4). The Worker keeps the `sidModule` of an
`init` whose SID attached and the rate the SID has, which is the `sampleRate` of `init` until an `audioClock` gives the
SID another (section 4), and which a trap in that change of rate leaves as it was; while the instance is spent, an
`audioClock` changes that rate alone, and one whose rate is outside the engine's range answers an `error` of code
`message` and leaves that rate as it was, as while the instance runs, so the next instance attaches at a rate the engine
takes. Once it has answered an exception with an `error` of code `internal`, from a run or from a command, its next
`power` with `on` first makes a new instance with its hook and attaches it on the machine's clock at that rate, then
powers the machine on, so the SIDs power on in an instance that never trapped, and the old instance is dropped. The
Worker cannot tell a trap from another exception, so it makes a new instance after any of them, whose first `sid_init`
builds the tables again (section 6). Where the hook or `attachSid` fails, the `power` answers an `error` of code
`internal` that names why and changes nothing, and the next `power` with `on` tries again. A Worker whose `init`
attached no SID makes none.

## Security Analysis

| Threat | Mitigation | What remains |
| --- | --- | --- |
| A damaged or hostile SID state in a snapshot | The module's hash is checked first, and the wrapper checks the state before it changes anything (D7) | A wrong sound, or a trap inside the module's own memory, which ends that instance |
| A bad log | The counts are bounded, the register is masked and the index is checked | A wrong sound |
| A wrong answer from the module | The core limits the frames to 32,768 and a read to 8 bits | A wrong sound |

## Failure Modes

| Failure | Impact | Detection | Response |
| --- | --- | --- | --- |
| The wasi-sdk is missing | No module, and no page | `tools/build-sid.mjs` says so; with `--require-toolchain` it exits 3 | CI fails; a local `pnpm run build` fails at the page's build, which names `node tools/build-sid.mjs`, and the tests in `test/sid/` and `test/web/page-browser.test.ts` skip, or fail where `CI` is `true` |
| The page cannot fetch the module | No machine | The fetch fails or answers a status other than a success | The page shows the module's URL and why, and starts no machine |
| The module traps | The instance ends | A `RuntimeError` | Neither `Sid` nor `C64Machine` catches it, and the core makes no new instance. In the Worker, a trap while the machine runs makes the run state 4 and posts an `error` of code `internal`; its next power-on makes a new instance and attaches it first, or answers an `error` of code `internal` and changes nothing where it cannot (section 8) |
| A host lacks a feature the module needs | No SID | The page's compile fails | The page shows why and starts no machine |
| The Worker cannot attach the SID | No SID | A `log` message of level `warn` that names why: no `sidModule`, no hook, no `sampleRate`, not a module, a failed instance or a refused rate | The machine runs silent, and `init` still answers `ready` (section 4) |
| A snapshot is of another build of the module | The load is refused | The snapshot header's hash differs | The load names the hash |

## Decisions

### D1. An access clocks the engine through its own cycle

Options: clock the engine through the access's own cycle, to `clock.cycle + 1`, before the access lands, as libsidplayfp
and VirtualC64 do; or clock one cycle less, as VICE does.

Chosen: the first. For a CPU access in the cycle numbered N from 1, libsidplayfp v3.2.0 clocks the engine N cycles, the
access cycle included, then applies the access; VirtualC64 v6.2 does the same with its reSID 1.0; VICE 3.10.0's x64sc
clocks N - 1 ([resid-fp.md](../references/resid-fp.md), "When a host clocks the engine", read 2026-12-16). The engine's
own host and the oracle agree, and the whole design already has a write of cycle c first seen in c + 1. The core's cycle
c is the (c + 1)th, so the engine is clocked to `clock.cycle + 1`.

### D2. A stamp counts cycles of the run, and one call does a catch-up

Options: a stamp that counts the run's cycles before the write lands, with the entry count in `sid_run`; or a separate
call that sets the entry count before the run.

Chosen: the first. The stamp is the number of the run's cycles after which the write lands, so a catch-up is one call
and the module never reads an absolute cycle.

### D3. The wrapper holds three SIDs

Options: one SID; up to three, clocked together, each with a pan.

Chosen: up to three. The log, the state and the blocks' sizes depend on it, so the wrapper fixes it; SIDs at other
addresses stay with their own story.

### D4. The resampler is the two-pass sinc of the engine

Options: `DECIMATE`, a cheaper method that aliases; `RESAMPLE`, the engine's two-pass sinc.

Chosen: `RESAMPLE`, at the AudioContext's rate, 8,000 to 192,000 Hz, on the machine's exact phi2, so the engine's output
rate is nominal to within about 0.02% (section 5). Frames are interleaved stereo `Float32`: a sample over 32,768 times
each side's pan, summed over the SIDs and unclipped.

### D5. The memory is fixed at 384 pages

Options: a memory that grows; a fixed memory of 384 pages.

Chosen: the fixed memory. Three SIDs under re-initialization and rate changes need 351 pages with the state region
(section 6), and 384 leaves room. The host allocates one size at instantiation, and the module has no path that grows
it.

### D6. A snapshot keeps the saved state, not the memory

Options: copy the memory whole, 25 MB for each snapshot of a rewind ring; keep the wrapper's saved state.

Chosen: the saved state. `SIDW` is 100,240 bytes and `SID ` 144, and a load recreates the SIDs
([ADR-1043](../decisions/1043-a-snapshot-keeps-the-sid-modules-saved-state-not-its-memory.md), which amends
[ADR-1010](../decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md) in that, in the target's name,
the entry point and the import object).

### D7. A load checks the state before it changes anything

Options: trust the snapshot, since its header's hash guards the module; or check the state first.

Chosen: the check. `sid_state_load` checks the sizes, the pans and the engine's model, combined waveforms, clock, rate
and resampler before it changes a SID, since `State::restoreState` passes them to setters that throw or allocate, and
each engine field that the engine uses as an index and keeps in a range its own code fixes, the whole cutoffs among
them, since a value outside that range would write outside a resampler's ring or read outside a table. The filter's
analogue state, whose range follows from the circuit and not from a mask, and the engine's flags are not checked: a
value the engine never saves there gives a wrong sound or a trap. Any other failure in the module is a trap.

## Open Questions

- **Q1.** How the pacing's drift control absorbs an output rate about 0.02% above nominal (section 5). Decided:
  [ADR-1048](../decisions/1048-the-worklet-steers-by-the-highest-fill-and-the-page-switches-the-audio.md): it does not,
  and nothing accumulates. The surplus shows as a machine that runs about 0.02% slower than the sound card's clock, and
  the ratio rests at 1 ([the whole design](emulator-design.md), section 7).
- **Q2.** The cost on the reference devices: 122 ms for a second of PAL on a 6581 was measured on one Xeon only (section
  6). Settled by the first run of the module on those devices.
- **Q3.** What the core does where no module is loaded, as when the host blocks WebAssembly. Settled: a machine has no
  SID until its host attaches one, and runs silent without, and the Worker then posts a `log` message that names why
  (section 4).
- **Q4.** A state that survives a new build of the module, before 1.0.0. Today a snapshot is tied to one build, and the
  project is pre-release.
- **Q5.** The build on macOS was not run. On x86_64 Windows, with the same wasi-sdk 35.0 and Node.js 26.15.0, it links a
  module of 69,288 bytes (measured 2026-12-17), whose frames hash as Linux's do in `test/sid/`. On CI's x86_64 Linux
  runner, `ubuntu-latest` on image ubuntu-26.04 version 20261214.36.1, with the same wasi-sdk and Node.js, it links a
  module of 69,272 bytes, which the step `Build the SID module` of the `build-and-test` job prints (measured 2026-12-17,
  [job](https://github.com/NCodeGroup/c64/actions/runs/50138026285/job/154602717590)), and its frames hash as the tests
  in `test/sid/` expect. The two builds' bytes differ, and with them the hash of the module that a snapshot's header
  is to keep, so the load is to refuse a snapshot that the other build saved (Failure Modes); why their bytes differ
  is unknown.
- **Q6.** Only V8 ran the hash of the frames the tests compare, so whether another engine's float arithmetic gives the
  same bytes is unknown.
- **Q7.** Which of the engine's tunables, such as the filter curves, the DAC leakage and the noise level, the page
  offers.

## Rollout and Phases

| Phase | Epic | Builds from this document |
| --- | --- | --- |
| 1. This document and the module (built) | [#295](https://github.com/NCodeGroup/c64/issues/295) | Sections 1 to 3, 5, 6 and 8, the ten sound functions |
| 2. The wrapper's state functions, and the core's log, catch-up and blocks (built) | [#295](https://github.com/NCodeGroup/c64/issues/295) | Sections 4 and 7 |

Both phases are stories of the epic #295, under E4, [#7](https://github.com/NCodeGroup/c64/issues/7), and both are
built: `packages/core/src/state/layout.ts` holds the layout of the two blocks, 144 and 100,240 bytes, and `Sid`'s
`flush()` and `adopt()` write and read them.

## References

- [The whole design](emulator-design.md), sections 2, 4.5 and 6.
- [ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md),
  [ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md),
  [ADR-1010](../decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md) and
  [ADR-1043](../decisions/1043-a-snapshot-keeps-the-sid-modules-saved-state-not-its-memory.md).
- [resid-fp.md](../references/resid-fp.md) and [sid-6581-8580.md](../references/sid-6581-8580.md).
