# VirtualC64's CIA and its time-of-day clock (the port source of the 6526)

## Sources

- `VCCore/` of https://github.com/dirkwhoffmann/VirtualC64 at the pinned commit
  `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` (`v6.2`, [virtualc64.md](virtualc64.md)), read 2026-12-08. Fetched as
  `https://raw.githubusercontent.com/dirkwhoffmann/VirtualC64/9ca323a3d51a68aa7a888ad7d948fac8b26ac89a/VCCore/<file>`.
  Line numbers below are of those files at that commit. The files read and the SHA-256 of each:

  | File | Lines hold | SHA-256 |
  | --- | --- | --- |
  | `Components/CIA/CIA.h` | the pipeline's flags (51 to 135), the fields (154 to 300), `serialize` (368 to 412) | `7d9e9ca342bdce7ec8a12984e3e24030ddec0358b91697dd49ef0611deeb8f67` |
  | `Components/CIA/CIA.cpp` | `_didReset` (25 to 43), the interrupt helpers (66 to 122), `executeOneCycle` (167 to 516), `CIA1` (588 to 713), `CIA2` (711 to 845) | `45e240606fd623f30ec8269556e0cd03cf496f13f0fcc76471ef151a154904a8` |
  | `Components/CIA/CIARegs.cpp` | `peek` (20 to 146), `poke` (213 to 523) | `ef96df35964e13d423f47498fc884d5ef1e77f8d314ac9843beefa946bf9eda3` |
  | `Components/CIA/TOD.h` | the TOD's fields and its getters and setters (163 to 232) | `dadf2b82e40172df3b62cae6b975ff156440723b583198c51d898ced0e73a7d4` |
  | `Components/CIA/TOD.cpp` | `_didReset`, `increment`, `cont`, `checkIrq` (27 to 107) | `4051adfec78ac460b62fdd405a734e7798a82ace3c56db99c6489a3f7d3de29b` |
  | `Components/CIA/TODTypes.h`, `Components/CIA/CIATypes.h` | the time as four bytes, `CIARev` | `9f68a7f23e6cce22464a78efaba4f9cef4798bfec8451b88abe00bb675939570`, `78dae0c1ddf70e114246fb76f4b8b73a83d793fdd04632431bb7da866be43600` |
  | `Ports/PowerPort.cpp` | `todTickDelay` (25 to 60) | `a62f960a8b9bf4a32e2f7bb093237db92cef05ab66a935398f22348dc04fa2aa` |
  | `Ports/SerialPort.cpp` | `_didReset` (19 to 37), `_updateIecLines` (39 to 84), `updateIecLines` (86 to 112), `setNeedsUpdate` (114 to 118), `update` (120 to 144) | `ae9678c45f04bb035e83ed6659420047579ed31078fdc6ddfd3c4c701fdeb461` |
  | `Components/C64.h` | `scheduleAbs` and `scheduleImm` (597 to 634) | `580168fe15c823fb744f1d134251c1c6383652601594077ebffacf99fb2d5455` |
  | `Peripherals/Drive/Drive.cpp`, `Peripherals/Drive/DriveBase.cpp` | `canConnect` (53 to 57); `resetConfigItems` (157 to 171) | `14531321351562f1cf266266483228d233e73827348f31dc32ef810ded90f11c`, `559d2bf63061cd10a03675bc7e600e876298d8337b678fec20017761758f2354` |
  | `Peripherals/Drive/VIA.h` | `VIA6522::serialize` (278 to 311) | `5c576994a269206eeb99ffe6000f4a984c96db56e676fdf0c1d124453aed9623` |
  | `Components/VICII/VICIIMemory.cpp` | `switchBank` and `updateBankAddr` (66 to 123) | `0187be68df03c62163c35e8737a4792fd3232a558e529c783ccf6ad08a9a5fcc` |
  | `Components/C64.cpp` | the scheme `PAL` (556 to 567) | `a7c2853a506410cbce544089d61239f240a80931db650ea5d155d3066bf5bd1d` |
  | `Infrastructure/Constants.h`, `Infrastructure/Defaults.cpp` | `PAL::CLOCK_FREQUENCY` (25), the CIA's and the power grid's defaults (35 to 41), the drives' (137 to 140) | `45d5d16fcf3f30713b6c4c100e0d9c43e2bb81be2c031dc08879be1583f8f6b7`, `4ff724b4c00beb7e52c913f4df1dd9489f7b4ee0c28eed925c26712c2c58296c` |

