# Design: NCode C64, the emulator as a whole

- **Status:** Accepted
- **Date:** 2026-12-06
- **Issue:** the epics E1 to E9 that [ROADMAP.md](../../ROADMAP.md) links
- **Authors:** Marcin Polewski

This document describes the design every epic builds to. A part of it is built once its epic under
[Rollout and Phases](#rollout-and-phases) is closed. Each chip has a design document of its own, written by its epic's
kickoff story; the CPU's is `docs/designs/cpu.md`, the VIC-II's `docs/designs/vic-ii.md` and the SID's
`docs/designs/sid.md`. Where this document and [the original brief](emulator-prompt.md) differ, this document and the
decision records win.

Every claim about hardware names its source summary in [docs/references/](../references/). A fact a summary marks
UNCONFIRMED is treated as unknown: the design works for either answer and says which story settles it.

## Summary

NCode C64 is a Commodore 64 emulator for the web, exact to the cycle. Its core is TypeScript that runs as plain
JavaScript in a dedicated Worker; the SID is libresidfp compiled to WebAssembly; the page is React and MUI and only
draws, plays sound and collects input. One master clock steps every chip once per cycle, the audio device's clock paces
the machine, and a second emulator, VirtualC64, serves as the oracle the core's traces are compared with.

The central decisions, each a decision record:

1. [ADR-1000](../decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md): GPL-3.0-or-later.
2. [ADR-1001](../decisions/1001-the-core-is-typescript-and-the-sid-is-cpp-compiled-to-webassembly.md): TypeScript
   core, WebAssembly SID.
3. [ADR-1002](../decisions/1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md): a
   Worker, shared memory, and a transfer fallback.
4. [ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md) and
   [ADR-1022](../decisions/1022-the-loop-steps-the-chips-in-the-oracles-order.md): the timing model.
5. [ADR-1004](../decisions/1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md):
   hosting and headers.
6. [ADR-1005](../decisions/1005-the-audio-clock-paces-the-machine.md),
   [ADR-1044](../decisions/1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md),
   [ADR-1045](../decisions/1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md),
   [ADR-1046](../decisions/1046-the-transfer-path-paces-by-the-frames-the-worklet-still-holds.md) and
   [ADR-1049](../decisions/1049-the-worklet-steers-by-the-highest-fill-and-the-page-switches-the-audio.md): pacing by
   audio, the ring's clear, the audio loop, the transfer path's pacing, and the worklet's drift control with the page's
   audio.
7. [ADR-1006](../decisions/1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md): video.
8. [ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md): the
   state layout.
9. [ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md) and
   [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md): porting and where upstream
   code lives.
10. [ADR-1010](../decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md): toolchains.
11. [ADR-1011](../decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md),
    [ADR-1012](../decisions/1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md) and
    [ADR-1013](../decisions/1013-library-programs-are-fetched-at-build-time-from-a-locked-manifest.md): ROMs, the
    Open ROMs profile and the program library.
12. [ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) and
    [ADR-1015](../decisions/1015-a-benchmark-gates-the-average-frame-time.md): the oracle and the benchmark gate.
13. [ADR-1016](../decisions/1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md): model
    routing and planning tiers.

## Goals and Non-Goals

- **G1.** Every chip is exact to the cycle: the core's trace equals the oracle's on the test programs, and the test
  suites under [The reference oracle](#11-the-reference-oracle-and-the-test-suites) pass.
- **G2.** The machine runs at its own speed, never faster: 50.1245 frames a second on PAL, 59.8261 on NTSC and 60.9928
  on old NTSC ([clocks-and-video-standards.md](../references/clocks-and-video-standards.md)), with no dropped or doubled
  frame of emulation and no audible crackle.
- **G3.** The average emulation time per frame is under 25% of a frame's time on an iPhone 11 and a Pixel 6a.
- **G4.** The page works with and without cross-origin isolation, and both paths are tested.
- **G5.** A visitor without ROMs can play a library program in one click.
- **G6.** Another page can embed the emulator and supply programs, disks and ROMs.

Non-goals: other Commodore machines, netplay, a built-in assembler, printers, modems, RS-232, IEEE-488 drives, warp
mode, run-ahead and any speed above real time.

## Context

The repository holds the project template's files and no product code. The brief fixes thirteen architecture decisions
"from studying VICE, VirtualC64 and ty64"; the source summaries in `docs/references/` correct several of its
assumptions, and the records carry each correction:

- VirtualC64's core is `VCCore/` at v6.2, it has a `VC64Headless` CMake target, and its files carry the dual header
  `GPL-3.0-or-later OR MPL-2.0`, with Peddle under MIT ([virtualc64.md](../references/virtualc64.md),
  [peddle.md](../references/peddle.md)).
- reSIDfp's engine is libresidfp v1.3.0, a repository of its own, GPL-2.0-or-later
  ([resid-fp.md](../references/resid-fp.md)).
- VICE's `COPYING` is GPL-2.0; "or any later version" is confirmed for the 526 source files an audit of their
  headers covers ([vice.md](../references/vice.md)).
- VICE's test programs and Lorenz's suite come from a mirror with no licence file
  ([vice-testprogs.md](../references/vice-testprogs.md), [lorenz-suite.md](../references/lorenz-suite.md)).
- Open ROMs' BASIC stops BASIC programs, and it has no drive ROM ([open-roms.md](../references/open-roms.md)).
- ty64 publishes no source and no licence ([ty64.md](../references/ty64.md)): nothing from it is used.

## Design

### 1. Components

```
 main thread (packages/web, packages/embed)              emulator Worker (packages/core)
 +--------------------------------------------+          +------------------------------------------------+
 | React + MUI pages, settings, ROM manager   |  msgs    | worker shell: protocol, pacer, publisher       |
 | input collector -> input block ------------+--------->|   Machine                                      |
 | presenter (WebGL2) <- video triple buffer <+----------+     clock + scheduler                          |
 | performance panel <- status block <--------+----------+     CPU 6510 -- bus/PLA -- RAM, ROMs, colour   |
 +--------------------------------------------+          |     VIC-II, CIA1, CIA2, SID proxy              |
 audio thread (AudioWorklet, packages/web)               |     keyboard/joystick, cartridge port, tape    |
 +--------------------------------------------+          |     1541 x2: 6502, VIA x2, GCR head, disk      |
 | ring reader, drift controller, resampler <-+----------+   SID engine (packages/sid-wasm, WebAssembly)  |
 +--------------------------------------------+  audio   +------------------------------------------------+
                                                 ring
```

Packages, in a pnpm workspace:

| Package | Holds | Depends on |
| --- | --- | --- |
| `packages/core` (`@ncode-c64/core`) | The machine, the worker shell, the headless runner, the trace writer, the shared layouts and protocol types. No DOM: it runs in Node and in a Worker. | `sid-wasm`'s built module, loaded by its host |
| `packages/sid-wasm` (`@ncode-c64/sid-wasm`) | The C++ wrapper in `src/`, libresidfp under `vendor/libresidfp/`, and the module `dist/sid.wasm`, which `tools/build-sid.mjs` builds. | nothing at run time |
| `packages/web` (`@ncode-c64/web`) | The React app, the presenter, the AudioWorklet processor, the ROM manager, the library, the embed page. | `core`'s typed API and protocol, and `sid-wasm`'s built module, which the page's build carries as an asset |
| `packages/embed` (`@ncode-c64/embed`) | The host-side client of the embedding API: an ES module with no dependency, and the message types the embed page shares. | nothing |
| `tools/` | Node `.mjs` scripts: fetches, the trace comparison, the benchmark gate; `tools/oracle/` holds the oracle's runner and patch set. | — |
| `test/` | Harnesses that span packages: Harte, Dormann, Lorenz, VICE test programs, oracle comparisons. | `core` |

`core` exports three entry points: `@ncode-c64/core` (the `Machine` API, for Node and tests), `@ncode-c64/core/protocol`
(message types, shared-memory layouts and the pure functions that read and write them: the video triple buffer's publish
and take, and the input block's sequence lock) and `@ncode-c64/core/worker` (`startWorker`, which serves the protocol on
the scope of the Worker it runs in, with the options its host gives, such as the hook that makes the SID module's
instance, since the core never names WebAssembly; the page's Worker entry, `packages/web/src/worker.ts`, calls it).
`web` imports the last two and never a chip.

The `Machine` API, which the worker shell, the headless runner and the tests all use:

```ts
interface Machine {
  readonly cycle: number;                       // master cycle counter
  configure(config: MachineConfig): void;      // model, CIA and SID models, drives; takes effect at the next power-on
  setRoms(roms: RomSet): void;
  powerOn(): void;                              // RAM pattern, chip reset state, then reset()
  reset(): void;
  run(maxCycles: number): number;               // runs until a stop condition; returns a StopReason bitmask
  readonly frame: Uint8Array;                   // the back buffer the VIC-II is drawing into
  takeAudio(out: Float32Array): number;         // moves produced stereo frames out; returns the frame count
  setInput(words: Int32Array): void;            // the input block of section 4.3, latched at the next cycle boundary
  attach(slot: MediaSlot, image: Uint8Array, options: AttachOptions): void;
  detach(slot: MediaSlot): void;
  poke(address: number, bytes: Uint8Array): void;   // writes RAM directly, bypassing the bus (injection, tests)
  save(): Uint8Array;                           // snapshot, section 4.5
  load(snapshot: Uint8Array): void;
  trace(sink: TraceSink | null, columns: number): void;
}
// StopReason bits: 1 budget spent, 2 frame complete, 4 audio block ready, 8 CPU jammed, 16 debug cartridge written,
// 32 breakpoint.
```

### 2. Order of events within a cycle

One master cycle is one phi2 period: 1/985,248.61 s on PAL and 1/1,022,727.27 s on NTSC
([clocks-and-video-standards.md](../references/clocks-and-video-standards.md)). The hardware facts the order rests
on:

- "The VIC accesses in the first phase (phi2 low), the processor in the second phase (phi2 high)"
  ([vic-ii-bauer.md](../references/vic-ii-bauer.md)).
- The bad line condition is evaluated "at the negative edge of phi0 at the beginning of the cycle"
  ([vic-ii-bauer.md](../references/vic-ii-bauer.md)).
- BA goes low three cycles before the VIC takes the bus; in those cycles the processor "may do write accesses, stops on
  first read", and RDY is ignored during writes ([vic-ii-bauer.md](../references/vic-ii-bauer.md),
  [6510-cpu.md](../references/6510-cpu.md)).
- A CPU read of `$D000-$DFFF` while BA is low selects RAM, not I/O, so a stalled read acknowledges nothing
  ([c64-pla.md](../references/c64-pla.md), [c64-memory-map.md](../references/c64-memory-map.md)).
- The CPU samples NMI and IRQ during phi2 of each cycle, and the internal signal rises in phi1 of the next
  ([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)).
- A CIA raises its interrupt one phi2 clock after the underflow, and its timers start two clocks after the start bit
  is set ([cia-6526.md](../references/cia-6526.md)).

The loop, for master cycle `c`:

| Step | What runs | Notes |
| --- | --- | --- |
| 0 | `if (c >= clock.nextDue) clock.runDue(c)` | Sparse events fire before any chip steps. |
| 1 | `cia1.cycle()`, `cia2.cycle()` | Timers, the delay pipelines as shifted bitmasks, the IRQ and NMI lines. |
| 2 | `vic.cycle()` | Phase 1: raster counter and compare, bad line condition, the phi1 access (p, s, r, g or idle), BA for this cycle, the IRQ line. Then its own phase-2 access (c or s) when it holds the bus, and the cycle's 8 pixels. The byte of the phi1 access is latched as the bus's last VIC byte. |
| 3 | `cpu.cycle()` | One bus access through the PLA. With RDY low, a read cycle does nothing and repeats; a write proceeds. At its end the CPU samples the IRQ and NMI lines. |
| 4 | drive clocks | Drive 8, then drive 9. Section 2.1. |
| 5 | `expansion.cycle()`, then `cpu.sampleLines()` | Only while a cartridge or the REU asks for a per-cycle step. It sees the CPU's access of this cycle. The CPU then samples the IRQ and NMI lines again, so a line the expansion port changes in cycle `c` is seen by a poll in `c + 1`. |
| 6 | `clock.cycle = c + 1` | The counter holds the number of cycles completed. |

The order is that of VirtualC64's `C64::executeCycle` at the oracle's pinned commit
([virtualc64-c64-loop.md](../references/virtualc64-c64-loop.md); [ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md),
[ADR-1022](../decisions/1022-the-loop-steps-the-chips-in-the-oracles-order.md)).

The CIAs and the VIC-II step before the CPU within the cycle, so a register the CPU reads in cycle `c` shows the chip
after its step of `c`, and a register the CPU writes in cycle `c` is first seen by the chip's step of `c + 1`. The
ported delay pipelines are calibrated to that convention. The expansion port steps after the CPU, so it sees a write
of cycle `c` in its step of `c`. The CPU's IRQ and NMI latches hold the lines as they are after the last step of the
cycle that can change them: the CPU samples them at the end of `cpu.cycle()`, and again in `cpu.sampleLines()` after
the expansion port's step. The drives hold no bit of either line. So a line any source pulls in cycle `c` is seen by
a poll in `c + 1`
([ADR-1027](../decisions/1027-the-cpu-samples-its-interrupt-lines-after-the-cycles-last-step.md)).

The loop keeps four forms of its own:

- (a) each CIA is stepped by a direct call every cycle, where the oracle steps an awake CIA through an event it
  reschedules every cycle and lets an idle one sleep (ADR-1003: sleeping is "a measured optimization");
- (b) the counter is incremented at the end of the cycle, so the work of cycle `c` sees `clock.cycle === c`, `cycle`
  counts completed cycles and the first cycle run is cycle 0, where the oracle increments `cpu.clock` first and its
  counter reads one more during the same work (an event scheduled "one cycle from now" fires at the start of the next
  cycle in both);
- (c) every sparse event fires before the CIAs step, where the oracle services its two CIA events first and its other
  events after them. No event the machine has shows the difference: both runners apply an injection, a `keys` and a
  `reset` event before the cycle (section 11.3); the oracle's time-of-day increment is no scheduler event and falls
  between two cycles; and the processor port's fade, for which the oracle has no slot, changes no state a CIA reads. A
  story that gives another slot a handler compares that slot's order in a start state of its own when the oracle
  services its counterpart after the CIAs and the handler changes a pin or a port line a CIA's step reads;
- (d) the mains' pulses on the CIAs' TOD pins are the events `TOD1` and `TOD2`, in two firings a pulse, from power-on
  and whether the clock runs or not. In the cycle a pulse is due, the event stores `Vic.cyclesToNextLine()` in the
  CIA's `todLate` and schedules itself for the first cycle of the next raster line. In that cycle, before any chip
  steps, the CIA's divider takes the pulse, a tenth passes when the divider says so, the alarm is compared and the
  next pulse is due 19,705 cycles after the due cycle. So a pulse is counted 1 to 63 cycles after its due cycle on
  the 6569 and the pulses do not drift. The divider is VICE's and no write or reset moves the pulses, where the oracle
  times a tenth from the write that starts the clock: VICE's `CIA/tod/hzsync1.prg`, `hzsync3.prg` and `hzsync6.prg`
  overrule it ([ADR-1025](../decisions/1025-the-time-of-day-ticks-in-the-first-cycle-of-a-raster-line.md),
  [ADR-1029](../decisions/1029-the-time-of-day-counts-the-mains-pulses-through-vices-divider.md),
  [vice-cia-tod.md](../references/vice-cia-tod.md)).

The order is read from the oracle's source, and the twenty-six scope `c64` comparisons of section 11.4 hold it and forms
(a) and (b) over every chip's columns; `c64-cia1-tod` and `c64-cia2-tod` hold the time of day up to its first tenth,
where (d) leaves the oracle, and `c64-cia1-tod-alarm` and `c64-cia2-tod-alarm` hold its alarm, raised by a write while
the clock stands still; the CIA's tests and VICE's `CIA/tod` programs hold (d), and (c) holds for the events the machine
has. Scope `cpu` runs no chip but the CPU. A VICE test program the order fails overrules the oracle, as ADR-1014 says:
the harness of [#64](https://github.com/NCodeGroup/c64/issues/64) runs VICE's `CIA/tod` and `CIA/irqdelay` programs and
the 19 lines of `interrupts/irqdma`, which time a CIA's IRQ or NMI under sprite DMA and which `test/vice/programs.txt`
expects to pass, and `VICII/rasterirq` holds one program, `VICII/rasterirq/rasterirq_hold.prg`, which
`test/vice/vicii.txt` runs by screenshot and expects to show its reference
([vice-testprogs.md](../references/vice-testprogs.md)).

No comparison holds the expansion port's step or the sample after it: neither runner steps the expansion port in
scope `c64` (section 11.1), and no start state plugs a cartridge. The cycle of ADR-1027 is read from the oracle's
source ([virtualc64-c64-interrupts.md](../references/virtualc64-c64-interrupts.md), "The expansion port") until the
story of E7 ([#10](https://github.com/NCodeGroup/c64/issues/10)) that gives the expansion port its step compares an
REU's interrupt in a start state.

The VIC-II is called once per cycle and has no hook after the CPU's access. A register write reaches it through
`write()`, inside the CPU's step, which changes the register state at once; the VIC-II's next step acts on it
([the VIC-II's design](vic-ii.md), section 11).

Lines between chips are numbers in the clock's state, one bit per source, so a wired-OR is a comparison with zero:

- `irqLine`: bit 0 VIC-II, bit 1 CIA1, bit 2 expansion port.
- `nmiLine`: bit 0 CIA2, bit 1 RESTORE key, bit 2 expansion port.
- `baLow`: bit 0 VIC-II, bit 1 expansion port (DMA).

The sources of each line are from [6510-interrupt-timing.md](../references/6510-interrupt-timing.md) and
[c64-keyboard-matrix.md](../references/c64-keyboard-matrix.md).

The hot loop exists twice, as `runPlain` and `runTraced`, so tracing costs nothing when it is off. Both follow
"Performance rules for the core's hot path" in the brief.

A run stops after the cycle in which a stop condition arose. Frame complete is the cycle whose VIC-II step moved to
cycle 1 of line 0. Power-on leaves the VIC-II at cycle 63 of line 311 ([the VIC-II's design](vic-ii.md), section 12),
so the first cycle after a power-on completes a frame of one cycle, and a harness that counts frames runs it first.
"CPU jammed" stops every run while the CPU is jammed. With the debug cartridge plugged in, a write to its register,
`$D7FF` while I/O is mapped, stops the run with "debug cartridge written", and the machine keeps the byte until the
next power-on ([vice-testprogs.md](../references/vice-testprogs.md)).

#### 2.1 The 1541's clock ratio

The drive's 6502 runs on its own clock, nominally 1 MHz, not locked to the C64's
([clocks-and-video-standards.md](../references/clocks-and-video-standards.md); the summary marks the 1 MHz figure and
the crystal divisors UNCONFIRMED against a primary source, and E6's kickoff confirms them before the ratio ships).

Each C64 cycle adds `NUM` to an integer accumulator per drive; while the accumulator is at least `DEN`, it subtracts
`DEN` and steps the drive one cycle (its 6502, both VIAs, the head). Integers keep the ratio exact, with no drift:

| Machine | C64 clock | Drive cycles per C64 cycle | `NUM` / `DEN` |
| --- | --- | --- | --- |
| PAL | 17,734,475 / 18 Hz | 18,000,000 / 17,734,475 ≈ 1.014972 | 720000 / 709379 |
| NTSC, old NTSC | 14,318,181.8 / 14 Hz | 14,000,000 / 14,318,181.8 ≈ 0.977778 | 44 / 45 |

`NUM` and `DEN` are fields of the machine's configuration: the product uses the values above, and an oracle comparison
that includes the drive uses the oracle's ratio when it differs. A drive cycle that falls inside a C64 cycle runs after
the CPU's step of that cycle, so each side sees the other's serial bus lines at most one cycle late. A drive that is
switched off costs one comparison per cycle.

### 3. The scheduler

The master cycle counter is a plain `number`: at about one million cycles a second it stays exact for over 280 years.

The scheduler is a fixed table of 32 slots, one per event source, in the clock's state block: `due[slot]` is a
`Float64Array` entry holding the cycle the event fires at, or `Infinity`. `nextDue` is the smallest entry. The hot loop
pays one comparison per cycle.

```ts
schedule(slot: number, atCycle: number): void   // due[slot] = atCycle; nextDue = min(nextDue, atCycle)
cancel(slot: number): void                      // due[slot] = Infinity; nextDue = min over the table
runDue(cycle: number): void                     // every slot with due <= cycle, in ascending slot order:
                                                //   due[slot] = Infinity, then dispatch by `switch (slot)`
```

The clock is built with a handler whose `dispatch(slot, cycle)` holds the `switch (slot)`, and the machine is that
handler. `runDue` is one ascending pass: a slot is cleared before its handler runs, so a handler may reschedule its
own slot. An event scheduled during the pass at or before the running cycle fires in the same pass when its slot is
higher than the running one, and at the start of the next cycle otherwise. `schedule` only lowers `nextDue`.

Events at the same cycle fire in ascending slot order, which makes runs repeatable. Slots, fixed in the layout file:

| Slot | Event |
| --- | --- |
| 0 | `SID_FLUSH`: catch the SID up and stop the run with "audio block ready" (section 6) |
| 1 | `INPUT_LATCH`: apply the pending input block |
| 2, 3 | `TOD1`, `TOD2`: the mains' pulses on the CIAs' TOD pins, two firings a pulse (section 2, form (d)) |
| 4, 5 | `PORT_FADE6`, `PORT_FADE7`: the processor port's unused bits fall to 0, about 350,000 cycles after they float ([6510-processor-port.md](../references/6510-processor-port.md)) |
| 6 | `TAPE_PULSE`: the Datasette's next pulse ([formats-tape.md](../references/formats-tape.md)) |
| 7 | `INJECT`: a trace start state's or a harness's RAM write (section 11.3) |
| 8, 9 | `DRIVE8`, `DRIVE9`: a sleeping drive's wake-up |
| 10 | `EXPANSION`: a cartridge's or the REU's timed event |
| 11 | `LIGHT_PEN`: the light pen's pulse on the VIC-II's LP input, one cycle a frame at the pixel `I_PEN` names ([the VIC-II's design](vic-ii.md), section 16) |
| 12–31 | reserved |

Delays of one to a few cycles (CIA timer start, the CIA's interrupt delay, the CPU's interrupt recognition) are never
scheduler events: they are bitmasks shifted once per cycle inside the chip, as the performance rules say. A chip may
put itself to sleep and schedule its own wake-up; whether it does is its design document's decision, taken when the
benchmark shows the need.

### 4. Shared memory

When `crossOriginIsolated` is true, the main thread allocates three `SharedArrayBuffer`s and passes them in `init`:
`ctl` (input and status), `audio` and `video`. All multi-byte fields are little-endian `Int32` words read and written
with `Atomics`, except pixel bytes and audio samples, which a single-writer, single-reader discipline protects. Offsets
are constants in `packages/core/src/protocol/layout.ts`, exported through `@ncode-c64/core/protocol`. A constant that
names a word, such as `A_WRITE` or `S_FRAME`, is the word's index in its buffer's `Int32` view, and one that names a
value, such as `AUDIO_MAGIC`, is the value. The Worker writes the headers of `ctl` and `video` when it handles `init`,
and the main thread writes the header of `audio`: `createSharedBuffers(sampleRate)`, in
`packages/core/src/protocol/buffers.ts` and exported through `@ncode-c64/core/protocol`, allocates the three buffers at
their sizes and writes `A_MAGIC`, `A_VERSION`, `A_CAPACITY` and `A_SAMPLE_RATE` through `initAudio`. It leaves
`A_TARGET`, the latency setting's target fill, and `A_STATE` at 0 until the page starts its audio (section 7).

#### 4.1 Audio ring: `audio`, 64 + 131,072 bytes

A single-producer (Worker), single-consumer (AudioWorklet) ring of interleaved stereo `Float32` frames.

| Word (`Int32`) | Name | Writer | Meaning |
| --- | --- | --- | --- |
| 0 | `A_MAGIC` | main | `0x41433634` ("AC64") |
| 1 | `A_VERSION` | main | 1 |
| 2 | `A_CAPACITY` | main | Frames in the ring, a power of two: 16384 |
| 3 | `A_SAMPLE_RATE` | main | `AudioContext.sampleRate`, in Hz |
| 4 | `A_WRITE` | Worker | Frames written since start, modulo 2^32 |
| 5 | `A_READ` | worklet | Frames consumed since start, modulo 2^32 |
| 6 | `A_TARGET` | main | Target fill, in frames |
| 7 | `A_STATE` | main | 0 stopped, 1 running (the page's audio is on, section 7) |
| 8 | `A_UNDERRUNS` | worklet | Render quanta that got too few frames, once the worklet has played since a start |
| 9 | `A_RATIO_PPM` | worklet | The resampling ratio's offset from 1, in parts per million, signed |
| 10 | `A_WAKE` | worklet | Incremented, then `Atomics.notify`, after every render quantum |
| 11–15 | reserved | | |

Samples start at byte 64: `Float32` index `2 * (frame & (A_CAPACITY - 1))` is the left sample, the next the right.
Fill is `(A_WRITE - A_READ) >>> 0`. The Worker writes samples, then stores `A_WRITE`; the worklet reads samples, then
stores `A_READ`.

The Worker writes only `A_WRITE` and the samples, and reads only `A_READ` and `A_WAKE` and, at its status tick,
`A_UNDERRUNS` and `A_RATIO_PPM` (section 4.4). It takes the state of the page's audio, the AudioContext's rate and the
latency setting from the `audioClock` and `audioTarget` commands (section 5), never from `A_SAMPLE_RATE`, `A_TARGET` or
`A_STATE`, which the main thread writes for the worklet. The target fill of a setting is `ms × sampleRate / 1000`
frames, rounded to a whole frame, and at most 12,288 frames, `A_CAPACITY` less a headroom of 4,096, so a block always
has room. The page writes that number to `A_TARGET`. Only the worklet moves `A_READ`, so the Worker cannot empty the
ring: to clear it, the Worker writes 0 to every sample and leaves `A_WRITE` as it is, so the frames the ring holds play
as silence and its fill stays
([ADR-1044](../decisions/1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md)).
`packages/core/src/protocol/audio.ts` holds the ring's functions, exported through `@ncode-c64/core/protocol`:
`audioRing` views the buffer, or on the transfer path the worklet's private ring of the same layout (section 4.6),
`audioFill` gives the fill, `writeAudio` writes a block, `silenceAudio` clears the ring, `audioTargetFrames` gives the
target of a setting and refuses a setting outside 20 to 200 ms, and `sliceFrames` gives the frames of a slice at a
sample rate, which the Worker's gate and the worklet's resting fill both add to the target.
`packages/core/src/protocol/layout.ts` names the headroom, the setting's range and default, the slice, the real time an
iteration's slices may take and the wait.

#### 4.2 Video triple buffer: `video`, 256 + 3 × 163,840 bytes

The VIC-II writes one palette index per pixel, borders and blanking included. A cycle is 8 pixels wide
([vic-ii-bauer.md](../references/vic-ii-bauer.md)), so a frame is cycles per line × 8 wide and lines per frame high
([clocks-and-video-standards.md](../references/clocks-and-video-standards.md)):

| Model | Cycles × lines | Frame |
| --- | --- | --- |
| 6569, 8565 (PAL) | 63 × 312 | 504 × 312 |
| 6567R8, 8562 (NTSC) | 65 × 263 | 520 × 263 |
| 6567R56A (old NTSC) | 64 × 262 | 512 × 262 |

The pixel of raster line `y`, cycle `n` (1-based, as [vic-ii-bauer.md](../references/vic-ii-bauer.md) numbers them)
and position `p` (0–7) within the cycle is byte `y * width + (n - 1) * 8 + p`. Columns follow cycle order, not the
VIC-II's X coordinate: the VIC-II's step of cycle `n` writes that cycle's eight bytes, which on the 6569 are the pixels
at the X coordinates `8 * (n - 15) + p` modulo the width ([the VIC-II's design](vic-ii.md), section 15). The presenter
crops to the visible window, the rectangle `visibleWindow` of `@ncode-c64/core/protocol` gives per model: on the
6569, the columns of the X coordinates from `firstVisibleX` to `lastVisibleX` of `VIC_GEOMETRY` in the cycle lookup, 88
to 492, and the lines between its vertical blanking's, 16 to 299. Bauer counts 403 visible pixels a line, two fewer
than those X coordinates span ([vic-ii-bauer.md](../references/vic-ii-bauer.md), section 3.4); the window shows all 405,
and [vic-ii-visible-width.md](../references/vic-ii-visible-width.md) lists the widths other sources give.

| Bytes | Content |
| --- | --- |
| 0–63 | `Int32[16]` header: word 0 `V_MAGIC` `0x56433634` ("VC64"); 1 `V_VERSION` 1; 2 `V_READY`; 3 `V_SLOT_BYTES` 163840; 4 `V_PUBLISHED` (frames published); 5 `V_TAKEN` (frames the presenter took); 6–15 reserved |
| 64–159 | Three slot headers, `Int32[8]` each: word 0 frame number; 1 width; 2 height; 3 model id; 4 cycle at frame end, low 32 bits; 5 its high bits; 6 flags; 7 reserved |
| 256 + `s` × 163,840 | Slot `s`'s pixels, `Uint8`, 0–15 |

`V_READY` holds a slot index in bits 0–1 and a dirty flag in bit 2. The Worker owns the back slot and the presenter the
front slot; the third waits in `V_READY`:

- **Publish** (Worker, at frame end): write the back slot's header, then
  `back = Atomics.exchange(hdr, V_READY, back | 4) & 3`.
- **Take** (presenter, each `requestAnimationFrame`): when `Atomics.load(hdr, V_READY) & 4`, then
  `front = Atomics.exchange(hdr, V_READY, front) & 3`.

The newest complete frame always wins, neither side waits, and no frame is ever half-drawn.

The model ids, in a slot header's word 3 and in `S_MODEL`, are `MODEL_6569` 0, `MODEL_8565` 1, `MODEL_6567R8` 2,
`MODEL_8562` 3 and `MODEL_6567R56A` 4; the machine builds the 6569 only so far. The Worker publishes a frame when the
machine's run stops with "frame complete" and a frame's worth of cycles has passed since the previous stop or the
power-on: the first stop after a power-on comes one cycle in, and its frame is empty. At that stop the VIC-II has drawn
line 0's cycle 1 already, so the first eight bytes of the buffer belong to the next frame. Their X coordinates,
`8 * (1 - 15)` modulo the width, lie past `lastVisibleX` of every model, in the horizontal blanking, which the
presenter's rectangle never shows.

#### 4.3 Input block: `ctl` words 16–31

Written by the main thread, read by the Worker. The same sixteen words are the payload of `Machine.setInput` and of the
fallback's `input` message, whose word 0 holds the block's sequence number as the page counts it.

| Word | Name | Meaning |
| --- | --- | --- |
| 16 | `I_SEQ` | Odd while the main thread is writing; even when the block is consistent. The Worker re-reads until it sees the same even value before and after. |
| 17 | `I_KEYS_LO` | Keyboard matrix, PA0–PA3: bit `pa * 8 + pb` is 1 while that key is down |
| 18 | `I_KEYS_HI` | PA4–PA7: bit `(pa - 4) * 8 + pb` |
| 19 | `I_SPECIAL` | Bit 0 RESTORE, bit 1 SHIFT LOCK |
| 20 | `I_JOY1` | Control port 1: bit 0 up, 1 down, 2 left, 3 right, 4 fire; 1 = pressed |
| 21 | `I_JOY2` | Control port 2, the same bits |
| 22 | `I_POT1` | Port 1 paddles or mouse: X in bits 0–7, Y in bits 8–15, bit 16 set while one is plugged in; with bit 16 clear, both read `$FF` |
| 23 | `I_POT2` | Port 2, the same |
| 24 | `I_PEN` | Light pen: X in bits 0–15, the frame's column; Y in bits 16–30, the frame's line; bit 31 active, the pen sees the screen |
| 25–31 | reserved | |

`pa` is the CIA1 port A line that selects the key and `pb` the port B line that reads it; RESTORE is not in the matrix
but on the NMI line, SHIFT LOCK shares LEFT SHIFT's wire, and the joystick bits are in the CIA's own bit order
([c64-keyboard-matrix.md](../references/c64-keyboard-matrix.md)). Ghosting is the core's work, from the whole matrix.
The Worker latches the block at the start of every run slice (section 7), through scheduler slot `INPUT_LATCH`. On the
transfer path it latches the newest block an `input` message gave, kept from one slice to the next, so on either path a
machine that a power-on makes holds the page's block from its first slice, with no new block from the page.

Each block has a sequence number: the even value its write leaves in `I_SEQ`, `INPUT_SEQ_STEP`, 2, more than that of the
block before it, wrapping as a 32-bit integer. On the transfer path the page counts the same number and sends it as word
0 of `input`. The Worker keeps the number of the block it latched last, also where the block's words are those the
machine has already, and at the end of each whole frame it names in `S_INPUT_HELD` (section 4.4) the number it kept
`INPUT_HOLD_FRAMES`, 2, frame ends before, so the machine has run two whole frames since the latch of the block that
word names. The page holds a key, also one it synthesizes, until `S_INPUT_HELD` has reached the number of the block that
held the key first, so no latch misses it, however long the Worker runs no slice
([ADR-1047](../decisions/1047-the-page-holds-a-key-until-the-machine-has-run-two-whole-frames-with-it.md)).

The page collects the block in `InputBlock` (`packages/web/src/input/input-block.ts`): each input device sets its own
words, and the block hands all sixteen to `MachineClient.setInput` whenever one of them changes, which writes them under
`I_SEQ` on the shared path and posts `input` on the transfer path. The keyboard (`packages/web/src/input/keyboard.ts`)
takes the host's keys while the screen's canvas has the focus. It maps each by its `KeyboardEvent.code` through
`POSITIONAL_KEY_MAP`, or, where the page's setting says so, by the character of its `KeyboardEvent.key` through
`SYMBOLIC_KEY_MAP`, which takes a key that types no character by its position
([keyboard.ts](../../packages/web/src/lookups/keyboard.ts)). A character the symbolic map types with SHIFT holds LEFT
SHIFT, and one it types without SHIFT lets go of both SHIFT keys and SHIFT LOCK, whatever the host's own SHIFT keys do.
The positional map holds SHIFT LOCK while the host's Caps Lock is on, not while its key is down. A key that goes up
stays in the block until `S_INPUT_HELD`, which `MachineClient.inputHeld` reads, names the block that held it first; the
keyboard reads the word again every `KEY_POLL_MS`, 4 ms, while a key waits, so a tap shorter than a frame still reaches
the KERNAL's scan of the matrix. While the machine does not run, no frame ends, so such a key stays down until the
machine has run two whole frames again. The keyboard leaves Shift+Tab to the browser, which moves the focus off the
screen, so a user without a pointer can leave it (WCAG 2.1, success criterion 2.1.2, No Keyboard Trap). The C64 loses
only CTRL with SHIFT, the key both maps give Tab; the page names the combination below the screen and puts its switches
above the screen, where Shift+Tab reaches them.

#### 4.4 Status block: `ctl` words 32–95

Written by the Worker, read by the performance panel and the page.

| Word | Name | Meaning |
| --- | --- | --- |
| 32 | `S_RUN_STATE` | 0 off, 1 paused, 2 running, 3 CPU jammed, 4 error |
| 33 | `S_PATH` | 1 shared memory, 2 transfer fallback |
| 34 | `S_PACER` | 1 audio clock, 2 timer |
| 35 | `S_MODEL` | VIC-II model id |
| 36 | `S_FRAME` | Frames emulated since power-on |
| 37, 38 | `S_CYCLE_LO`, `S_CYCLE_HI` | The master cycle counter |
| 39 | `S_EMU_US_AVG` | Emulation time per frame, microseconds, mean of the last 64 frames |
| 40 | `S_EMU_US_WORST` | The worst of the last 64 frames |
| 41 | `S_AUDIO_FILL` | Ring fill in frames, as the Worker last saw it |
| 42 | `S_AUDIO_UNDERRUNS` | Copied from the worklet's count |
| 43 | `S_AUDIO_RATIO_PPM` | Copied from the worklet |
| 44 | `S_SPEED_PPM` | Emulated speed against the nominal clock, signed |
| 45, 46 | `S_DRIVE8`, `S_DRIVE9` | Bit 0 motor, bit 1 LED, bits 8–15 half track |
| 47 | `S_TAPE` | Bit 0 motor, bit 1 play pressed, bits 8–31 counter |
| 48 | `S_MEDIA_DIRTY` | One bit per media slot whose image the machine changed |
| 49 | `S_WARNINGS` | Bit 0 emulation slower than real time, bit 1 audio underrun in the last second, bit 2 unknown ROM |
| 50 | `S_INPUT_HELD` | The sequence number of the input block the machine has run two whole frames with (section 4.3); 0 before any |
| 51–95 | reserved | |

`ctl` words 0–15 are its header: word 0 `C_MAGIC` `0x43433634` ("CC64"), word 1 `C_VERSION` 1, the rest reserved.
`ctl` is 1,024 bytes.

The Worker writes `S_AUDIO_FILL` as section 7 says. At each status tick it writes `S_AUDIO_UNDERRUNS` and
`S_AUDIO_RATIO_PPM`: on the shared path it copies the ring's `A_UNDERRUNS` and `A_RATIO_PPM`, and on the transfer path
they hold what the last `audioStatus` gave, the ratio what the last one that gave a `ratioPpm` gave (section 4.6);
`S_AUDIO_RATIO_PPM` is 0 while the timer paces. A tick that finds another `S_AUDIO_UNDERRUNS` than the tick before it
sets bit 1 of `S_WARNINGS`, which stays set for the nine ticks after it and is cleared at the tenth, a second after the
last tick that found another count
([ADR-1049](../decisions/1049-the-worklet-steers-by-the-highest-fill-and-the-page-switches-the-audio.md)). The Worker
writes the drive and tape words as 0 until their stories write them. `S_SPEED_PPM` compares the cycles run in the last
100 ms with the nominal clock's. Bit 0 of `S_WARNINGS` is set while `S_EMU_US_AVG` is more than a frame's period, the
cycles of a frame over the nominal clock. On the transfer path the Worker keeps the block in an array of its own and
`status` copies it, as section 4.6 says.

#### 4.5 Chip state and snapshots

Chip state is not shared: each chip owns one plain `ArrayBuffer` in the Worker, with typed-array views at offsets from
one file, `packages/core/src/state/layout.ts`, as plain exported numeric constants. A block starts with a 16-byte
header: `Uint32` FourCC, `Uint16` layout version, `Uint16` reserved, `Uint32` byte length, `Uint32` reserved. Fields
follow in descending alignment: `Float64`, then `Int32` and `Uint32`, then `Uint16`, then `Uint8`.

`test/core/layout.test.ts` holds that order: it sorts each block's fields by offset and requires each field's element
width to be at most the one before it, and its tables pin each field's offset, which `layout.ts` writes as a literal.
A new `Uint16` field therefore goes before the block's first `Uint8` field and moves every `Uint8` field after it by
two bytes, in `layout.ts` and in the test's table alike: a plan places a new field by its width before it writes the
field's test.

| Block | Holds | Built by |
| --- | --- | --- |
| `CLK ` | The cycle counter, the scheduler's `due[32]`, the line bitmasks, the drive accumulators | E1 |
| `CPU ` | The 6510's registers and its per-instruction state; fields in `docs/designs/cpu.md` | E1 |
| `MEM ` | RAM (65,536 bytes), colour RAM (1,024), the processor port and its fade state, the banking configuration | E2 |
| `CIA1`, `CIA2` | Timers, latches, pipelines, time of day, serial register, ports | E2 |
| `VIC ` | Registers, raster and sprite state, pipelines; fields in `docs/designs/vic-ii.md`; the frame buffers are not state | E2, E3 |
| `SID ` | Shadow registers, models and pans for each SID; `SIDW` is the state the SID module saves; fields in `docs/designs/sid.md` | E4 |
| `INP ` | The latched input block: layout version 1, its sixteen `Int32` words of section 4.3 from offset 16 | E2 |
| `DRV8`, `DRV9` | The drive's 6502, 2 KB RAM, both VIAs, head and motor | E6 |
| `DSK8`, `DSK9` | The mounted disk's GCR data and its dirty tracks | E6 |
| `TAPE`, `CART`, `REU ` | The Datasette, the cartridge with its RAM or flash, the REU or GeoRAM | E7 |

E1 sketches every block's size and implements `CLK ` and `CPU `. A chip may keep its hottest scalars, such as the
CPU's registers, in numeric fields, as the performance rules allow; it then implements `flush()`, which writes the
fields into its block, and `adopt()`, which reads them back. `save`, `load`, rewind and reset call them at a cycle
boundary, so a snapshot is still a copy of whole blocks. `SIDW` holds the state the SID module saves for its SIDs,
100,240 bytes, never the module's memory, which is fixed at 384 pages ([the SID's design](sid.md), section 7;
[ADR-1043](../decisions/1043-a-snapshot-keeps-the-sid-modules-saved-state-not-its-memory.md)).

A chip's constructor can power the chip on: `Cia`'s, in `packages/core/src/cia/cia.ts`, calls `powerOn()`, which runs
the port hooks `updatePA()` and `updatePB()`. A subclass's own fields, those with an initializer too, are set only once
the base constructor returns, so a subclass that overrides a hook guards each field the hook reads, as `Cia1` does
with `if (this.input)` and `Cia2` with `this.bank?.`, and its constructor applies the hook's effect again once its
fields are set, as both do.

The sketched sizes are the `*_SIZE_SKETCH` constants of the layout file, estimates that each chip's design document
fixes. A FourCC constant is its four ASCII characters with the first in the most significant byte, as `C_MAGIC`
`0x43433634` ("CC64", section 4) is: `CLK ` is `0x434C4B20`. Every block's size is a multiple of 8, so a `Float64` view
fits at any 8-byte offset and blocks laid end to end stay aligned.

The `CLK ` block is 296 bytes, layout version 1:

| Offset | Type | Field | Meaning |
| --- | --- | --- | --- |
| 0 | header (16 bytes) | FourCC `CLK `, version 1, length 296 | |
| 16 | `Float64` | `cycle` | Master cycles completed. |
| 24 | `Float64` x 32 | `due[slot]` | The scheduler's table; `Infinity` when nothing is scheduled. |
| 280 | `Uint32` | `drive8Acc` | Drive 8's accumulator, section 2.1. |
| 284 | `Uint32` | `drive9Acc` | Drive 9's accumulator, section 2.1. |
| 288 | `Uint8` | `irqLine` | The IRQ source bits of section 2. |
| 289 | `Uint8` | `nmiLine` | The NMI source bits of section 2. |
| 290 | `Uint8` | `baLow` | The BA source bits of section 2. |
| 291-295 | `Uint8` | reserved | 0 |

`nextDue` is not in the block: `adopt()` computes it from `due`.

A snapshot is: the bytes `NC64SNAP`; `Uint32` format version; `Uint32` block count; the machine configuration and the
SHA-1 of each ROM and the SHA-256 of the SID module, as a length-prefixed UTF-8 JSON object; a directory of FourCC,
layout version, offset and length per block; then the blocks. ROMs are never in a snapshot. `load` refuses a snapshot
whose format version, any block's layout version or the SID module's hash differs, and names what differs. Timeline
rewind keeps a ring of snapshots in the Worker; a power-on is `adopt()` of each block's reset image.

#### 4.6 The non-isolated fallback

When `crossOriginIsolated` is false, `init` carries `mode: "transfer"` and no shared buffer. The machine, the pacer and
the protocol are the same; only the transport differs:

| Channel | Shared path | Transfer path |
| --- | --- | --- |
| Audio | The ring of 4.1 | The Worker posts `audio` messages, each a transferred `ArrayBuffer` of 512 stereo `Float32` frames from a pool of eight, over the `audioPort` of `init` to the worklet, which queues them in a private ring of the same layout and returns emptied buffers with its `audioStatus` |
| Video | The triple buffer of 4.2 | The Worker posts `frame` with a transferred `ArrayBuffer` from a pool of three; the page returns each with `frameReturn`. With no buffer free, the Worker keeps drawing over its back buffer, so the newest frame still wins |
| Input | The block of 4.3 | The page posts `input` with the sixteen words on every change |
| Status | The block of 4.4 | The Worker posts `status` with the 64 words ten times a second, and at once at a frame end that changes `S_INPUT_HELD` |

The worklet's `audioStatus`, every fourth render quantum, carries `consumed`, the frames of the `audio` messages it has
taken in and no longer holds, modulo 2^32, its `fill`, its count of `underruns`, its `ratioPpm`, which is its
`A_RATIO_PPM`, and the emptied `buffers`. The Worker paces by the frames the worklet still holds:
`(sent - consumed) >>> 0`, with `sent` the frames it has posted, modulo 2^32, and `consumed` the last report's, plus the
frames it holds and has not posted, so the frames in flight count too and the Worker never reads `fill`. It posts only
whole messages and holds the rest. While no buffer of its pool is free, it holds every frame it is given, in order, and
the fill counts them, so the loop runs to its gate and waits; each `audioStatus` that gives buffers back sends the
frames held, oldest first
([ADR-1046](../decisions/1046-the-transfer-path-paces-by-the-frames-the-worklet-still-holds.md)). Where an `audioClock`
clears the audio (section 5), the Worker drops the frames it holds, and the worklet lets go of the frames of its ring at
each start of the page's audio, which `consumed` then counts. The worklet has no header of the page's to read on this
path: the page makes a `MessageChannel` as it loads, gives one port to the Worker as the `audioPort` of `init`, and once
its Sound switch has made the worklet's node transfers the other to the processor in a message `port` over the node's
port, then tells it the audio's state and its target fill, in frames, in messages `state` (`running`, `target`)
([ADR-1049](../decisions/1049-the-worklet-steers-by-the-highest-fill-and-the-page-switches-the-audio.md)). The
fallback's default target fill is 80 ms against the shared path's 50 ms, since messages arrive with more jitter, and the
page's setting is at least the time of two `audio` messages here, 22 ms at 48,000 Hz and 24 ms at 44,100 Hz. Every
protocol and pacing test runs on both paths, and `S_PATH` shows which is running.

### 5. The Worker and main-thread protocol

Messages are plain objects with a `type` string; a request carries `requestId` and gets exactly one `ok` or `error`
with the same id. The protocol version is 1, sent in `init` and echoed in `ready`; a Worker that gets another version
answers `error` with code `protocol`.

A command may carry a `requestId`, a number: the Worker then answers it with `ok`, except `init`, which `ready` answers
with the same id, and every failure is an `error` with the id when there is one. The codes are `protocol` (another
protocol version), `init` (the shared path's buffers are missing or too small), `state` (a command before `init`, a
second `init`, or one the run state refuses), `message` (no known type, or a field missing or of the wrong kind), `rom`
(an image of the wrong size), `program` (a `.prg` of fewer than three bytes or past the end of RAM), `unsupported` (a
type whose story is not built: `configure`, `attach`, `detach`, `typeText`, `tape`, `snapshot`, `restore`, `rewind` and
`mediaRead`) and `internal` (a fault of the machine or of the Worker itself, such as an exception while it runs). The
set of codes is closed by the protocol version.

The Worker starts off. `power` with `on` powers the machine on and leaves it paused, `run` and `pause` start and stop
the pacer in charge, the timer or the audio clock (section 7), and a CPU jam stops it, makes the run state 3 and posts
`state` with `reason` `jam` and the program counter; `reset` clears it. An exception while it runs stops it, makes the
run state 4 and posts `state` with `reason` `error` and an `error` of code `internal` with the exception's text; an
exception in `reset`, in the machine's power-on or in the SID's change of rate for an `audioClock`, which reach the SID,
does the same. Where `init` attached a SID, the next `power` with `on` after any `error` of code `internal` first gives
the machine a new instance of the SID module, or answers an `error` of code `internal` and changes nothing where it
cannot ([the SID's design](sid.md), section 8). `loadProgram` writes the body of a `.prg` into RAM at its load address
and, for $0801, sets BASIC's `VARTAB` to its end. With `run`, it types `RUN`, or `SYS` and the load address for another
one, into the keyboard buffer once the first column of a screen row holds `READY.`, which it checks at the load and at
each frame end after it. `name` only appears in the `log` message that reports the load. A program loaded before the
KERNAL's cold start ends is wiped by it, so the page loads one after the first frames. `profile` of `roms` is for the
page.

`audioClock` carries `running`, a boolean, and `sampleRate`, the AudioContext's rate in hertz, a positive whole number
that fits an `Int32`, as `A_SAMPLE_RATE` does, in both states; `running` says whether the page's audio is on, which it
is while the AudioContext runs and the machine's run state is running, and the page sends the command at each change of
that (section 7). With `running` true, where the SID has another rate, the Worker gives the SID that rate at the cycle
boundary the machine is at and drops the frames the SID held at the old rate, and a new instance of the SID module
attaches at the rate the SID last took. A rate the engine refuses answers an `error` of code `message` and changes
nothing. Where the command starts the audio clock or names another rate than the last one, the Worker clears the audio
it holds: the ring on the shared path (section 4.1), and the frames it has not posted on the transfer path (section
4.6), so the page lets the worklet read only once the command is answered. `audioTarget` carries `ms`, the latency
setting, a number from 20 to 200: the Worker answers another value with an `error` of code `message`, and fills to 50 ms
on the shared path and 80 ms on the transfer path until the first one.
[ADR-1044](../decisions/1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md) records both
shapes. The Worker serves both commands on both paths; on the transfer path an `init` whose `audioPort` has no
`postMessage` function answers an `error` of code `message`, and one without an `audioPort` leaves the machine on the
timer ([ADR-1046](../decisions/1046-the-transfer-path-paces-by-the-frames-the-worklet-still-holds.md)).

Main thread to Worker:

| `type` | Fields | Effect |
| --- | --- | --- |
| `init` | `protocol`, `mode` (`"shared"` or `"transfer"`), `buffers?` (`ctl`, `audio`, `video`), `audioPort?`, `sidModule` (a compiled `WebAssembly.Module`, which the page compiles from the asset its build carries: [the SID's design](sid.md), section 1), `sampleRate`, `config` | Builds the machine; answered by `ready` |
| `configure` | `config`: VIC-II model, CIA model, SID models and addresses, drives, RAM pattern | Applies at the next `power` |
| `roms` | `kernal`, `basic`, `chargen`, `dos1541?` (transferred `ArrayBuffer`s), `profile` | Installs the ROM set |
| `power` | `on` | Power-on or power-off |
| `reset` | — | The reset line |
| `run`, `pause` | — | Starts or stops the pacer |
| `audioClock` | `running`, `sampleRate` | Whether the page's audio is on, and the AudioContext's rate, at each change of the first; selects the pacer (section 7) |
| `audioTarget` | `ms` | The latency setting, from 20 to 200 ms |
| `attach` | `slot` (`drive8`, `drive9`, `tape`, `cartridge`, `reu`), `format`, `name`, `data`, `readOnly` | Mounts an image |
| `detach` | `slot` | |
| `loadProgram` | `data`, `name`, `run` | Writes a `.prg` into RAM at its load address, and starts it when `run` |
| `typeText` | `codes` | Types PETSCII codes through the keyboard |
| `tape` | `action` (`play`, `stop`, `rewind`) | |
| `input` | `words` | Transfer path only |
| `frameReturn` | `buffer` | Transfer path only |
| `snapshot` | `requestId` | Answered by `snapshotData` |
| `restore` | `requestId`, `data` | |
| `rewind` | `frames` | |
| `mediaRead` | `requestId`, `slot` | Answered by `mediaData`, to save a changed image |
| `shutdown` | — | |

Worker to main thread:

| `type` | Fields |
| --- | --- |
| `ready` | `protocol`, `coreVersion`, `mode` |
| `ok`, `error` | `requestId?`, and for `error`: `code`, `message` |
| `state` | `runState`, `reason?` (such as `jam`, with the program counter) |
| `frame` | `buffer`, `width`, `height`, `frameNumber`, `model` (transfer path only) |
| `status` | `words` (transfer path only) |
| `snapshotData`, `mediaData` | `requestId`, `data` |
| `debugExit` | `code`, `cycle`: a write to the debug cartridge's register, when the configuration enables it |
| `log` | `level`, `message` |

Worker and AudioWorklet, over the `MessagePort`, transfer path only: `audio` (`buffer`, `frames`) one way, and
`audioStatus` (`consumed`, `fill`, `underruns`, `ratioPpm`, `buffers`) the other. Page and AudioWorklet, over the
worklet node's port, transfer path only: `port`, which hands over the worklet's end of that `MessagePort`, and `state`
(`running`, `target`), the audio's state and its target fill in frames. The page creates the worklet node with
`processorOptions` that hold the `audio` buffer on the shared path and nothing on the transfer path, and loads the
processor from the URL of `packages/web/src/audio/processor.ts`, which Vite builds as a worker script (`?worker&url`).

The Worker's loop serves both transports. One iteration while the audio clock paces: read `A_WAKE`, run slices, each
after a latch of the input, while the audio fill is below its target plus a slice (section 7) and the iteration's slices
have taken less than 4 ms of real time, publish what completed, then wait where the ring is that full. On the shared
path the wait is `Atomics.wait(hdr, A_WAKE, seen, 4)`, at most 4 ms, with `hdr` the ring's header and `seen` the value
read before the slices, so a render quantum during the slices ends the wait at once. An iteration that ends below the
target plus a slice, as on a device too slow to fill the ring, does not wait. A macrotask yield follows each iteration,
so queued messages are delivered between iterations: `setImmediate` where the scope has it, as in Node.js, and elsewhere
a message the Worker posts to itself over a `MessageChannel`, because a browser holds a nested `setTimeout` of 0 ms back
by 4 ms ([ADR-1045](../decisions/1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md),
which holds the measurement). The shell takes the wait and the yield from its `Timers`, the members `wait` and `yield`
of `packages/core/src/worker/pacer.ts`, so a test replaces them. On the transfer path the loop is driven by
`audioStatus` messages and a 4 ms timer. A command therefore waits for one iteration at most: the 4 ms of the slices,
the slice they end in and the 4 ms of the wait, and about the 4 ms of the wait alone while the ring rests at its target.

### 6. The SID catch-up

The SID engine is a WebAssembly module in the Worker, holding up to three SIDs. The core never calls it per cycle.

- **Writes:** a CPU write to a SID register appends an 8-byte entry to the write log, a region of the module's linear
  memory the core writes through typed-array views: `Uint32` stamp, the number of the run's cycles after which the
  write lands, `Uint8` SID index, `Uint8` register, `Uint8` value, `Uint8` reserved. For a write in cycle c the stamp is
  c + 1 less the engine's cycle. The log holds 4,096 entries. The core also keeps the value in a shadow register.
- **Catch-up:** `sid_run(cycles, entries)` clocks every SID forward by that many cycles, applying the first `entries`
  logged writes at their stamps, mixes the SIDs to stereo `Float32` at the output sample rate, and returns the number of
  frames it wrote to its output region, from frame 0. The core calls it in three cases only:
  1. scheduler slot `SID_FLUSH`, once per audio block: every 128 output frames' worth of cycles, about 2,627 on PAL at
     48 kHz;
  2. before any CPU read of a SID register. `$D419` to `$D41C` (POTX, POTY, OSC3, ENV3) are the read-only registers,
     and a read of a write-only register returns the engine's decaying bus value
     ([sid-6581-8580.md](../references/sid-6581-8580.md)), so every read needs the engine's present state;
  3. when the log is full.

  The engine is clocked through the cycle of an access, to `clock.cycle + 1`, before the access lands.
- **Reads:** after the catch-up, `sid_read(index, register)` returns the value. A read of SID 0's POTX or POTY first
  gives it `sid_set_paddles(0, x, y)`: the counts of control port 1, `I_POT1`, while CIA 1's PA7 is 0, those of port
  2, `I_POT2`, while its PA6 is 0, the two ANDed while both are 0, and `$FF` while neither is, as VirtualC64 selects
  them ([resid-fp.md](../references/resid-fp.md), "What POTX and POTY read"). The engine's `read` then makes the count
  the bus value.
- **Digis:** `$D418` sample playback needs each write at its own cycle
  ([sid-6581-8580.md](../references/sid-6581-8580.md)), which the cycle stamps give.

The wrapper's exports, a flat C API over libresidfp's `SID` class ([resid-fp.md](../references/resid-fp.md)); the last
three save and load a state:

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

`clock_hz` is the machine's exact phi2 frequency and `sample_rate` the AudioContext's, so the engine's own resampler
gives an output rate about 0.02% above nominal; that part shows as the machine's speed, and the worklet's drift control
leaves it (section 7). [The SID's design](sid.md) fixes the signatures, the log and the blocks.

### 7. Pacing and drift control

The AudioWorklet's clock is the master: the Worker emulates only as much as the sound device consumes, so the machine
runs at its own speed to within the sound card's clock error, the worklet's ratio and the SID engine's surplus of frames
(section 6), and can never run ahead.

- **Producing:** one loop iteration runs slices of 2 ms of machine time while `fill < target + one slice` and its slices
  have taken less than 4 ms of real time. A slice ends early at a frame end, which publishes the frame, and at an audio
  block, which moves the SID's frames into the ring. The target is 50 ms by default and a setting from 20 to 200 ms. At
  a wait the fill is therefore at least the target and a slice.
- **Never ahead, never catching up:** the loop stops at the target plus a slice, so emulation cannot outrun real time:
  the machine is ahead of the sound that plays by less than the target, two slices and an audio block, which are the
  slice of the gate, the slice that runs from just below the gate, and the block the SID holds until it is whole
  ([ADR-1045](../decisions/1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md)). When
  the device is too slow, or the tab was stalled, the ring underruns: the worklet plays silence for the missing frames
  and counts the quantum in `A_UNDERRUNS`, and the Worker's next status tick sets bit 1 of `S_WARNINGS` (section 4.4);
  the machine continues from where it is, and the loop fills the ring to the target again and makes up none of the
  stalled time. No frame of emulation is dropped or doubled.
- **Drift:** the worklet reads the ring through a 4-point Hermite resampler whose step is the ratio
  `1 + clamp(0.01 × f, -0.005, +0.005)`, where `f` is the error `e = (highest - rest) / target`, smoothed by
  `f += (e - f) / 64` once per render quantum. `highest` is the highest fill before a quantum, less the fraction of a
  frame the read position has gone into the next frame, in the window of 16 quanta the quantum is in and the window
  before it. `rest` is where that fill rests: the target, a slice and 64 frames on the shared path, and the target and a
  slice less 128 frames on the transfer path, where the Worker holds frames back for whole messages. The ratio therefore
  moves at most ±0.5%, and rests at 1 while the machine keeps up. When the machine falls behind real time by less than
  that, the highest fill falls and the ratio with it, so the sound slows with the machine and plays without a gap. After
  a start of the audio or an underrun the worklet plays silence until the ring holds half of `rest`, and it counts a
  quantum that got too few frames in `A_UNDERRUNS` only once it has played since the start. The SID engine's surplus of
  frames (section 6) is no drift: the Worker emulates the cycles that give the frames the device consumes, so the
  machine runs that part slower than the sound card's clock, and the ratio leaves it
  ([ADR-1049](../decisions/1049-the-worklet-steers-by-the-highest-fill-and-the-page-switches-the-audio.md)).
- **Without audio:** while the page's audio is off, which the page reports with `audioClock`, a timer paces the machine:
  every 4 ms the Worker runs the cycles that `performance.now()` says are due at the nominal clock, at most 100 ms'
  worth after a stall, and discards the SID's frames. When the page reports that the audio is on, the Worker clears the
  audio it holds (sections 4.1 and 4.6), and the audio clock takes over; when it turns off, the timer counts from that
  moment and makes up nothing. The audio clock paces only a machine with a SID, since only a SID gives frames
  ([ADR-1044](../decisions/1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md)), and on the
  transfer path only where `init` carried the worklet's `audioPort`
  ([ADR-1046](../decisions/1046-the-transfer-path-paces-by-the-frames-the-worklet-still-holds.md)); `S_PACER` shows
  which is in charge, and `S_AUDIO_FILL` is the fill the audio clock's loop last saw, and 0 while the timer paces.
- **The page's audio:** the audio is on while the AudioContext runs and the machine's run state is running. The page's
  Sound switch creates the AudioContext within the user's gesture when it is first turned on, and suspends and resumes
  it from then on; the page does not suspend it while the machine pauses. Where the audio turns on, the page sends
  `audioTarget`, then `audioClock` with `running` true, and once both are answered tells the worklet, through
  `A_SAMPLE_RATE`, `A_TARGET` and `A_STATE` on the shared path and a `state` message on the transfer path (section 4.6);
  where it turns off, it tells the worklet first and then sends `audioClock` with `running` false. So a pause, the
  page's own while its tab is hidden included, turns the audio off, and the next `run` turns it on with the audio
  cleared. The latency setting is a slider from 20 to 200 ms in steps of 10 ms, 50 ms at first on the shared path and 80
  ms on the transfer path, where it is at least the time of two `audio` messages; the page keeps it for the visit
  ([ADR-1049](../decisions/1049-the-worklet-steers-by-the-highest-fill-and-the-page-switches-the-audio.md)).
- **Video:** the presenter never paces anything. Each `requestAnimationFrame` it takes the newest complete frame, on a
  display of any refresh rate.

### 8. The shader pipeline

The presenter lives on the main thread and draws with WebGL2 on a canvas created with `desynchronized: true`,
`alpha: false` and `antialias: false`; its code is in `packages/web/src/presenter/`. Each `requestAnimationFrame`:

1. **Take:** take the newest frame (4.2 or 4.6) and copy its pixels into a private `Uint8Array`, so no WebGL call reads
   shared memory. `SharedFrames` takes it from the video triple buffer and `TransferFrames` from the newest `frame`
   message, giving each transferred buffer back to the Worker. That copy is the frame's only one: the presenter keeps
   the frame it shows, not a copy, to show it again after a lost context, and a source refuses a frame of another model
   before it copies, so the frame last shown stays as it was.
2. **Upload:** `texSubImage2D` into `uFrame`, an `R8` texture of the frame's size with `NEAREST` filtering, allocated
   again only when the size changes.
3. **Pass "decode":** look each index up in `uPalette`, an `RGBA8` texture 16 wide, and write the cropped visible
   window, `visibleWindow` of `@ncode-c64/core/protocol` (4.2), into a framebuffer at the machine's own resolution.
4. **Pass "pal"** (optional): blend chroma between neighbouring lines and soften it horizontally.
5. **Pass "bloom"** (optional): a bright pass at half size, then a separable blur at quarter size.
6. **Pass "screen":** draw to the canvas, at the canvas's size in device pixels: curvature, a sharp-bilinear
   horizontal filter, the scanline profile, the shadow mask from fragment coordinates, the bloom added, a vignette.
   With the TV look off, this pass only scales with the sharp-bilinear filter, on both axes.

The picture is letterboxed at the model's pixel aspect ratio, a pixel's width over its height, from the lookup
`packages/web/src/lookups/pixel-aspect.ts` and its source [pixel-aspect-ratio.md](../references/pixel-aspect-ratio.md);
the canvas outside the letterbox is black. The palette is data: sixteen RGB triples per palette from
`packages/web/src/lookups/palettes.ts`, Colodore by default ([palettes.md](../references/palettes.md)). The TV frame is
SVG or CSS around the canvas, never part of the shader. On `webglcontextlost` the presenter drops its textures and
programs; on `webglcontextrestored` it rebuilds them and shows the last frame again. The presenter shows the 6569's
frames and throws for another model's, whose visible window and pixel aspect ratio come with that model. Each tick of
its loop asks for the next animation frame before it takes a frame, so a refused frame's error reaches the page and the
loop goes on.

Shaders are presentation, not emulation: screenshot tests compare palette-index frames, never shader output. The
presenter's own test, `test/web/presenter-browser.test.ts`, reads its canvas back in Chromium and compares it with the
frame mapped through the palette, on both paths and after a lost context
([ADR-1035](../decisions/1035-browser-tests-drive-chromium-through-playwright-core.md)).

### 9. The ROM manager

The ROM manager is in `packages/web`; the Worker only receives bytes.

- **Storage:** the origin private file system (`navigator.storage.getDirectory()`), with IndexedDB where it or its
  `createWritable` is missing, and memory alone, for the session, where both are. One file per image, named by its
  SHA-1, or one IndexedDB record keyed by it, and an index that lists each image as
  `{ sha1, crc32, size, kind, part, label, addedAt }`, with the profiles and the one in use. The page asks for
  persistent storage when the first ROM is stored. An image is kept while a profile holds it: the manager deletes its
  bytes once no profile does, and, as it opens, those of each stored image its index doesn't list, such as one a
  failure left between writing the index and deleting the bytes. An index the manager cannot read, damaged or of a
  later layout, it leaves as it is, with every image: it opens no profile, and the page shows why. The managers of the
  page's tabs share the storage: each opens and makes each change under one Web Lock, where the browser has the Web
  Locks API, on the index the storage keeps then, so no tab deletes an image another stores or writes over a profile
  another adds, and each keeps its own profile in use while that profile is left. Nothing is uploaded anywhere.
- **Identification:** by size, then SHA-1 against the table of known dumps, `packages/web/src/lookups/roms.ts`, with
  CRC32 shown for the user. Sizes are 8,192 bytes for a KERNAL or BASIC, 4,096 for a character ROM and 16,384 for a
  1541 ROM; SHA-1 is the key, because two KERNAL revisions share VICE's 16-bit checksum
  ([rom-checksums.md](../references/rom-checksums.md)). Every SHA-1 but the 1540's is confirmed against a second
  source, VICE's `c64rom.h` or MAME's table. An image that matches no dump reads "unknown dump", a warning that never
  blocks the image. An unknown 8,192-byte image is a KERNAL or a BASIC as the user says.
- **Profiles:** a profile names one image per slot: KERNAL, BASIC, character, 1541. The manager warns about a KERNAL
  without a BASIC, about a slot that holds a known dump of another kind, such as BASIC in the KERNAL slot, about Open
  ROMs images mixed with any other KERNAL or BASIC, which their own rules forbid
  ([open-roms.md](../references/open-roms.md)), and about an empty 1541 slot when a disk is mounted on a true drive.
  The Open ROMs warning comes with the Open ROMs profile, in E4, and the 1541 warning with the true drive, in E6. The
  user adds, renames and deletes profiles and empties a slot; the manager never deletes the last profile, and deleting
  the profile in use puts the first one left in use.
- **The Open ROMs profile** is built in ([ADR-1012](../decisions/1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md)):
  its three images are files of the site, checked against the SHA-256 in the asset lock before use. It has no 1541 ROM.
- **Embeds:** an embed has no access to the site's stored ROMs; the host page passes images in, and they are held in
  memory only.
- **Tests:** Node tests and the oracle read `kernal.bin`, `basic.bin`, `chargen.bin` and `dos1541.bin` from the folder
  in `C64_ROMS` ([ADR-1011](../decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)).

### 10. The embedding API

A host page embeds `https://c64.ncode.io/embed/` in an iframe and talks to it with `postMessage`, directly or through
`@ncode-c64/embed`.

```html
<iframe src="https://c64.ncode.io/embed/?model=pal&roms=open&program=tank-wars"
        allow="cross-origin-isolated; autoplay; gamepad; fullscreen"></iframe>
```

URL parameters, all optional:

| Parameter | Values | Default |
| --- | --- | --- |
| `model` | `pal`, `ntsc`, `ntsc-old`, `pal-8565`, `ntsc-8562` | `pal` |
| `sid` | `6581`, `8580` | `6581` |
| `roms` | `open` (the Open ROMs profile), `host` (wait for `setRoms`) | `open` |
| `program` | A library program's id | none |
| `prg`, `d64`, `crt` | A URL the embed fetches with CORS | none |
| `autostart` | `0`, `1` | `1` |
| `joyport` | `1`, `2` | `2` |
| `keymap` | `positional`, `symbolic` | `positional` |
| `tv` | `0`, `1`: the TV look | `1` |
| `controls` | `0`, `1`: the embed's own toolbar | `1` |

Every message is an object with `ns: "ncode-c64"`, `v: 1` and `type`; a request may carry `id`, echoed in its `result`.
The embed posts `ready` to its parent with target origin `*`; that message carries no data. It accepts messages only
from `window.parent`, binds to the origin of the first valid `hello`, and from then on posts only to that origin and
ignores every other.

| Host to embed | Fields |
| --- | --- |
| `hello` | — |
| `setRoms` | `kernal`, `basic`, `chargen`, `dos1541?` (`ArrayBuffer`s, transferred) |
| `configure` | `model?`, `sid?`, `joyport?`, `keymap?`, `tv?` |
| `loadProgram` | `data`, `name`, `autostart` |
| `attachDisk`, `attachTape`, `attachCartridge` | `data`, `name`, and for a disk `drive` (8 or 9) |
| `detach` | `slot` |
| `reset`, `pause`, `resume` | — |
| `mapInput` | `keys`: a map from `KeyboardEvent.code` to a C64 key or a joystick action |
| `key` | `key`, `down` |
| `joystick` | `port`, `state` (the five bits of 4.3) |
| `typeText` | `text` |
| `screenshot` | answered with `result` holding a PNG `Blob` |

| Embed to host | Fields |
| --- | --- |
| `ready` | — |
| `state` | `running`, `isolated`, `path` (`shared` or `transfer`), `model` |
| `needRoms` | `missing`: the empty slots |
| `result` | `id`, `ok`, `value?`, `error?` |
| `error` | `code`, `message` |

An iframe is cross-origin isolated only when its host page is and allows it, so most embeds run on the transfer path;
`state.isolated` says which. Every incoming message is validated against its type's shape and size limits before use:
at most 64 KB for a KERNAL, BASIC, character or drive ROM, 1 MB for a program, tape or cartridge and 16 MB for an REU
image.

### 11. The reference oracle and the test suites

#### 11.1 The oracle

The oracle is VirtualC64's core at v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`
([virtualc64.md](../references/virtualc64.md)), built natively. Nothing of it is committed:
`tools/oracle/fetch.mjs` fetches that commit into `.cache/oracle/` with `git fetch --depth 1`, checks the SHA-256 that
`tools/oracle/oracle.lock.json` holds (the SHA-256 of the text of one line `<SHA-256 of the file's bytes>  <path>` for
each file `git ls-files` lists under `VCCore`, sorted), applies `tools/oracle/patches/*.patch`, and builds
`tools/oracle/src/`, the project's own runner, against the `VCCore` library target with CMake. There are three patches:
`0001-no-warnings-as-errors.patch` turns off warnings-as-errors
([ADR-1010](../decisions/1010-the-sid-builds-with-wasi-sdk-and-the-oracle-with-cmake.md)),
`0002-whole-machine-step.patch` adds a public `C64::oracleCycle()`, which runs one `executeCycle<false, false,
false>()` and ends the scanline as `C64::execute` does, and a tap in `CPU` that records the one bus access of an armed
cycle, the processor port's included, and `0003-stable-frame.patch` adds a public `VICII::oracleFrame()`, the texture of
the last frame the VIC-II finished, for the frame file of section 11.5. `executeCycle` is a private template with no
caller the runner could name, so a friend declaration would not be enough. `fetch.mjs` keeps a patched checkout:
`.cache/oracle/patched.json` holds the SHA-256 over the lock file and each patch file, and a checkout whose patches are
applied and unchanged is left alone, so that CMake recompiles only what changed.
The built runner is identified by a fingerprint, the SHA-256 over the lock file, each patch file and each file of
`tools/oracle/src/`, which `fetch.mjs` writes to `.cache/oracle/stamp.json` after a build. The runner is a program of
its own beside `VC64Headless`, because that target runs RetroShell scripts on the core's emulator thread and a trace
needs synchronous stepping: every public way to step VirtualC64 runs on its emulator thread, and Peddle's own
`reset()` and `execute()` step synchronously with no thread, which is what the runner calls
([virtualc64.md](../references/virtualc64.md)).

In CI the Oracle jobs and the ROM tests cache `.cache/oracle` whole, the patched checkout and CMake's build tree with
it, under a key of the runner's OS and image version, a hash of the lock file and the patches, which the `VCCore`
libraries depend on, and a hash of every input of the runner's build. A run whose key differs only in that last hash
restores the newest tree with the same libraries, so CMake recompiles only the runner; a new runner image, lock or
patch builds everything again. Under MSVC, `tools/oracle/src/CMakeLists.txt` adds `/MP`, so each project's files
compile in parallel, one compiler per processor.

Two scopes, selected by the start state:

- **`cpu`** (E1): Peddle alone over 64 KB of flat RAM, through its `read` and `write` hooks and its per-cycle
  `execute` ([peddle.md](../references/peddle.md)). No ROMs. The runner sets Peddle's model to `MOS_6502`, so `$0000`
  and `$0001` are RAM as in this project's flat bus: `MOS_6510` routes those two addresses to the processor port and
  never to `read` and `write`, and the port belongs to scope `c64`.
- **`c64`** (E2): the whole machine, stepped cycle by cycle through `C64::oracleCycle()`; the drives and the expansion
  port are not stepped. A bare `C64` has a zeroed configuration, so the runner calls `resetConfig()` and sets
  `Opt::VICII_REVISION` to `PAL_6569_R3`; the defaults give CIA 6526 with the timer B bug. With the Open ROMs profile
  it needs no Commodore ROM: the runner installs VirtualC64's embedded Open ROMs with `installOpenRoms()`, byte for
  byte the files `packages/web/assets.lock.json` pins ([open-roms.md](../references/open-roms.md)), so these
  comparisons run in CI on every push. With `"roms": "env"` it copies the KERNAL, BASIC and character images of the
  folder `C64_ROMS` names into its ROM array at `$E000`, `$A000` and `$D000` instead
  ([virtualc64-memory.md](../references/virtualc64-memory.md)), so comparisons on Commodore's ROMs run where `C64_ROMS`
  is set (section 11.4). The oracle's reset loads the program counter from the vector at once, so the runner holds its
  CPU through RDY for two cycles and writes the two vector reads itself, which puts its first opcode fetch in cycle 2,
  as the core's is ([the CPU design](cpu.md), D8). Peddle goes on executing after a JAM opcode, so from the cycle
  `cpuDidJam()` runs the runner pulls its own RDY bit and writes `j ffff --` until a reset. A `reset` event calls
  `C64::softReset()`, which clears the CPU's registers, `rdyLine` and `irqLine`, so the runner carries A, X and Y over,
  sets `S - 3` and the I flag, and pulls the VIC-II's bits of `rdyLine` and `irqLine` again as they were before the
  call, since the VIC-II keeps its state and moves a line only when its BA value changes or an interrupt update is due
  ([virtualc64.md](../references/virtualc64.md)). It holds the CPU through its own RDY bit for the reset sequence and
  counts the sequence's seven steps itself, one in each cycle in which the VIC-II does not hold RDY, as this CPU's
  steps are held ([the CPU design](cpu.md), section 6.5), and writes the `x` lines and the two vector reads (section
  11.3). In `lines`, bit 2 is the oracle's `vic.baLine.current()` and bit 3 its `vic.baLine.delayed()`, sampled after
  the whole cycle.

Both emulators have the same command line:

```
<runner> --start <file.start.json> [--out <trace file>] [--frame <frame file>]  # the trace goes to stdout without --out
```

`pnpm trace:compare <file.start.json>` (`tools/trace-compare.mjs`) starts both, reads the two streams side by side
without storing them, and exits 0 when they are equal to the end. On the first difference it prints the cycle, the
columns that differ with both values, and the 16 lines before it from each side, and exits 1.

The full form is `node tools/trace-compare.mjs <file.start.json> [--skips <file>] [--ours <trace file>] [--oracle <trace
file>] [--frame] [--ours-frame <frame file>] [--oracle-frame <frame file>] [--require-oracle]`; the three frame options
are section 11.5's. It holds only each side's current buffer and its last 2,048 consumed bytes, so a trace of any length
is never stored; `--ours` and `--oracle` read a stored trace instead of starting that runner. The headers' `v`, `scope`,
`columns` and `start` must be equal, and `start` must be the SHA-256 of the start-state file; `model` is compared when
either header has it, and `producer` is not. Exit codes: 0 equal, or skipped; 1 a difference; 2 a usage error, a wrong
skips file, headers that do not match, a frame file that is missing or malformed, or a runner that failed. A column is
named `<group letter>.<field>`: `b.k`, `b.addr`, `b.data`, `b.lines`, `c.pc`, `c.a`, `c.x`, `c.y`, `c.s`, `c.p`,
`v.raster`, `v.linecycle`, `v.irqs`, `1.ta`, `1.tb`, `1.icr`, `1.cra`, `1.crb`, the same five for `2`, `p.dir`,
`p.data`, and `cycle` for the line's number. The report names the first differing cycle, one line for each differing
column (`b.k: ours r, oracle n`), the 16 lines before it from each side, and the two differing lines, then one line for
each skip entry that masked a line. The comparison builds the oracle by running `fetch.mjs`; when `git`, `cmake` or the
C++ compiler is missing it prints `trace-compare: skipped: ...` and exits 0, but with `--require-oracle`, or where `CI`
is `true`, it exits 2 instead.

Where VirtualC64 fails a VICE test program, the test program wins: `tools/oracle/skips.json`, `{ "v": 1, "skips": [...] }`,
lists each such behaviour as `{ id, tests, columns, from?, to?, when?, reason, evidence }`. `tests` holds `"*"` or
start-state paths, `columns` the column names above, `from` and `to` a range of cycles, inclusive, and `when` an
`{ "opcode", "cycle" }` pair that selects the one cycle of an instruction with that opcode, as this project's side of
the trace counts it, where a held line counts as the cycle it waits for
([ADR-1026](../decisions/1026-the-oracles-runner-holds-its-cpu-where-rdy-holds-plas-stack-read.md)). In scope `cpu`,
`evidence` is a SingleStepTests file this project's CPU passes
([ADR-1018](../decisions/1018-in-scope-cpu-a-singlesteptests-file-is-evidence-for-a-skip.md)); in scope `c64` it is
the same kind of file only when the entry masks nothing but `b.k`, `b.addr` and `b.data` of one opcode's cycle
([ADR-1024](../decisions/1024-a-singlesteptests-file-is-evidence-for-a-cpu-bus-skip-in-either-scope.md)), and
otherwise it names the VICE test program. The comparison masks those columns for those tests and prints the note. A
skip without evidence is never added.

#### 11.2 The trace format

A trace is UTF-8 text, one line per master cycle, fields separated by one space, numbers in lowercase hexadecimal of
fixed width except the cycle. The first line is a header:

```
#ncode-c64-trace {"v":1,"scope":"c64","producer":"ncode-c64 0.1.0","model":"6569","columns":["bus","cpu","vic","cia1","cia2","port"],"start":"<SHA-256 of the start state file>"}
```

Then one line per cycle, starting at cycle 0, the cycle of the first fetch from the reset vector, the read of `$FFFC`
([6510-cpu.md](../references/6510-cpu.md)), which is also the master counter's cycle 0 ([the CPU design](cpu.md), D8);
the reset sequence before it is not traced, and after a `reset` event the cycles before its vector read are the `x`
lines. A line is the cycle number in decimal, then one group per column set, each introduced by its letter:

```
<cycle> b <k> <addr> <data> <lines> [c <pc> <a> <x> <y> <s> <p>] [v <raster> <linecycle> <irqs>] [1 <ta> <tb> <icr> <cra> <crb>] [2 ...] [p <dir> <data>]
```

| Group | Fields | Meaning |
| --- | --- | --- |
| `b` (bus), every line | `k` | `r` read, `w` write, `s` opcode fetch, `h` the CPU is held by RDY and made no access, `j` the CPU is jammed, `n` the oracle's CPU made no access in a cycle that RDY does not hold and no JAM opcode explains, `x` a cycle of the reset sequence before the vector read, after a `reset` event: its five steps and each cycle RDY holds one of them |
| | `addr` (4), `data` (2) | The CPU's address bus, and the byte read or written; `data` is `--` for `h`, `j`, `n` and `x`, `n` and `x` lines have `----` and `--`, and `addr` follows the two rules below the table |
| | `lines` (2) | At the cycle's end: bit 0 IRQ asserted, bit 1 NMI asserted, bit 2 BA low, bit 3 the VIC-II holds the bus in phase 2 |
| `c` (CPU), only on `s` lines | `pc` (4), `a`, `x`, `y`, `s`, `p` (2 each) | The registers as the instruction about to be fetched finds them; `pc` equals `addr`. Bits 4 and 5 of `p` are written as 1. |
| `v` (VIC-II) | `raster` (3), `linecycle` (2), `irqs` (2) | The raster counter and `$D019` as a read at this cycle's end returns them, and the cycle within the line, from 1 |
| `1`, `2` (CIAs) | `ta`, `tb` (4 each), `icr`, `cra`, `crb` (2 each) | Timer counters and registers as a read at this cycle's end returns them; `icr` is read without clearing it |
| `p` (processor port) | `dir`, `data` (2 each) | `$00` and `$01` as read |

Registers appear only at instruction boundaries because the two emulators may update a register in different cycles
inside an instruction while agreeing on every bus access and on the state between instructions
([6510-cpu.md](../references/6510-cpu.md) describes the overlap of an instruction's last cycle with the next fetch).
Scope `cpu` has the groups `b` and `c`. Pixels are never in a trace; from E3 they are compared by screenshot.

Two rules belong to the trace writer, the same in both emulators, so that the two CPUs, which differ in what they do
in these cycles, write the same lines ([the CPU design](cpu.md#11-the-trace), section 11):

- **An `h` line's address is the waiting read's.** A held CPU makes no access, so the writer keeps `h` lines back
  and fills in their `addr` from the next line that is not `h`, the read that was waiting: `ffff` from a `j` line,
  `----` from an `x` or `n` line. An `h` line still waiting when the trace ends is written with `----`.
- **A `j` line is `j ffff --`,** from cycle 2 of a JAM opcode until reset, whatever the bus shows: the oracle's CPU
  makes no access after a JAM opcode's fetch, and this CPU makes the reads SingleStepTests records
  ([the CPU design](cpu.md#95-jam), section 9.5).

Only the oracle's runner writes `n`, because this CPU accesses the bus in every cycle. An `n` line differs from this
CPU's line and is equal only through a skip entry with evidence (cycle 3 of PLA, [peddle.md](../references/peddle.md)).
Where RDY is low in that cycle, the oracle's runner holds its CPU until the cycle this CPU's held read runs in and
writes the `n` line there, so the held lines before it carry `----` on the oracle's side and the read's address on this
side, and the same entry masks their `b.addr` (ADR-1026).

Example, scope `cpu`:

```
#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 0.1.0","columns":["bus","cpu"],"start":"…"}
0 b r fffc 00 00
1 b r fffd 04 00
2 b s 0400 d8 00 c 0400 00 00 00 fd 34
3 b r 0401 a2 00
4 b s 0401 a2 00 c 0401 00 00 00 fd 34
```

Example, scope `c64`, the first three cycles of the boot on the Open ROMs (the `v` group's `irqs` is `$D019`, the
CIAs' timers read `ffff`, and the port reads `$00` and `$17`):

```
#ncode-c64-trace {"v":1,"scope":"c64","producer":"ncode-c64 0.1.0","model":"6569","columns":["bus","cpu","vic","cia1","cia2","port"],"start":"…"}
0 b r fffc e2 00 v 138 01 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17
1 b r fffd fc 00 v 000 02 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17
2 b s fce2 78 00 c fce2 00 00 00 fd 34 v 000 03 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17
```

#### 11.3 The start state

A start state is one JSON file both runners read, so a comparison is repeatable from one input:

```json
{
  "v": 1,
  "scope": "c64",
  "model": "6569", "cia": "6526", "sid": "6581",
  "roms": "open-roms",
  "ram": { "pattern": "blocks", "period": 128, "first": 0, "second": 255 },
  "columns": ["bus", "cpu", "vic", "cia1", "cia2", "port"],
  "inject": [ { "cycle": 2500000, "address": 2049, "file": "irq-test.prg", "skip": 2 } ],
  "events": [ { "cycle": 2600000, "type": "keys", "words": [0, 0, 0] } ],
  "stop": { "cycles": 4000000 }
}
```

- **Power-on:** both runners build the machine from `model`, `cia` and `sid`, install the same ROMs (`"open-roms"`, or
  `"env"` for the folder in `C64_ROMS`) and power on; then each writes `ram` into RAM when the file has one, since
  both power-ons fill RAM, so neither depends on the other's power-on default, and without `ram` both hold the same
  pattern, each power-on's own ([virtualc64-memory.md](../references/virtualc64-memory.md)). `"blocks"` alternates
  `period / 2` bytes of `first` with as many of `second`; the product's own power-on pattern is the setting
  `ramPattern` of `C64Bus`, `'vice'` by default, which is the oracle's default and VICE's pattern.
- **Alignment:** cycle 0 is the read of `$FFFC`. Every `cycle` in the file counts from there.
- **Injection:** at the named cycle, before any chip steps (scheduler slot `INJECT` in the core), the bytes are written
  straight into RAM in both emulators. A harness starts a program with injections alone, by writing the program and
  the memory locations that make the ROM run it; those locations are the harness story's to cite. Snapshots are never
  used: the two formats differ.
- **Events:** at a cycle, input changes, in scope `c64` also a `reset`, and in scope `cpu` `irq` and `nmi` line
  changes.
- **Scope `cpu`:** `ram` may instead name an image file loaded at `$0000`, and `"vector": 1024` writes the reset
  vector, so Dormann's image starts at `$0400` ([dormann-functional-test.md](../references/dormann-functional-test.md)).
- **Stop:** after `cycles`; at a debug cartridge write, outside scope `c64`, whose `stop.debugCart` must be absent or
  false; or, in scope `cpu`, when the program counter stays on one address (`"pcLoop": true`).
- **Scope `cpu` in full:** `columns` is `["bus", "cpu"]`. `ram` is `{ "pattern": "blocks", "period", "first",
  "second" }` or `{ "file": "<path>" }`, an image of 1 to 65,536 bytes loaded at `$0000` over zeroed RAM. An `inject`
  entry holds either `"file"`, with an optional `"skip"` of leading bytes, or `"bytes"`, an array of byte values. An
  `events` entry is `{ "cycle", "type": "irq" or "nmi", "asserted": true or false }`: at that cycle, before the CPU
  steps, it pulls the line low or releases it. `stop.cycles` is required, so a JAM opcode never runs forever. A path
  is relative to the start state's folder, and keys the scope does not use are ignored. Injections and line events
  both fire from the `INJECT` slot, in cycle order and, within a cycle, injections first, each in the file's order.
- **Scope `c64` in full:** `v` is 1, `scope` is `"c64"` and `model` is `"6569"`; `cia` and `sid` are optional, `"6526"`
  and `"6581"` when present; `roms` is `"open-roms"` or `"env"`, which each runner refuses, exiting 1, where `C64_ROMS`
  is unset; `columns` is exactly `["bus", "cpu", "vic", "cia1", "cia2", "port"]`. `ram` is optional and is the `blocks`
  pattern only, never a file; each runner writes it after power-on and before cycle 0. `inject` is as in scope `cpu`. An
  `events` entry is `{ "cycle", "type": "keys", "words": [lo, hi, special] }`, the keyboard matrix as the input block
  holds it (section 4.3: bit `PA × 8 + PB` of the 64 bits `hi:lo`; `special` is 0), or `{ "cycle", "type": "reset" }`.
  `stop.cycles` is required and `stop.debugCart` must be absent or false, since the debug cartridge belongs to the
  harness story. Within a cycle injections apply first, then events, each in the file's order, before any chip steps. A
  `reset` calls `C64Machine.reset()` in the core and `C64::softReset()` in the oracle; the VIC-II's raster counter, line
  cycle and `$D019` run on across it in both, and so do its interrupt and BA: the oracle's soft reset zeroes the CPU's
  line masks, and its runner pulls the VIC-II's bits again (section 11.1). A reset may fall in any cycle. Where the
  VIC-II pulls BA, RDY holds the steps of the reset sequence as it holds any read: each cycle before the vector read is
  an `x` line, a held one included, and a held vector read is an `h` line with the vector's address. The sequence and
  its hold are this design's ([the CPU design](cpu.md), section 6.5), and the oracle's runner writes them as the core
  does, since the oracle has no reset sequence; what the comparison holds is the VIC-II, the lines and the CPU after
  the sequence.
- **Starting a program on the Open ROMs:** at cycle 0 inject `09 80 09 80 c3 c2 cd 38 30` at `$8000` and the program at
  `$8009`. The KERNAL's reset routine compares `$8004` to `$8008` with `CBM80` and jumps through `($8000)`, so the
  program's first fetch is cycle 111 ([open-roms.md](../references/open-roms.md#how-the-kernal-starts-a-cartridge)). A
  program banks the ROMs out (`$00 = $2F`, `$01 = $35`) and uses vectors injected at `$FFFA`.
- **`pcLoop`:** the run stops after the last cycle of an instruction that leaves the program counter at its own
  opcode's address, such as `JMP *` or a branch to itself, or of an interrupt sequence whose vector is the address of
  the last opcode fetched, and the trace's last line is that cycle's. Both runners test it from cycle 2, the first
  opcode fetch, never in cycles 0 and 1, which read the reset vector.
- **The runner:** `node tools/trace.mjs --start <file.start.json> [--out <trace file>] [--frame <frame file>]` for both
  scopes, the command line of section 11.1. Before cycle 0 it runs reset's first five cycles untraced, so that cycle 0
  is the read of `$FFFC` (in scope `c64`, `C64Machine.powerOn()` runs them with no other chip stepped and the master
  counter at 0, [the CPU design](cpu.md), D8), and in scope `cpu` it sets both magic constants to `$EE`
  ([ADR-1021](../decisions/1021-the-ane-and-lxa-magic-constants-are-ef-in-the-product-and-ee-under-test.md)).

#### 11.4 The test suites

| Suite | Checks | Source and pin | Needs |
| --- | --- | --- | --- |
| SingleStepTests 65x02, `6502/v1` | Every opcode, every bus cycle | [singlestep-tests.md](../references/singlestep-tests.md); MIT | nothing |
| Dormann's functional test | Documented opcodes, whole program; passes when the program counter stays at `$3469` | [dormann-functional-test.md](../references/dormann-functional-test.md); GPL-3.0 | nothing |
| Lorenz 2.15 | CPU, port, banking, CIA on the whole machine | [lorenz-suite.md](../references/lorenz-suite.md); public domain by its own headers | Commodore's KERNAL |
| VICE test programs | Every chip; exit code at `$D7FF` (`$00` pass, `$FF` fail) or a reference screenshot | [vice-testprogs.md](../references/vice-testprogs.md); no licence file | per test |
| Oracle comparisons | Trace equality, and with `--frame` the pixels of the last whole frame | sections 11.1 and 11.5 | Open ROMs or `C64_ROMS` |
| VICE `x64sc` screenshots | A second opinion where the oracle skips a behaviour | [vice.md](../references/vice.md) | `C64_ROMS`, a VICE install |

The oracle comparisons of scope `c64` are the start states `test/trace/c64-*.start.json`, twenty-six files. CI runs all
of them on every push, on Linux and on Windows, on the Open ROMs; each is equal to the oracle up to the skip
`peddle-pla-stack-read`, which the boot meets in cycle 3 of `PLA`, `c64-cia1-sdr-switch` also up to the skip
`vice-sdr-switch-flag`, and `c64-vic-sprite-pixels` also up to the 14 skips `vice-d01e-hold-irq-1` to
`vice-d01e-hold-irq-10` and `vice-d01e-hold-read-1` to `vice-d01e-hold-read-4`, which mask the hold of `$D01E`
([the VIC-II design](vic-ii.md), section 18):

- `c64-boot`: the boot to the start screen, 1,000,000 cycles, with the KERNAL's idle loop and its CIA 1 interrupts.
- `c64-keys`: two keys pressed and released through `keys` events, one in each word of the matrix (`lo`: PA1, PB2;
  `hi`: PA4, PB0), read by the KERNAL's keyboard scan.
- `c64-reset`: a `reset` event in the lower border, the five `x` lines and the second boot.
- `c64-reset-ba`: three `reset` events around bad lines: one while BA is low, one whose read of `$FFFC` BA holds and
  one whose read of `$FFFD` BA holds.
- `c64-reset-irq`: a `reset` event while the VIC-II asserts its interrupt, and one while it also pulls BA; the line
  stays low until the next boot's handler acknowledges the interrupt.
- `c64-reset-cia`: three `reset` events while CIA 1 holds IRQ with the I flag set: one before CIA 2's timer pulls NMI,
  one after the CPU has taken that NMI and its handler has returned without reading `$DD0D`, and one in the cycle the
  NMI sequence would start in, the poll having found the NMI in the cycle before. Each CIA's reset releases its line,
  and the reset drops the NMI not yet taken: `reset()` clears `nmiSeen` and `doNmi` ([the CPU design](cpu.md),
  section 6.5), and VirtualC64's soft reset zeroes Peddle's edge and level detectors, `doNmi` and `doIrq`
  ([virtualc64.md](../references/virtualc64.md)).
- `c64-golden`: a short program with a raster interrupt, whose trace is also kept as a golden file.
- `c64-vic-raster-irq`: a raster interrupt every three lines, bad lines and the held CPU included.
- `c64-vic-compare-312`: a write to `$D012` in every cycle of the line, among them cycle 63 of line 311.
- `c64-vic-side-border`: a loop of 17 cycles that writes `$D016` twice, so that on some lines the write falls in
  cycle 56 and opens the right border; the trace holds the cycle, the bus and the raster, and the frame comparison of
  section 11.5 holds the pixels of the opened border, as the unit tests do.
- `c64-vic-sprite-dma`: five sprites, the first on a bad line, no two on the same pixels and none on a foreground pixel,
  and a loop of 26 cycles that writes 0 and `$FF` to `$D017` and reads `$D01E` and `$D01F`, so that the writes fall in
  cycle 15, where they crunch MCBASE, and in cycle 56; the trace holds the cycles the sprites' DMA stops the CPU in, and
  both collision registers read 0.
- `c64-vic-sprite-pixels`: eight sprites over multicolour text of 38 columns, the first on a bad line: one X-expanded, a
  multicolour one under it, one Y-expanded behind the foreground, four whose X has its ninth bit, one of them under the
  right border, and two that meet on the idle bytes of the data bus. A first loop reads `$D01E` and `$D01F` and
  acknowledges their interrupts; a second, of 68 cycles, also writes `$D017`, `$D01D`, `$D01C`, `$D01B`, `$D027` and
  `$D025` and moves sprite 7 a pixel a turn, so that each write falls in every cycle of the line. The frame comparison
  of section 11.5 holds the sprites' pixels.
- `c64-vic-mcm-split`: the program of `c64-vic-sprite-pixels` with its sprites off, whose second loop, of 74 cycles,
  also writes `$D016` with bit 0 clear, so that each write falls in every cycle of the line and changes MCM, CSEL and
  XSCROLL in the middle of a line. XSCROLL stays even, so each load sets the multicolour flip-flop at an even pixel and
  the fifth pixel of a step takes a new pair: no pixel holds a pair into standard text mode after a write that clears
  MCM, where the core shows the pair's high bit and the oracle its low one ([the VIC-II design](vic-ii.md), section 15).
  The frame comparison of section 11.5 holds the pixel from which a write's MCM shows.
- `c64-vic-lightpen`: CIA 1's PB4 pulled low and released in a loop, so the VIC-II latches LPX and LPY in the step after
  a falling edge, once a frame, and latches LPX 209 and LPY 0 in cycle 2 of line 0 where the loop holds LP low across
  the frame's start.
- `c64-vic-bmm-charrom`: a write that sets BMM in cycle 22, 25 or 28 of line 157, once a frame, where the bitmap's
  addresses from `$1000` are in the character ROM and the text's at `$0800` are not, so the g-access of the next cycle
  reads the mixed address of the oracle's `gAccessAddr65x`; the CPU fetches its next opcode from the open bus at `$DE00`
  in that cycle, and the byte, `$60` from the Open ROMs' character generator, is `RTS`.
- `c64-cia1-timer-irq`: CIA 1's timer A and the timer B that counts its underflows, with the IRQ.
- `c64-cia2-timer-nmi`: the same timers on CIA 2, with the NMI.
- `c64-cia1-tod`: CIA 1's time of day on a 50 Hz input, started and read through its latch in a loop, up to its
  first tenth.
- `c64-cia2-tod`: CIA 2's time of day, started while nothing else reads the chip, up to its first tenth.
- `c64-cia1-tod-alarm`: CIA 1's alarm on a stopped clock, with the IRQ: a write of the time's seconds that meets the
  alarm raises it, the same seconds written again raise nothing, and a write that leaves the alarm and one that meets it
  again raise it a second time.
- `c64-cia2-tod-alarm`: CIA 2's alarm on a stopped clock, with the NMI: a write of the alarm's hours that meets the time
  raises it, the same hours written again raise nothing, and two writes of the alarm's tenths, the second of which meets
  the time again, raise it a second time.
- `c64-cia1-sdr-switch`: CIA 1's serial port sending a byte that a switch to input cuts short, whose flag VICE's
  `cia1-sdr-icr-test2-0_7f.prg` expects three cycles after the write of CRA and VirtualC64 never sets.
- `c64-port-fade`: the processor port's input bits and the fade of their charge.
- `c64-jam`: a JAM opcode, with `j` lines from cycle 112 and the `ram` pattern.
- `c64-pla-held`: a loop of `PLA` and `PHA` over the bad lines, with a `PLA` whose third cycle is the first cycle of BA
  low, from cycle 6248.
- `c64-cli-sei-held`: a loop of `CLI` and `SEI` over the bad lines, with CIA 1's timer A pulling the IRQ every 41 cycles
  and CIA 2's the NMI every 113, so that a bad line holds a `CLI` and a `SEI` with an interrupt pending before the hold
  and first seen in it: a `CLI` from cycle 9272, and a `SEI` from cycles 5240, 5744 and 48584
  ([the CPU's design](cpu.md), section 7).

`test/trace/commodore-boot.start.json` boots Commodore's ROMs (`"roms": "env"`) for 5,000,000 cycles, through the
KERNAL's RAM test and its two reads of `$DD00`, at cycles 168 and 2,060,416 (measured on 2026-12-08 and recorded in
[virtualc64-cia.md](../references/virtualc64-cia.md)), whose bits 6 and 7 are the serial bus's CLK and DATA lines: with
no device on the bus, the core's CIA 2 and VirtualC64's read each line low only while their own PA4 or PA5 pulls it
(`packages/core/src/cia/cia2.ts`). Each of the three jobs of the ROM tests, `.github/workflows/roms.yml`, which split
the programs of Lorenz's suite and VICE's between them by the seconds `test/rom-seconds.ts` expects each to take
(`test/roms.ts`), builds the oracle and compares it where the ROM secrets are set, and `pnpm run test` compares it
where `C64_ROMS` is set and the oracle is built.

All test data is fetched, never committed: `tools/fetch-test-data.mjs <set>` reads `test/data.lock.json`, which names
each set's repository, commit and the SHA-256 of every file used, downloads into `.cache/test-data/<set>/`, and fails
on a mismatch. The story that adds a set computes its hashes at the first fetch from the pinned commit and commits them
in the lock. CI restores `.cache/` keyed by the lock's hash. Locally the Harte harness runs the opcode files present in
the cache, a small sample by default; CI runs all 256.

The core implements the debug cartridge as a machine option: a write to `$D7FF` stops the run with the "debug
cartridge written" stop reason and the value written ([vice-testprogs.md](../references/vice-testprogs.md)). Lorenz's
harness, `test/lorenz/`, boots Commodore's ROMs to READY, puts each program into RAM, types RUN and stops at the
program's first write to `$D7FF`, which each of the mirror's converted programs makes before its LOAD of the next
one ([lorenz-suite.md](../references/lorenz-suite.md)). `nextdisk1` to `nextdisk3`, which wait for a key and load from
drive 8, are listed as the drive's and not run.

VICE's harness, `test/vice/`, runs the programs `test/vice/programs.txt` lists: every line of type `exitcode` with a
program in VICE's `testbench/c64-testlist.in` from `CPU/`, `CIA/` and `interrupts/`, 342 lines. It starts each as
VICE's autostart does: it boots Commodore's ROMs to READY, puts the program at `$0801`, sets BASIC's VARTAB one past
it and feeds `RUN` and RETURN into the keyboard buffer. It stops at the program's first write to `$D7FF`, or at the
line's cycle limit, VICE's timeout, counted from power-on. A line's `cia-new` runs both CIAs as 8521s without the
timer B bug. A line expects a pass, a failure or no write, as VICE's list does, or the failure an open Bug records,
or names what the program needs and is not run: an NTSC VIC-II or the drive
([vice-testprogs.md](../references/vice-testprogs.md), "The CPU, CIA and interrupt programs").

The same harness runs the programs `test/vice/vicii.txt` lists: every line of type `exitcode` or `screenshot` with a
program in VICE's `VICII/` that names no NTSC standard and not `vicii-new`, 168 lines that VICE runs on the PAL 6569 or
its default, the C64C's 8565. Each runs on the old CIA. A line of type `screenshot` takes the frame when the program
writes `$D7FF` or reaches its limit, crops it to the 384 by 272 pixels of VICE's PAL screen, maps it through the Pepto
palette and compares it pixel for pixel with the program's plain reference, `references/<program>.png`, the one VICE
compares a 6569 run with. A line expects a pass, or the failure an open Bug records
([vice-testprogs.md](../references/vice-testprogs.md), "The VIC-II programs").

[vice.md](../references/vice.md), "Command line used for headless testing", gives the `x64sc` command line that runs a
screenshot line of VICE's list headless at the pinned tag, the testbench's options with `+logcolorize` first and
`-drive8type 1541`, each with its reason, and the build it runs on. The story that wires the differential screenshots
starts from it.

#### 11.5 The frame comparison

The trace holds no pixel, so a comparison of scope `c64` has a second artifact, the frame file
([ADR-1036](../decisions/1036-the-oracle-comparison-compares-the-last-whole-frame-of-a-run.md)). With `--frame <frame
file>` each runner also writes the last whole frame of its run: the frame as it stands after the last cycle of the last
frame that ends at or before `stop.cycles`, a frame being 312 lines of 63 cycles on the 6569. A run that ends before its
first frame is complete has none, and the runner exits 1; in scope `cpu`, `--frame` is a usage error.

The file is text. Its first line is `#ncode-c64-frame <width> <height> <first line> <first column>`, and each line after
it is one row of runs `<index>*<count>` separated by spaces, the palette index as one hexadecimal digit. The window is
the one the oracle draws, `#ncode-c64-frame 384 284 16 104`: lines 16 to 299 and, of each, the pixels of cycles 14 to
61, columns 104 to 487 of this project's frame, which `frameText` of `packages/core/src/headless/c64-frame.ts` crops to
it. `tools/oracle/src/c64-frame.h` reads the texture of VirtualC64's last finished frame through `VICII::oracleFrame()`
and writes each texel as its place among the 16 colours `VICII::getColor()` returns, or as `?` when it is none of them,
which no reader accepts ([virtualc64-vicii.md](../references/virtualc64-vicii.md), "The frame's texture").

`pnpm trace:compare <file.start.json> --frame` gives each runner a frame file in a temporary folder and, once the traces
are equal to the end, compares the two frames pixel by pixel. It prints `trace-compare: frame equal, 384 by 284 pixels`,
or the first pixel that differs with its line, its column, its X coordinate and both colours, the number of pixels that
differ and that row of each side, and exits 1. `--ours-frame` and `--oracle-frame` read a stored frame file instead, and
a stored trace needs its side's stored frame. A frame file that is missing or malformed, and two headers that differ,
are exit 2. No entry of `tools/oracle/skips.json` masks a pixel. CI's Oracle jobs pass `--frame` for every
`test/trace/c64-*.start.json` whose run holds a whole frame; `c64-vic-side-border` is one, and the lines of its frame
whose right border is open equal the oracle's.

### 12. The benchmark

`pnpm bench` runs the headless runner for 60 seconds of machine time on PAL and on NTSC, 3,008 and 3,590 frames, with
the tracing off, and writes one JSON object: `v`, `workload`, `runs` and `machine` (the platform, architecture,
runner image, CPU model and Node.js version), and a `pal` and an `ntsc` object, each with `frames`,
`cyclesPerFrame`, `avgMsPerFrame`, the gated figure, and `worstMsPerFrame`. It runs three times, and each standard
reports the run whose `avgMsPerFrame` is the median
([ADR-1015](../decisions/1015-a-benchmark-gates-the-average-frame-time.md)). The page has a `/bench` route that runs
the same workload in the Worker, for the device measurements.

The workload is the whole machine on the Open ROMs from power-on: they boot to their start screen and then blink its
cursor, so most frames run the KERNAL's idle loop with CIA 1's interrupts and the VIC-II's bad lines. Every frame runs
that standard's cycles: until E5 adds the NTSC models, the `ntsc` figure runs the PAL machine for NTSC's frames. The
story that adds a chip adds that chip's load. `--workload <folder>` runs the images `kernal.bin`, `basic.bin` and
`chargen.bin` of a folder instead, as the tests do. `--core <folder>` measures the core of another checkout of the
repository: `tools/bench.mjs` loads `packages/core/src/machine.ts` from that folder and keeps its own workload, frame
counts and timing loop.

The gate compares a commit with its base on one machine, so the runner's hardware cancels and no figure is recorded
([ADR-1023](../decisions/1023-the-benchmark-gate-compares-a-commit-with-its-base-on-one-machine.md)). CI's Benchmark
job runs `node tools/bench-compare.mjs`, which:

1. takes HEAD's first parent as the base: the target branch's tip for a pull request, whose checkout is GitHub's
   merge commit, and the commit before for a push to the default branch. `--base <rev>` names another revision and
   `--base-dir <folder>` a checkout already on disk;
2. writes the base's files to a temporary folder with `git read-tree` into a temporary index and
   `git checkout-index`, which touch neither the working tree nor the index;
3. runs five pairs (`--pairs <n>`), each one run of the base, through `--core`, and one of the head, base first in
   even pairs and head first in odd ones;
4. passes the pairs to `tools/bench-gate.mjs`, which takes each pair's `avgMsPerFrame` of the head divided by the
   base's, fails when a standard's median over the pairs is above 1.10, unless `--exempt` marks the change exempt, and
   prints the head's worst frame without gating it.

| Case | Outcome |
| --- | --- |
| HEAD has no parent in a full clone, as the first commit | The head alone is measured and printed; exit 0 |
| HEAD has no parent in a shallow clone | Exit 2: the job's checkout needs `fetch-depth: 2` |
| A pull request's HEAD is not a merge commit | Exit 2: its first parent is not the target branch |
| `--exempt`, and a standard's median is above 1.10 | The ratios are printed, with a line and a warning that the change is exempt; exit 0 |
| A run of the base fails: its core can't be loaded, or jams or throws on the head's workload | Not comparable: a warning, the head alone is measured and printed; exit 0 |
| A run of the head fails | Exit 1 |

A base fails this way when a story changes the workload or the interface the harness drives; its pull request is not
gated, and the commit after it is.

`node tools/bench-ab.mjs --base-dir <folder>` compares the cores of two checkouts, for a plan that speeds up a step, and
gates nothing. It loads `packages/core/src/machine.ts` from this checkout, the head, and from the checkout the folder
holds, the base, into one Node.js process, powers on a machine of each on the Open ROMs, or on the images of the folder
`--workload <folder>` names, and alternates rounds of 100 frames (`--frames <n>`) between them: one round of each that
it doesn't count, then 40 rounds (`--rounds <n>`), base first in even rounds and head first in odd ones. Each standard
prints the median of the rounds' ratios of the head's time to the base's, with its quartiles. Both machines run in one
process, where the pairs `tools/bench-compare.mjs` runs are separate processes.

A pull request that adds a chip's output and carries the label `benchmark-exempt`, which only someone with write access
sets, is exempt from the limit of 1.10
([ADR-1033](../decisions/1033-a-story-that-adds-a-chips-output-may-land-above-the-benchmark-gate.md)). The job first
runs `node tools/bench-exempt.mjs`, which reads through `gh api` the labels of the pull request the run belongs to: for
`pull_request`, the event's pull request; for `merge_group`, the one the merge group's `head_ref`,
`refs/heads/gh-readonly-queue/<base>/pr-<n>-<sha>`, names; for `push`, the one whose merge commit is the pushed commit.
It prints `exempt` when that pull request carries the label, and `gated` when it doesn't, when no pull request merged a
pushed commit and for any other event; a read that fails fails the job. For `exempt` the job runs
`node tools/bench-compare.mjs --exempt`, and the gate prints every ratio, says that the change is exempt, warns in
GitHub Actions and passes a standard above 1.10. The labels are read as the job runs, never from the event's payload, so
a person who sets the label after the job failed re-runs the job, and the merge queue's run and the run on the merged
commit pass as the pull request's did.

A GitHub-hosted runner label can assign more than one CPU model: in December 2026, `ubuntu-latest` assigned an
Intel Xeon 6975P-C, an AMD EPYC 9V74 and an AMD EPYC 7763, and `ubuntu-26.04-arm` assigned Arm parts `0xd49` and
`0xd84` ([ADR-1023](../decisions/1023-the-benchmark-gate-compares-a-commit-with-its-base-on-one-machine.md)). So a
claim that a label is one model rests on several CI runs that report their `machine.cpu` from `pnpm bench`, never
on a runner's documentation alone, and a plan that picks a runner for a job whose figures depend on the CPU model
checks those runs first.

## Security Analysis

| Threat | Mitigation | What remains |
| --- | --- | --- |
| A crafted media file (`.d64`, `.g64`, `.crt`, `.tap`, `.t64`, `.sid`, a snapshot) crashes or misleads the parser | Parsers run in the Worker over typed arrays, check every length and offset against the file's size, and reject a file instead of guessing; a snapshot's versions and hashes are checked before any block is adopted | A valid image can still run any C64 program, which is the product's purpose; the machine has no access beyond its own memory |
| A hostile page embeds the emulator and sends messages | The embed accepts messages only from `window.parent`, binds to one origin, validates each message's shape and size, and exposes no storage: an embed cannot read the ROMs stored on the site | The host controls what the embed runs, as intended |
| Another window posts messages to the embed | `event.source` and the bound origin are checked on every message | — |
| A user's ROM images leak | ROMs stay in the browser's storage and the Worker's memory; the site has no server side and sends no request with user data | A browser extension or the host of an embed can read what the user gives it |
| A fetched input changes upstream (test data, Open ROMs, Tank Wars, wasi-sdk, VirtualC64) | Every fetch is pinned to a commit or release and checked against a SHA-256 in a committed lock file | The first hash is trusted when it is recorded |
| The SID module is given a bad log | The wrapper bounds the entry count, register and index; a WebAssembly module cannot reach memory outside its own | A wrong sound |
| Shared memory widens side-channel attacks | The page gets `SharedArrayBuffer` only when it is cross-origin isolated, which is what the COOP and COEP headers are for | — |
| The site is framed to trick clicks | Only `/embed/` is meant for framing; it holds no account, no stored ROM and no setting worth a click | The main page can be framed too, since GitHub Pages sets no frame policy |

## Failure Modes

| Failure | Impact | Detection | Response |
| --- | --- | --- | --- |
| The isolation headers are missing | No `SharedArrayBuffer` | `crossOriginIsolated` is false | The page runs on the transfer path and the panel shows it; the check job of `.github/workflows/pages.yml` fails on the live site |
| WebAssembly or the JIT is blocked, as in Lockdown Mode | No SID; a slow core | `typeof WebAssembly`, and instantiating the SID module fails | The page says what is blocked and why the emulator cannot start |
| The AudioContext is suspended | No audio clock | `AudioContext.state` | The timer paces the machine until a user gesture starts audio |
| The AudioWorklet's processor does not load | No sound, no audio clock | `audioWorklet.addModule` rejects | The page shows the error and turns its Sound switch off, and the timer paces the machine |
| The device is too slow | Underruns, slow motion | `A_UNDERRUNS`, `S_EMU_US_AVG`, `S_WARNINGS` bits 0 and 1 | The page shows a warning and offers to turn the TV look off; emulation is never thinned |
| The tab is hidden and its timers throttled | The machine stalls | The page's visibility | The page pauses the machine while hidden, by default, which turns its audio off, and the `run` that resumes it turns the audio on with the audio cleared (section 7) |
| The WebGL context is lost | A blank screen | `webglcontextlost` | The presenter rebuilds; the machine keeps running |
| The CPU executes a jam opcode | The machine halts, as the real one does ([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)) | The "CPU jammed" stop reason | `S_RUN_STATE` 3; the page offers a reset |
| Browser storage is evicted or unavailable | Stored ROMs are gone | The index is empty or a file is missing | The ROM manager asks for the images again; the Open ROMs profile still works |
| The stored ROM index is damaged or of a later layout | No stored ROM can be read | The index holds no JSON, or not this layout | The ROM manager deletes nothing and opens no profile, and the page shows why |
| A ROM is an unknown dump | Possibly wrong behaviour | SHA-1 not in the table | A warning that never blocks |
| A fetch of pinned data fails or its hash differs | A build or a test cannot run | The fetch script's exit code | The build fails; a test that needs the data fails, never skips |
| ROM secrets or `C64_ROMS` are missing | ROM tests cannot run | The variable is empty | Those tests are skipped with a message, never failed |
| The oracle does not build on a platform | No comparison there | CMake's exit code | CI's `Oracle` job builds it on Linux and on Windows on every push |

## Decisions

Every decision is a record in [docs/decisions/](../decisions/README.md), linked from the Summary. Two decisions of the
brief have no record of their own, because they follow the template's:

- **D1. The front end** is Vite, React, MUI and strict TypeScript, as the template's
  [ADR-0095](../decisions/project-template/0095-a-web-frontend-uses-typescript-react-and-mui-and-a-documentation-site-uses-starlight.md)
  sets for every NCode web front end. It depends on the core's typed API and protocol, never on a chip.
- **D2. The repository layout** is the pnpm workspace of section 1, with tooling as Node `.mjs` scripts under
  `tools/`, as the template's
  [ADR-0021](../decisions/project-template/0021-tooling-is-written-in-nodejs-then-go-then-powershell.md) says.

## Open Questions

- **Q1.** Does the embed page also need `Cross-Origin-Resource-Policy: cross-origin`, so that a cross-origin isolated
  host page can frame it at all? Decided: [ADR-1004](../decisions/1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md);
  the site sends it with the two isolation headers.
- **Q2.** Which VICE files carry "or any later version"? Decided: the 526 source files the audit in
  [vice.md](../references/vice.md) covers, and
  [ADR-1019](../decisions/1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md) lets a port
  from them meet the per-file check.
- **Q3.** Under which terms may the Colodore and Pepto colour values be shipped?
  [palettes.md](../references/palettes.md) finds none stated. Decided:
  [ADR-1020](../decisions/1020-the-palettes-rgb-values-are-copied-as-facts.md) copies the values as facts, with
  credit.
- **Q4.** Does VirtualC64's core build with MSVC, and how is it stepped synchronously? Decided:
  [virtualc64.md](../references/virtualc64.md). Peddle steps synchronously through its public `reset()` and
  `execute()`, and the whole machine through `C64::oracleCycle()`, which
  `tools/oracle/patches/0002-whole-machine-step.patch` adds ([virtualc64.md](../references/virtualc64.md), "Stepping
  the whole machine"); the core builds with GCC and Clang, and CI's Windows job builds it with MSVC.
- **Q5.** The 1541's clock and the crystal divisors against a primary source: E6's kickoff.

## Rollout and Phases

Each phase is an epic; [ROADMAP.md](../../ROADMAP.md) links each one and its issue lists its stories.

| Epic | Delivers | Builds from this document |
| --- | --- | --- |
| E1. Foundation and the CPU | The workspace and CI, the clock, scheduler and bus, the state layout, the 6510, the test-data fetch, the headless runner, the oracle on the CPU, the benchmark | Sections 1 to 3, 4.5, 11, 12 |
| E2. The C64 without pixels | PLA, processor port, CIAs, keyboard, ROM manager, the VIC-II's timing core, the whole-machine oracle | Sections 2, 9, 11 |
| E3. The VIC-II on PAL | Graphics, the Worker and both transports, the presenter, the deploy, the first page | Sections 4, 5, 8 |
| E4. Sound and input | The SID module, the ring, pacing and drift, input, the library and the Open ROMs profile | Sections 4.1, 4.3, 6, 7, 9 |
| E5. NTSC and chip revisions | The other VIC-II models and the 6526A | Section 4.2 |
| E6. The true 1541 | The drive on its own clock, GCR, the serial bus | Section 2.1 |
| E7. Media | Tape, cartridges, REU and GeoRAM, the SID player | Sections 3, 5 |
| E8. Polish | Snapshots and rewind, the TV look, settings, offline use, the embedding API | Sections 4.5, 8, 10 |
| E9. Compatibility long tail | The full test programs and the compatibility list | Section 11 |

## References

- [The original brief](emulator-prompt.md).
- The source summaries in [docs/references/](../references/), each cited where it is used.
- The decision records in [docs/decisions/](../decisions/README.md), ADR-1000 to ADR-1021.
- The template's records [ADR-0015](../decisions/project-template/0015-a-pre-release-project-describes-the-product-as-it-is.md),
  [ADR-0021](../decisions/project-template/0021-tooling-is-written-in-nodejs-then-go-then-powershell.md),
  [ADR-0027](../decisions/project-template/0027-source-files-carry-a-copyright-and-spdx-license-header.md) and
  [ADR-0095](../decisions/project-template/0095-a-web-frontend-uses-typescript-react-and-mui-and-a-documentation-site-uses-starlight.md).
