# VICE CIA time-of-day (TOD): divider, latch, stop/start, alarm

## Sources (fetched 2026-12-12)

1. VICE source, official git mirror `VICE-Team/svn-mirror`, tag `r46514` (SVN r46514, 2026-12-06), commit `f29db75f4810308875cfe4b37351b03ac30c949d`, the commit [vice.md](vice.md) pins for `core/ciacore.c`. Files read under `vice/src/` (raw.githubusercontent.com at that commit), SHA-256:
   - `core/ciacore.c`, 2,644 lines, `54964dc36e72fc893a778edae4e39b9a4e9271e992cc60230a4090d0488b9c29`
   - `c64/c64cia1.c` `ae3e4ab1c7f8dd20147a4cc8bd08a6cb9a1453dcb796a3ae0c44b7fb9d8dac29`; `c64/c64cia2.c` (same `set_timing` body, lines 336-342)
   - `c64/c64.c` `54934bc02e0498b04165a13dbe808911cb38765bff00f8d6a56079391cfa8b3d`; `c64/c64.h` `23b26b78efac77c43fdf2fe20c399464dc0a9a7c0d103804d7ff65cea6bf816f`
   - `core/ciatimer.c` and `ciatimer.h` fetched; they hold the A/B timer pipeline only, no TOD code.
   The upstream repository named `vice-emu/vice-emu` was not used; the mirror above is the one [vice.md](vice.md) records.
2. VICE test programs `CIA/tod/readme.txt` and `hzsync0.asm` to `hzsync6.asm`, mirror `libsidplayfp/VICE-testprogs` (see [vice-testprogs.md](vice-testprogs.md)); read at the pin of vice-testprogs.md, commit `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f`.

Line numbers below are in `ciacore.c` at the commit above unless a file is named.

## Licence

Every file above carries the header "either version 2 of the License, or (at your option) any later version" (read for `ciacore.c` and `c64cia1.c`; `c64.c`, `c64.h`, `c64cia2.c` UNCONFIRMED). This file summarizes behaviour in prose with short excerpts; porting code is governed by ADR-1009 and [vice.md](vice.md)'s audit. The test programs' licence is UNCONFIRMED (see vice-testprogs.md).

## State (context fields)

`c_cia[CIA_TOD_TEN..CIA_TOD_HR]` is the running clock; `todalarm[4]` the alarm; `todlatch[4]` and `todlatched` the read latch; `todstopped`; `todtickcounter` the 0..5 divider; `todclk`/`todticks` the next power-tick time and its spacing; `power_freq`, `ticks_per_sec`, `power_tickcounter`, `power_ticks` the power-line model (savestate layout, lines 2181-2211, 2298-2317).

## Reset (lines 649-656)

Alarm cleared, `todlatched = 0`, `todstopped = 1`, hours register set to `1` ("the most common value"), `todlatch` loaded from the registers, `todtickcounter = 0`, and the power tick alarm armed at `clk + todticks`. So after reset the clock reads 01:00:00.0 and is stopped, as the readme's power-up section says. The power-line tick alarm itself is never stopped by a TOD register write; only the divider counting is gated by `todstopped`.

## Power-line tick (the TOD pin input), lines 1862-1923

`ciacore_inttod` runs from an alarm, once per power-line cycle, independent of the CIA register accesses. If `power_freq == 0` it re-arms 100000 cycles later and does nothing (1877-1882).

