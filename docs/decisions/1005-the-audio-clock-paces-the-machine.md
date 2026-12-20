# 1005. The audio clock paces the machine

- **Status:** Accepted (amended by 1044 and 1049)
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

A PAL C64 shows 50.1245 frames a second and an NTSC one 59.8261
([clocks-and-video-standards.md](../references/clocks-and-video-standards.md)); displays refresh at 60, 120 or 144 Hz,
and timers in a Worker fire late and in bursts. The ear notices a gap of a few milliseconds; the eye does not notice
which of two frames a display shows. The sound device consumes samples at a steady rate set by its own crystal, which
makes it the steadiest clock a page has.

## Decision

1. **The AudioWorklet's consumption is the master clock.** The Worker emulates while the audio ring is below its
   target fill and stops at it. The target is 50 ms by default, 80 ms on the transfer path, and a setting from 20 to
   200 ms.
2. **Never faster than real time, and never catching up.** After a stall the ring has underrun: the worklet plays
   silence for the missing frames and counts it, and the machine continues from where it is.
3. **No frame of emulation is dropped or doubled.** Speed is corrected in the audio alone: the worklet resamples
   through a ratio of at most ±0.5% around 1, steered by the smoothed difference between the ring's fill and its
   target.
4. **Without audio,** while the AudioContext is not running, a timer paces the machine from `performance.now()` at
   the nominal clock, owing at most 100 ms after a stall. When the context starts, the ring is cleared and the audio
   clock takes over.
5. **Video follows:** each `requestAnimationFrame` shows the newest complete frame. Blending two frames is a later
   option.

The loop, the controller's formula and its starting constants are in
[the design](../designs/emulator-design.md), section 7; E4 tunes the constants by measurement.

## Options considered

- **`requestAnimationFrame` as the clock.** Rejected: 50.1245 Hz on a 60 Hz display means a wrong speed or dropped
  frames, and a hidden tab stops.
- **A timer as the clock, with the audio resampled to follow.** Rejected: timer jitter becomes pitch wobble, or needs
  a deep buffer.
- **Drop or repeat frames of emulation to follow the sound device.** Rejected: the machine would stop running at its
  own speed from cycle to cycle.
- **The audio clock, with a bounded resampling ratio (chosen).**

## Consequences

- The machine's speed is the sound card's: off by the card's clock error, a few tens of parts per million, and locked
  to it.
- The latency setting trades delay against the risk of underruns on a slow device.
- A device that cannot keep up plays in slow motion with gaps in the sound, and the page says so; nothing hides it.
- The pacer is the same code on both transports, with the fill measured in memory on one and estimated from the
  worklet's reports on the other.

## References

- [The original brief](../designs/emulator-prompt.md), decision 6.
- [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md): The emulator runs in a
  Worker over shared memory, with a transfer fallback.