## Licence and headers

Every file above opens with the header of lines 1 to 10 of `CIA.cpp`: "This file is part of VirtualC64", "Copyright (C)
Dirk W. Hoffmann. www.dirkwhoffmann.de", "This FILE is dual-licensed. You are free to choose between: - The GNU General
Public License v3 (or any later version) - The Mozilla Public License v2" and
`SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0`. The core takes their logic under GPL-3.0-or-later, outside
`vendor/` ([ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)).

## State

`serialize` lists, before `if (isResetter(worker)) return;`: `counterA`, `counterB`, `latchA`, `latchB` (`u16`);
`delay`, `feed` (`u64`); `CRA`, `CRB`, `icr`, `icrAck`, `imr`, `PB67TimerMode`, `PB67TimerOut`, `PB67Toggle`, `PRA`,
`PRB`, `DDRA`, `DDRB`, `PA`, `PB`, `sdr` (`u8`); `serClk`, `serCounter`, `serLoaded`, `serPending`, `CNT`, `INT`; and
the sleep fields `tiredness`, `idleCycles`, `sleeping`, `sleepCycle`, `wakeUpCycle`. After it: `config.revision` and
`config.timerBBug`. `serClk` is written nowhere in `CIA.cpp` or `CIARegs.cpp`. The TOD lists `tod`, `latch`, `alarm`
(each four bytes `tenth`, `sec`, `min`, `hour`, compared as one `u32`), `frozen`, `stopped`, `matching` and
`nextTodTrigger`, with no resetter line.

A reset sets every field listed before that line to 0, then runs `_didReset`: `CNT = true; INT = 1;` both counters and
both latches `0xFFFF`, `updatePA(); updatePB();`. The TOD's `_didReset` follows its zeroing with `tod.hour = 1;
stopped = true;`, so the clock reads 01:00:00.0 and stands still. Defaults: `CIA_REVISION` `MOS_6526`,
`CIA_TIMER_B_BUG` true, `CIA_IDLE_SLEEP` true, `POWER_GRID` `STABLE_50HZ`.

## The pipeline

`delay` holds one bit per stage of each delay line, `feed` the bits that enter the first stages every cycle. At the end
of each cycle `delay = ((delay << 1) & CIADelayMask) | feed`. The flags, with their bit numbers:

| Bits | Flags | Meaning |
| --- | --- | --- |
| 0 to 3, 4 to 7 | `CIACountA0`-`A3`, `CIACountB0`-`B3` | `A3` and `B3` decrement the counter |
| 8 to 10, 11 to 13 | `CIALoadA0`-`A2`, `CIALoadB0`-`B2` | `A1` and `B1` load the counter from the latch |
| 14, 15, 16, 17 | `CIAPB6Low0`, `CIAPB6Low1`, `CIAPB7Low0`, `CIAPB7Low1` | `Low1` ends a one-cycle pulse on PB6 or PB7 |
| 18, 19 | `CIASetInt0`, `CIASetInt1` | `SetInt1` pulls the interrupt line |
| 20 | `CIAClearInt0` | releases the interrupt line |
| 21, 22 | `CIAOneShotA0`, `CIAOneShotB0` | one-shot mode |
| 23, 24 | `CIAReadIcr0`, `CIAReadIcr1` | the ICR was read |
| 25 to 27 | `CIAClearIcr0`-`2` | `ClearIcr1` clears ICR bit 7 |
| 28, 29 | `CIAAckIcr0`, `CIAAckIcr1` | `AckIcr1` clears the bits `icrAck` holds |
| 30, 31 | `CIASetIcr0`, `CIASetIcr1` | `SetIcr1` sets ICR bit 7 |
| 32 | `CIATODInt0` | the TOD alarm |
| 33 to 35 | `CIASerInt0`-`2` | `SerInt2` is the serial port's interrupt |
| 36, 37 | `CIASerLoad0`, `CIASerLoad1` | a byte waits to enter the shift register |
| 38 to 41 | `CIASerClk0`-`3` | the shift clock |
| 42 | `CIALast` | |

`CIADelayMask` is `~CIALast` without each of `CountA0`, `CountB0`, `LoadA0`, `LoadB0`, `PB6Low0`, `PB7Low0`, `SetInt0`,
`ClearInt0`, `OneShotA0`, `OneShotB0`, `ReadIcr0`, `ClearIcr0`, `AckIcr0`, `SetIcr0`, `TODInt0`, `SerInt0`, `SerLoad0`
and `SerClk0`: a first stage holds only what `feed` or a register write put there in this cycle.

## One cycle (`executeOneCycle`)

The code works on a local copy of `delay`, called `delay` below; its comments cite Lorenz's model as the source.

```text
Timer A:
  if (delay & CountA3) counterA--                                       (u16)
  timerAOutput = counterA == 0 && (delay & CountA2)
  if timerAOutput:
    icrAck &= ~0x01
    if ((delay | feed) & OneShotA0): CRA &= ~0x01; delay &= ~(CountA2|CountA1|CountA0); feed &= ~CountA0
    if (CRB & 0x61) == 0x41 || ((CRB & 0x61) == 0x61 && CNT): delay |= CountB1
    delay |= LoadA1
  if (delay & LoadA1): counterA = latchA; delay &= ~CountA2