- Spacing: `todticks = ticks_per_sec / power_freq` (integer division, 1894). The machine passes these in `cia1_set_timing` / `cia2_set_timing` (`c64cia1.c` 517-523, `c64cia2.c` 336-342): `todticks = tickspersec / powerfreq`, `power_tickcounter = 0`, `power_ticks = 0`. Defaults at init are `C64_PAL_CYCLES_PER_SEC, 50` (`c64cia1.c` 484, `c64cia2.c` 303); `machine_change_timing` (`c64.c` 1391-1425, call at 1442-1447) passes `machine_timing.cycles_per_sec` and `power_freq`.
- Cycle constants (`c64.h`): `C64_PAL_CYCLES_PER_SEC 985248` (line 35), `C64_NTSC_CYCLES_PER_SEC 1022730` (line 42). Hence PAL at 50 Hz: 985248/50 = 19704.96, integer 19704 cycles (this project takes the oracle's 985249 cycles a second instead, `TOD_CLOCK`, which gives 19705, as ADR-1029 decision 1 says); NTSC at 60 Hz: 1022730/60 = 17045.5, integer 17045 cycles.
- Drift correction (1895-1920): `tclk = power_tickcounter * ticks_per_sec / power_freq` is the ideal elapsed time; if `power_ticks < tclk` the next spacing gets `+ lib_unsigned_rand(0, 3)` (`#define TODRANDOM`, line 1867), if greater, `- rand(0, 3)`. `power_tickcounter` counts up to `power_freq`; on reaching it, the spacing is forced to `ticks_per_sec - power_ticks` and both counters reset, so one emulated second holds exactly `ticks_per_sec` cycles. The random 0..3 term makes the tick spacing non-deterministic (VICE seeds `lib_unsigned_rand`; seed behaviour UNCONFIRMED). A deterministic emulator must not copy this randomness; the mean is `ticks_per_sec / power_freq`.
- Scheduling is relative to when the tick was due: `todclk = rclk + todticks` (1921-1922), `rclk = clk - offset`.
- Phase: the first tick is at reset clock + `todticks` (654-655). No code relates the tick phase to the CPU or raster beyond that; the phase of a real power line to the system clock is not fixed (readme: "neither frame rate nor ToD input are exactly 50 Hz").

## Pre-divider (tenths) and compare value, lines 1924-1951

Only when `!todstopped`, on each power tick: `update = (todtickcounter == (CRA & CIA_CRA_TODIN_50HZ ? 4 : 5))` (1936-1937). If `update`, `todtickcounter = 0`; otherwise `todtickcounter++` and, if it exceeds 5, it wraps to 0 (1941-1947). The code comment calls it a 3-bit ring counter (000, 001, 011, 111, 110, 100: six states); the match is 110 for 50 Hz, 100 for 60 Hz (middle bit = CRA7); "after a match there is a 1 tick delay ... and then the 1/10 seconds counter increases, and the ring resets to 000" (1925-1934).

Consequences, with the counter reset to 0 at start:

- 50 Hz (CRA bit 7 = 1): counter values 0,1,2,3,4; tenths advance on the tick that sees 4, i.e. every 5th tick (5 ticks per 0.1 s).
- 60 Hz (CRA bit 7 = 0): tenths advance on the tick that sees 5, i.e. every 6th tick.
- The compare reads CRA bit 7 live on each tick; CRA writes do not touch `todtickcounter` (the CRA store, around 1040-1060, only has the comment "bit 7 tod frequency"). hzsync6 relies on this: start at the 60 Hz match value 5, switch to 50 Hz while the counter is already 5; the compare value 4 is missed, the counter goes 5 -> 0 by the wrap at `> 5`, and the next tenth comes after 4 more ticks, so that interval is longer than usual. The readme words the same thing as "compared with 6 for NTSC, 5 for PAL" (its counter is 1-based; VICE's is 0-based). hzsync4 (switch frequency while running) expects no reset.
- The comparison happens only when a power tick occurs (readme: "The comparison is only done when the line clock ticks").

## Stop, start and reset of the divider (writes), lines 856-910

- Write to TOD tenths with CRB bit 7 = 0 (time): if `todstopped`, then `todtickcounter = 0` and `todstopped = 0` (891-896). If already running, the counter is untouched.
- Write to hours with CRB bit 7 = 0: `todstopped = 1` (898-900). The counter is not cleared at this moment; it is cleared on restart. While stopped the divider does not count (the `!todstopped` guard at 1924), so stop-then-start gives the same result as a reset at start.
- Writes to seconds or minutes: no effect on stop state or counter (hzsync2: no reset while running; hzsync3: omitting them while stopped still resets).
- Writes with CRB bit 7 = 1 (alarm) set `todalarm[addr - CIA_TOD_TEN]` only and never start, stop or reset anything (883-887; readme `write-stop.prg`).
- Reads never start the clock.
- CRB write (1093-1103) just stores `byte & 0xef`; bit 7 is consulted at each TOD register write (870, 883). Switching CRB7 does not reset the divider.
- Register masks on write (864-880): hours `& 0x9f` (bits 6-5 forced 0); when the written hours value `& 0x1f` is `0x12` and CRB7 selects time (not alarm), the AM/PM bit 7 is flipped, so writing 12 PM gives 12 AM and vice versa (readme `hour-test.prg`); minutes and seconds `& 0x7f`; tenths `& 0x0f`.

## Counting and carries, lines 1953-2014

On `update`: tenths `(ts + 1) & 0x0f`, wrapping to 0 when it equals 10; seconds low digit likewise at 10, high digit `& 0x07` wrapping at 6; minutes the same; hours: `09 -> 10` and `12 -> 01` with the carry into the tens digit (`hl = hh; hh ^= 1`); otherwise `hl = (hl + 1) & 0x0f`, and when the result is tens=1, units=2 (12) AM/PM `pm ^= 0x80`. Each digit is compared by value, so invalid BCD written to a register counts up within its field width (readme `fix-*.prg`), as the `& 0x0f` / `& 0x07` / `& 0x01` masks show. The registers are written back at 2011-2014; this is the only place the clock advances.

## Read latch, lines 1250-1276 and 1417-1424

A read of any of the four TOD addresses first copies the live registers into `todlatch` unless `todlatched` is set; then a read of tenths clears `todlatched`, a read of hours sets it; the returned byte is `todlatch[addr - CIA_TOD_TEN]`. So hours latches all four, and the latch holds until tenths is read; reading tenths alone (not preceded by hours) re-copies on every read. The clock keeps counting while latched. Reading the registers outside the CPU (`ciacore_peek`, 1417-1424) returns the live values and does not touch the latch. Write while latched: no special case in the code (readme TODO: UNCONFIRMED on hardware).

## Alarm compare and interrupt, lines 236-242, 905-908, 2016-2017

`check_ciatodalarm` is `memcmp(todalarm, c_cia + CIA_TOD_TEN, 4) == 0` and then `cia_set_irq_flag(.., CIA_IM_TOD)` (ICR bit 2). The comparison is level-like and runs:

- after each clock advance (once per tenth, 2016-2017), at the tick's `rclk`, and
- after any TOD or alarm register write that changed the stored byte (`changed`, 885 and 899-907), at the write's `rclk`. Writing the same value again does not re-trigger.

It compares the live registers, not the latch. It does not run on a read, on CRB writes, or on a stopped clock tick. The flag is set into the ICR delay line (`cia_set_irq_flag`, 592-600), and `ciacore_inttod_entry` (2025-2047) then runs `cia_ifr_catchup` / `cia_ifr_current`, so the CPU-visible IRQ follows the usual ICR delay as for timer flags (see [cia-6526.md](cia-6526.md)); exact cycle of visibility: UNCONFIRMED here, it follows `cia_ifr_current`, not read in detail. Test programs the readme ties to this: `alarm.prg`, `alarm-cond.prg`, `alarm-cond2.prg`, `hammerfist0/1.prg` (readme: on a real C64 the alarm flag is set while the time is written byte by byte; VICE r28654 fixed this), `0alarm`/`1alarm`/`4tod`/`5tod`/`6tod` (alarm exactly once; second pass after a no-alarm run).

## What the hzsync tests rely on (readme)

`hzsync0`: after a write to time, tenths change about 5 frames later (counter reset by the restart). `hzsync1`: free-running variant, tenths change about 1 frame later. `hzsync2`: writing seconds/minutes while running does not reset. `hzsync3`: not writing seconds/minutes while stopped still resets on tenths write. `hzsync4`: changing CRA7 while running does not reset. `hzsync5`: stopped for a few frames and restarted; counter is reset on restart. `hzsync6`: compare is checked only at ticks and uses live CRA7, as above. The next section gives each program's cycles.

## The hzsync programs

Read line by line from `hzsync0.asm` to `hzsync6.asm` at the pin. Each program runs 256 passes on CIA 2 (`$DD08` to `$DD0E`) with the interrupts off. `sync` is a loop of 7 cycles that returns in raster line `$100`. Below, `r` is the cycle `sync` returns in at the start of a pass, `F` is one frame of the PAL machine (312 x 63 = 19,656 cycles), and `r+n` is the cycle of a write's or read's bus access. A pass makes its writes, calls `sync` once a frame, and then counts frames in `wait4change`: one `sync` and one read of `$DD08` a frame, 4 cycles after `sync` returns, until the tenths are not 0. The next pass starts with the `sync` after the one that saw the change.

| Program | Writes of a pass | `wait4change` counts from | Frames accepted |
| --- | --- | --- | --- |
| hzsync0 | hours r+8, tenths r+20; hours r+3F+4, tenths r+3F+16 | r+3F | 5, 6 |
| hzsync1 | tenths r+8; tenths r+3F+4 | r+3F | 1, 2 |
| hzsync2 | hours r+4, tenths r+8; hours r+3F+4, tenths r+3F+8 | r+3F | 5, 6 |
| hzsync3 | tenths r+12; tenths r+3F+12, each after the minutes and seconds | r+3F | 1, 2 |
| hzsync4 | CRA `$80` 54 cycles after the `sync` before r; hours r+4, tenths r+16; CRA `$00` r+3F+4 | r+3F | 3, 4 |
| hzsync5 | hours r+4, tenths r+8, hours r+12; tenths r+3F+4 | r+3F | 5, 6 |
| hzsync6 | CRA `$00` r+8, hours r+12, tenths r+24; CRA `$80` r+5F+6 | r+5F | 6, 7 |

- hzsync0 and hzsync1 set CRA to `$80` once, before the first pass. hzsync2 to hzsync5 also start the clock there and wait for the first tenth in a loop of 7 cycles.
- hzsync0 to hzsync5 turn the border red at the first result outside their two values, and write `$FF` to `$D7FF` at the end when the border is not green. hzsync6 has `failcnt .byte 6 ; allow this many - 1 failures`: five results outside 6 and 7 pass, the sixth fails. Its text says "expected: most 6s, maybe some 7s. a few 1s (fails) are tolerated."
- The pulses of a free-running 50 Hz input are 19,705 cycles apart, 49 more than a frame, so their phase against `sync` moves from pass to pass; hzsync6 counts 1 in a pass whose start leaves fewer than five pulses before its write of CRA, so how many passes count 1 depends on the phase of the input.

The first `sync` on this project's machine with Commodore's ROMs (`kernal.bin` 901227-03), measured on 2026-12-12 at commit `871b2ce` from the trace that `C64Machine.runTraced` writes, each program started as `startVice` in `test/vice/runner.ts` starts it: the boot reaches READY in cycle 2,142,504, then RUN ([the measurement](https://github.com/NCodeGroup/c64/issues/131#issuecomment-7646904061)). `r` of the first pass is the cycle before the opcode fetch of the instruction after the first `jsr sync`, so that hzsync1 writes `$DD08` at r+8 and hzsync6 writes `$DD0E` at r+8, as the table above counts. The last column is `r` less the frame's 19,656 cycles times its number and less 256 x 63, the cycles of the lines before `$100`.

| Program | `r` of the first pass | Frame | Line and cycle of the fetch after `r`, as the trace counts them | `r` less frame x 19,656 + 256 x 63 |
| --- | --- | --- | --- | --- |
| hzsync0 | 2,256,921 | 114 | `$100`, 11 | 9 |
| hzsync1 | 2,256,925 | 114 | `$100`, 15 | 13 |
| hzsync2 | 2,335,550 | 118 | `$100`, 16 | 14 |
| hzsync3 | 2,355,200 | 119 | `$100`, 10 | 8 |
| hzsync4 | 2,355,206 | 119 | `$100`, 16 | 14 |
| hzsync5 | 2,374,862 | 120 | `$100`, 16 | 14 |
| hzsync6 | 2,256,923 | 114 | `$100`, 13 | 11 |

- hzsync0, hzsync1 and hzsync6 start their first pass in frame 114. hzsync2 to hzsync5 wait for the first tenth before theirs, so it starts 4 to 6 frames later. The clock is stopped until a program starts it: the readme says "the C64 kernal does not initialize or touch the TOD clock".
- `MEASURED_SYNC` in `test/cia/hzsync.ts` holds the `r` of each program in this table. `test/vice/hzsync-first-sync.test.ts` runs each program on Commodore's ROMs in CI's ROM tests, takes the cycle before the opcode fetch at the address after its first `jsr sync`, and fails where that cycle differs from `MEASURED_SYNC`, as after a change to the boot's length.
- The replay in `test/cia/cia-tod-hzsync.test.ts` starts hzsync0, hzsync1 and hzsync6 at their measured `r`, and hzsync2 to hzsync5 at the measured write of `$DD08` that starts their clock, which the table below gives. From that write it reads the tenths as the programs do, 4 cycles after it and then every 7 cycles from 10 cycles after it, and takes as the `r` of the first pass the first cycle, at or after the read that sees the first tenth, that lies where the measured `r` lies in its frame. The test requires that cycle to be the measured `r` of each of the four, so the measured start, the pulses of the mains and the measured first `sync` agree. On the machine some turns of the wait take 50 cycles, not 7, which the replay leaves out: the read that sees the first tenth comes more than 11,800 cycles before `r` in each of the four, so the first `sync` after it is the same (the trace of 2026-12-12 at commit `5107791`, in [the plan of #136](https://github.com/NCodeGroup/c64/issues/136)).
- The margin of hzsync6, with the first pulse due 18,070 cycles after power-on (`TOD_POWER_PHASE`, [ADR-1029](../decisions/1029-the-time-of-day-counts-the-mains-pulses-through-vices-divider.md) decision 2), from that replay on 2026-12-12 with only the first `sync` moved: at the measured 2,256,923 it counts 6 frames in 250 passes, 7 in 4 and 1 in 2. It counts no more than five results outside 6 and 7 for a first `sync` 143 cycles earlier to 153 later than measured, and for one 7 frames earlier to 3 later. It counts seven at 144 cycles earlier, and six at 154 cycles later, at 8 frames earlier and at 4 frames later. Farther out the count falls and rises again, so the margin is the unbroken run around the measured cycle. The test asserts these figures and is their source ([ADR-1030](../decisions/1030-a-test-holds-hzsync6s-margin-around-its-measured-first-sync.md)).

The cycles in which the programs set the 50 Hz input and start the clock before their first pass, on the same machine and ROMs, measured on 2026-12-12 at commit `5107791` by running the machine one cycle at a time: the cycle of the bus access of each program's first write of `$DD0E`, which writes `$80`, and of the write of `$DD08` after it with which hzsync2 to hzsync5 start the clock, each counted from power-on as `r` is. `MEASURED_CRA` and `MEASURED_START` in `test/cia/hzsync.ts` hold them. `test/vice/hzsync-first-sync.test.ts` is their source: it measures both again on Commodore's ROMs in CI's ROM tests and fails where one differs, as after a change to the boot's length.

| Program | First write of `$DD0E` | Write of `$DD08` that starts the clock | `r` of the first pass minus that write | In frames of 19,656 cycles |
| --- | --- | --- | --- | --- |
| hzsync0 | 2,247,949 | in its first pass, r+20 | | |
| hzsync1 | 2,250,850 | in its first pass, r+8 | | |
| hzsync2 | 2,243,821 | 2,243,841 | 91,709 | 4.67 |
| hzsync3 | 2,255,089 | 2,255,152 | 100,048 | 5.09 |
| hzsync4 | 2,249,121 | 2,249,141 | 106,065 | 5.40 |
| hzsync5 | 2,280,746 | 2,280,766 | 94,096 | 4.79 |
| hzsync6 | none before its first pass | in its first pass, r+24 | | |

- The clock starts 20 cycles after the write of `$DD0E` in hzsync2, hzsync4 and hzsync5, and 63 cycles after it in hzsync3.
- The first tenth comes with the fifth pulse after the start, as "Pre-divider (tenths) and compare value" above says for 50 Hz, and the first pass starts with the first `sync` after the read that sees it: 4.67 to 5.40 frames after the start.

## UNCONFIRMED

- Value of `power_freq` for each machine setting (`machine_change_timing` callers, resource defaults); 50/60 inferred from the init calls (PAL 50 at `c64cia1.c` 484).
- `C64_NTSCOLD`/`PALN` cycle constants (not read).
- Seed and distribution of `lib_unsigned_rand(0, 3)` (inclusive upper bound unknown).
- Exact visibility cycle of the alarm IRQ after the flag is set.
- Behaviour on a 6526 versus a 6526A: the TOD code has no model switch.