Timer B: the same with B, icrAck &= ~0x02, CRB, OneShotB0 and LoadB1, and no cascade.
Serial register:
  if timerAOutput && (CRA & 0x40):
    if serCounter: feed ^= SerClk0
    else if (delay & SerLoad1): delay &= ~(SerLoad1|SerLoad0); feed &= ~SerLoad0; serCounter = 8; feed ^= SerClk0
  if serCounter:
    if (delay & (SerClk2|SerClk1)) == SerClk1:                         positive edge
      if serCounter == 1:
        delay |= SerInt0
        if serPending: serPending = false; delay |= SerLoad0; feed |= SerLoad0
        else: serLoaded = false
    else if (delay & (SerClk2|SerClk1)) == SerClk2: serCounter--        negative edge
PB6 and PB7:
  if timerAOutput:
    PB67Toggle ^= 0x40
    if (CRA & 0x02):
      if (CRA & 0x04) == 0: PB67TimerOut |= 0x40; delay |= PB6Low0; delay &= ~PB6Low1
      else: PB67TimerOut ^= 0x40
  if timerBOutput: the same with 0x80, CRB, PB7Low0 and PB7Low1
  if (delay & PB6Low1): PB67TimerOut &= ~0x40
  if (delay & PB7Low1): PB67TimerOut &= ~0x80
Interrupts:
  if timerAOutput: icr |= 0x01
  if timerBOutput && !((delay & ReadIcr0) && config.timerBBug): icr |= 0x02
  if (timerAOutput && (imr & 0x01)) || (timerBOutput && (imr & 0x02)): triggerTimerIrq
  if (delay & TODInt0): icr |= 0x04; if (imr & 0x04): delay |= SetInt0 | SetIcr0
  if (delay & SerInt2): icr |= 0x08; if (imr & 0x08): delay |= SetInt0 | SetIcr0
  if (delay & ClearIcr1): icr &= 0x7F
  if (delay & AckIcr1): icr &= ~icrAck
  if (delay & SetIcr1): icr |= 0x80
  if (delay & SetInt1): INT = 0; pullDownInterruptLine()
  if (delay & ClearInt0): INT = 1; releaseInterruptLine()
delay = ((delay << 1) & CIADelayMask) | feed
```

`triggerTimerIrq` on `MOS_6526`: `delay |= SetInt0 | SetIcr0`. On `MOS_8521`: `SetInt0 | SetIcr0` when
`delay & ReadIcr0`, else `SetInt1 | SetIcr1`, which act in the same cycle; its comment names VICE's
`cia-int-irq-new.prg` and `cia-int-nmi-new.prg`. The comment at the timer B bug: "The old CIA chips (NMOS technology)
exhibit a race condition here which is known as the 'timer B bug'. If ICR is currently read, the read access occurs
*after* timer B sets bit 2. Hence, bit 2 won't show up." The code leaves out bit 1, timer B's bit.

The rest of the function is the sleep logic: `tiredness` counts unchanged cycles and puts the chip to sleep, and
`wakeUp` makes up the counts it missed.

## Register reads (`peek`)

```text
0x0  updatePA(); PA          0x1  updatePB(); PB; pulsePC()      0x2  DDRA     0x3  DDRB
0x4  counterA low            0x5  counterA high                  0x6, 0x7  counterB low, high
0x8  tod.getTodTenth(); tod.defreeze()     0x9  getTodSeconds()  0xA  getTodMinutes()
0xB  tod.freeze(); tod.getTodHours()       0xC  sdr               0xE  CRA & ~0x10    0xF  CRB & ~0x10
0xD  if (delay & SetInt1) && (icr & 0x1F) && MOS_8521: icr |= 0x80
     result = icr
     if INT == 0: delay |= ClearInt0
     delay &= ~(SetInt0 | SetInt1)
     MOS_8521: delay |= ClearIcr0 | AckIcr0; icrAck = icr
     MOS_6526: delay |= ClearIcr0; icr &= 0x80
     delay |= ReadIcr0
```

Every `peek` and `poke` first calls `wakeUp()`. `pulsePC` is empty on CIA 1.

## Register writes (`poke`)

```text
0x0  PRA = v; updatePA()     0x1  PRB = v; updatePB(); pulsePC()  0x2  DDRA = v; updatePA()   0x3  DDRB = v; updatePB()
0x4  latchA low = v; if (delay & LoadA2): counterA low = v
0x5  latchA high = v; if (delay & LoadA2): counterA high = v; if !(CRA & 0x01): delay |= LoadA0
0x6, 0x7  the same for timer B with LoadB2, CRB and LoadB0
0x8  CRB & 0x80 ? alarm.tenth = v & 0x0F : (tod.tenth = v & 0x0F; tod.cont())
0x9  CRB & 0x80 ? alarm.sec = v & 0x7F : tod.sec = v & 0x7F
0xA  CRB & 0x80 ? alarm.min = v & 0x7F : tod.min = v & 0x7F
0xB  CRB & 0x80 ? alarm.hour = v & 0x9F
                : (if (v & 0x1F) == 0x12: v ^= 0x80; tod.hour = v & 0x9F; tod.stop())
     "Writing 12 pm into hour register turns to 12 am and vice versa."
0xC  sdr = v; if serLoaded: serPending = true else: serLoaded = true; delay |= SerLoad0; feed |= SerLoad0
0xD  if (v & 0x80): imr |= v & 0x1F else: imr &= ~(v & 0x1F)
     if (imr & icr & 0x1F) && INT:
       MOS_8521: if !(delay & ReadIcr1): delay |= SetInt1 | SetIcr1
       MOS_6526: delay |= SetInt0 | SetIcr0
     else if (delay & ClearIcr2) && MOS_6526: delay &= ~(SetInt1 | SetIcr1)     "taken from Hoxs64"
0xE  if (v & 0x01): delay |= CountA1 | CountA0; feed |= CountA0; if !(CRA & 0x01): PB67Toggle |= 0x40
     else: delay &= ~(CountA1 | CountA0); feed &= ~CountA0
     if (v & 0x02): PB67TimerMode |= 0x40
                    if !(v & 0x04): PB67TimerOut bit 6 = (delay & PB7Low1) ? 1 : 0
                    else: PB67TimerOut bit 6 = PB67Toggle bit 6
     else: PB67TimerMode &= ~0x40
     feed bit OneShotA0 = v & 0x08
     if (v & 0x10): delay |= LoadA0
     if (v & 0x20): delay &= ~(CountA1 | CountA0); feed &= ~CountA0
     if ((v ^ CRA) & 0x40): delay &= ~(SerLoad0 | SerLoad1 | SerClk0 | SerClk1 | SerClk2);
                            feed &= ~(SerLoad0 | SerClk0); serCounter = 0; serLoaded = false; serPending = false
     updatePB(); CRA = v
0xF  the same for timer B with 0x80 and CRB, testing PB7Low1, with no serial part, and (v & 0x60) in place of
     (v & 0x20); CRB = v
```

The pulse case of `0xE` tests `CIAPB7Low1`, timer B's pulse, where `0xF` tests the same flag for its own pin.

## The time of day (`TOD.h`, `TOD.cpp`)

- Reads: hours `& 0x9F`, minutes and seconds `& 0x7F`, tenths `& 0x0F`, each of `latch` while `frozen`, else of
  `tod`. `freeze()` copies `tod` into `latch` and sets `frozen` unless it is set; `defreeze()` clears it.
- Each setter stores its byte and calls `checkIrq()`: `if (!matching && tod.value == alarm.value)
  cia.todInterrupt(); matching = tod.value == alarm.value;` and `todInterrupt()` is `delay |= CIATODInt0`.
- `stop()` sets `stopped`; `cont()` clears it and sets `nextTodTrigger = cpu.clock + todTickDelay(CRA)`.
- `increment()` returns while `stopped` or `cpu.clock < nextTodTrigger`. Otherwise it adds one tenth in BCD with
  `incBCD(x) = (x & 0xF) == 9 ? (x & 0xF0) + 0x10 : (x & 0xF0) + ((x + 1) & 0xF)`: the tenths wrap from 9 to 0 into the
  seconds, the seconds from `0x59` to 0 into the minutes, the minutes from `0x59` to 0 into the hours. The hours keep
  their PM bit `0x80`, which flips when they leave `0x11`; `0x12` becomes `0x01`, `0x09` becomes `0x10`, and any other
  value `(hr & 0x10) | ((hr + 1) & 0x0F)`. Then `checkIrq()` and `nextTodTrigger += todTickDelay(CRA)`.
- `C64::endScanline` calls `cia1.tod.increment()` and `cia2.tod.increment()` at the end of every raster line.
- `todTickDelay(cra)` on `STABLE_50HZ`: `(cra & 0x80) ? frequency / 10 : frequency * 6/50`, in integers, with
  `frequency` `PAL::CLOCK_FREQUENCY`, 985249, on a PAL machine: 98,524 and 118,229 cycles a tenth.

## The C64's wiring of CIA 1

- `CIA1::pullDownInterruptLine` and `releaseInterruptLine` pull and release the CPU's IRQ line with source
  `INTSRC_CIA`; `CIA2`'s pull and release the NMI line.
- `CIA1::computePA` is `(PRA & DDRA) | (0xFF & ~DDRA)`, then the keyboard's columns and control port 2.
  `computePB` is `(PRB & DDRB) | (0xFF & ~DDRB)`, then the keyboard's rows, then bit 6 replaced by
  `PB67TimerOut` bit 6 when `PB67TimerMode` bit 6 is set and bit 7 the same, then control port 1. `updatePA` and
  `updatePB` store the result in `PA` and `PB`; `updatePA` strobes a NeosMouse on PA4, and `updatePB` gives PB4 to
  the VIC-II's light pen input and strobes a NeosMouse on PB4.
- The bus reads and writes `$DC00-$DCFF` as `cia1.peek(addr & 0x000F)` and `cia1.poke(addr & 0x000F, value)`
  ([virtualc64-memory.md](virtualc64-memory.md)).

## The C64's wiring of CIA 2

- `CIA2::pullDownInterruptLine` and `releaseInterruptLine` pull and release the CPU's NMI line with source
  `INTSRC_CIA` (`CIA.cpp`, lines 715 to 725).
- Port A's pins, as the comment of lines 727 to 736 draws them: PA0 is VA14 and PA1 VA15, both out; PA2 the user
  port's pin M, both ways; PA3 ATN, PA4 CLK and PA5 DATA, out to the serial bus; PA6 CLK and PA7 DATA, in from it.
- `portAinternal` is `PRA`. `portAexternal` is `0x3F`, with bit 6 set while the serial port's `clockLine` is 1 and
  bit 7 while its `dataLine` is. `computePA` is `(portAinternal() & DDRA) | (portAexternal() & ~DDRA)`, and `updatePA`
  stores it in `PA` and calls `serialPort.setNeedsUpdate()` (lines 738 to 765).
- Port B is the user port: `portBinternal` puts the timers' outputs on PB6 and PB7 as CIA 1's does, and `computePB`
  returns `parCable.getValue()` (lines 767 to 810).
- `pokePRA` calls `CIA::pokePRA`, then `vic.switchBank(0xDD00)`, then gives bit 2 to the user port; `pokeDDRA` calls
  `CIA::pokeDDRA`, then `vic.switchBank(0xDD02)` (lines 812 to 837).
- `VICII::switchBank` with `config.glueLogic == GlueLogic::DISCRETE` calls `updateBankAddr()` at once, which sets the
  bank to `~cia2.getPA() & 0x03`; with the custom IC it takes a bank from a table for one cycle first
  (`VICIIMemory.cpp`, lines 66 to 123). The scheme `PAL`, the 6569 R3 with the 6526, sets `GlueLogic::DISCRETE`
  (`C64.cpp`, lines 556 to 567), and so does the fallback of `Defaults.cpp`, line 37.
- `SerialPort::update` reads `cia2.getPA()`: `ciaAtn` is bit 3, `ciaClock` bit 4 and `ciaData` bit 5
  (`SerialPort.cpp`, lines 121 to 127). `_updateIecLines` makes `atnLine = !ciaAtn`,
  `clockLine = !device1Clock && !device2Clock && !ciaClock` and `dataLine` the same with the data bits (lines 47 to
  49), so a 1 on PA3, PA4 or PA5 pulls its line low. `_didReset` sets `atnLine`, `clockLine` and `dataLine` to 1
  (lines 20 to 24).
- `updatePA`, which a read of `PRA` and a write to `PRA` or `DDRA` run, calls `serialPort.setNeedsUpdate()`, which is
  `c64.scheduleImm<SLOT_SER>(SER_UPDATE)` (`SerialPort.cpp`, lines 114 to 118); `scheduleImm` schedules the slot at
  the current `cpu.clock` (`C64.h`, lines 631 to 634), so the update runs in the next cycle's `processEvents`, before
  that cycle's CPU step ([virtualc64-c64-loop.md](virtualc64-c64-loop.md)). `update` reads the pins, recomputes the
  lines and, where one changed, calls `cia2.updatePA()` again (`updateIecLines`, lines 86 to 112), then cancels the
  slot (line 143). The CPU never reads `$DD00` in the cycle it writes it, so a read finds the lines its last write set.
- `update` takes each drive's ATN, CLK and DATA from bits 4, 3 and 1 of its VIA 1's `getPB()` (lines 129 to 139), and
  `_updateIecLines` lets a drive acknowledge ATN on `dataLine` only while `connectedAndOn()` (lines 79 and 80). Drive
  8 defaults to connected and switched on (`Defaults.cpp`, lines 137 to 140), but `Drive::resetConfigItems` sets
  `DRV_CONNECT` false while `canConnect()` fails (`DriveBase.cpp`, lines 157 to 171), which is while no 1541 ROM is
  installed (`Drive.cpp`, lines 53 to 57). The oracle's runner installs none (`tools/oracle/src/c64-scope.h`), and
  its step, `C64::oracleCycle`, runs `executeCycle<false, false, false>()`, so no drive steps
  (`tools/oracle/patches/0002-whole-machine-step.patch`). `VIA6522::serialize` lists `pb` with no `isResetter` line
  (`VIA.h`, lines 278 to 311), so a reset sets it to 0, and no step changes it. In the oracle no device pulls a line,
  then: `clockLine` is `!ciaClock` and `dataLine` is `!ciaData`, so where DDRA makes PA6 and PA7 inputs a read of
  `$DD00` has bit 6 set while PA4 is 0 and bit 7 while PA5 is 0. On Commodore's ROMs (2026-12-08) the KERNAL reads
  `$DD00` as `$C7` at cycle 168, with `PRA` `$07` and `DDRA` `$3F`, and as `$97` at cycle 2,060,416, with `PRA` `$D7`.
- The bus reads `$DD00-$DDFF` as `cia2.peek(addr & 0x000F)` ([virtualc64-memory.md](virtualc64-memory.md)).

## What the port leaves out

The sleep logic and `spypeek`; the FLAG pin (`triggerFallingEdgeOnFlagPin`, the Datasette's and the user port's input);
`pulsePC`; the keyboard, the control ports, the NeosMouse and the light pen on the ports; the NTSC clock and the
unstable power grids of `todTickDelay`. The serial register, `serCounter`, `serLoaded`, `serPending` and the pipeline's
`SerInt`, `SerLoad` and `SerClk` bits, is not ported either: the core's follows VICE's `ciacore.c`, as
[cia-6526.md](cia-6526.md) says under "Serial port (SDR)", and the skip `vice-sdr-switch-flag` of
`tools/oracle/skips.json` masks where a comparison meets the difference.
