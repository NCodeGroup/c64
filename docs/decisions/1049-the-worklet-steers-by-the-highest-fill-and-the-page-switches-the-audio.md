# 1049. The worklet steers by the highest fill and the page switches the audio

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Marcin Polewski
- **Amends:** 1005, 1044, 1045, 1046

## Context

[ADR-1005](1005-the-audio-clock-paces-the-machine.md) makes the AudioWorklet's consumption the machine's clock and
corrects speed in the audio alone, through a resampling ratio "steered by the smoothed difference between the ring's
fill and its target", and section 7 of [the design](../designs/emulator-design.md) gives the error as
`(fill - target) / target`.
[ADR-1045](1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md) has the Worker's loop run
until the fill is at least the target and a slice of 2 ms, and wait there. Read before a render quantum, the fill
therefore rests at that gate or above it and never at the target, so that error stays positive. The loop also tops the
ring up to its gate whatever the ratio is, since it emulates the frames the device consumes: the ratio moves the fill's
resting place by less than one of the Worker's blocks, and an error that stays is an offset of the machine's speed that
stays.

The figures of this record are a planning session's, measured on 2026-12-18 on an x86_64 Linux machine with Node.js
26.15.1 and the vitest that `package.json` pins: the Worker's shell, `packages/core/src/worker/shell.ts`, runs under the
fake timers of `test/worker/`, with a stand-in machine that gives 128 frames for each 2,627 cycles, 125 parts per
million (ppm) more than nominal, and a simulated sound device at 48,000 and 44,100 Hz that renders one quantum of 128
frames at a time or eight at once, in runs of 10 to 60 s. No CI run holds the figures, and no browser or sound device is
in them; the tests of the stories that build the worklet hold them again
([#386](https://github.com/NCodeGroup/c64/issues/386), [#387](https://github.com/NCodeGroup/c64/issues/387)).

- With the error `(fill - target) / target`, the ratio rests above 1 on the shared path by a part that grows as the
  target falls: 100 to 226 ppm at 200 ms, 413 to 856 ppm at 50 ms and 1,097 to 2,006 ppm at 20 ms.
- With each quantum's fill against the fill the loop leaves, a device that renders eight quanta at once holds the ratio
  at -1,636 to -2,046 ppm at 50 ms and at -4,270 to -4,943 ppm at 20 ms on the shared path, since most quanta of a burst
  find a ring that the burst has drawn down.
- A machine that its host runs 0.3% or 0.4% slower than real time, at 50 and 80 ms on both paths, plays 30 s without an
  underrun where the drift control of decision 1 steers the ratio, at about -1,900 to -4,000 ppm, and with 21 to 45
  underruns where the ratio stays 1.

Six more things are open for the stories that build the worklet and the page's audio: who writes the worklet's status
words, how the transfer path shows the ratio, when the page's audio is on, how the worklet's port reaches the Worker
before a user's gesture, what the latency setting offers, and how the processor is built. Q1 of
[the SID's design](../designs/sid.md) asks how the drift control absorbs an engine that gives about 0.02% more frames
than the nominal rate (its section 5).

## Decision

1. **The drift control steers by the ring's highest fill against its resting fill.** Each render quantum that plays,
   before it reads, the worklet takes the level, the fill less the fraction of a frame its read position has gone into
   the next frame, and `highest`, the highest level of the window of 16 quanta it is in and of the window before it. The
   error is `e = (highest - rest) / target`, smoothed by `f += (e - f) / 64`, and the worklet reads the ring through a
   4-point Hermite resampler (Catmull-Rom) whose step is the ratio `1 + clamp(0.01 × f, -0.005, +0.005)`. `rest` is the
   target, the frames of a slice of 2 ms at the AudioContext's rate, rounded to a whole frame, and an offset: 64 frames
   on the shared path, where the loop tops the ring up in blocks of about 128 frames, so the fill before a quantum is
   from the gate to a block above it, and -128 frames on the transfer path, where the Worker holds up to 511 frames back
   for a whole message, so the highest fill is from 383 frames below the gate to 128 above it. Each offset is the middle
   of its range, where the ratio rests at 1. The gain of 0.01, the limit of ±0.5% and the smoothing over 64 quanta are
   the starting constants of the design's section 7, kept.
2. **The worklet plays once the ring holds half its resting fill.** After each start of the page's audio, and after each
   quantum that got too few frames, it plays silence until the fill is at least half of `rest`. A quantum that gets
   fewer frames than it renders fills the rest with silence and adds 1 to `A_UNDERRUNS`, but only once the worklet has
   played since the start, so the quanta that wait for the first frames count as no underrun. While the page's audio is
   on, each quantum stores the ratio's offset from 1 in `A_RATIO_PPM`, in parts per million, rounded, then adds 1 to
   `A_WAKE` and notifies it; while it is off, a quantum plays silence, stores 0 in `A_RATIO_PPM` and leaves `A_WAKE` as
   it is.
3. **The Worker writes the worklet's status words at its status tick.** Every 100 ms, on the shared path, it copies
   `A_UNDERRUNS` to `S_AUDIO_UNDERRUNS` and `A_RATIO_PPM` to `S_AUDIO_RATIO_PPM`; on the transfer path the two words
   hold what the last `audioStatus` gave. While the timer paces, `S_AUDIO_RATIO_PPM` is 0, as `S_AUDIO_FILL` is. A tick
   that finds another `S_AUDIO_UNDERRUNS` than the tick before it sets bit 1 of `S_WARNINGS`, `WARN_UNDERRUN`; the bit
   stays set for the nine ticks after it and is cleared at the tenth, a second after the last tick that found another
   count. The worklet writes no status word: the status block has one writer, the Worker, and on the transfer path the
   worklet shares no memory with it.
4. **On the transfer path the ratio comes in `audioStatus`.** The message may carry `ratioPpm`, the worklet's
   `A_RATIO_PPM`, and the worklet of the page gives it in every `audioStatus`. A message without it keeps the ratio the
   Worker has, 0 at first, and paces all the same, since the Worker paces by `consumed` and the buffers alone. A
   `ratioPpm` that is not a whole number an `Int32` holds refuses the message as a whole, as a wrong `consumed` does.
5. **The page's audio is on while its AudioContext runs and the machine's run state is running.** The page takes the run
   state from the Worker's `state` messages. Where the audio turns on, the page sends `audioTarget` with the setting,
   then `audioClock` with `running` true, and once both are answered tells the worklet that the audio runs and its
   target fill. Where it turns off, the page tells the worklet first, then sends `audioClock` with `running` false. A
   change of the setting while the audio is on sends `audioTarget`, then gives the worklet the target. So `running` in
   `audioClock` and the 1 in `A_STATE` say that the page's audio is on, not that the AudioContext runs. The page tells
   the worklet through `A_SAMPLE_RATE`, `A_TARGET` and `A_STATE` on the shared path, and with a message `state`
   (`running`, `target`) over the worklet node's port on the transfer path, where the worklet lets go of the frames its
   private ring holds at each start, by storing the ring's `A_WRITE` to its `A_READ`, and `consumed` counts them. The
   page's Sound switch creates the AudioContext within the user's gesture when it is first turned on, and suspends and
   resumes it from then on; the page does not suspend it while the machine pauses.
6. **The Worker's end of the worklet's channel travels with `init`.** On the transfer path the page makes a
   `MessageChannel` as it loads, transfers one port to the Worker as the `audioPort` of `init`, and keeps the other
   until the Sound switch has made the worklet's node; then it transfers that port to the processor in a message `port`
   (`port`) over the node's port. The page creates the node with `processorOptions` that hold the `audio` buffer on the
   shared path and nothing on the transfer path, and the processor takes its path from that.
7. **The latency setting is a slider from 20 to 200 ms in steps of 10 ms.** It starts at 50 ms on the shared path and at
   80 ms on the transfer path, takes effect at once while the audio is on, and lasts for the visit: the page stores no
   setting, which is E8's work (the design's Rollout). On the transfer path its least value is the time of two `audio`
   messages, 1,024 frames, as a whole number of milliseconds, rounded up: 22 ms at 48,000 Hz and 24 ms at 44,100 Hz. The
   page raises a lower value to it, and the Worker's range stays 20 to 200 ms.
8. **The processor is one thin module that Vite builds as a worker script.** `packages/web/src/audio/processor.ts`
   registers the processor and holds no logic of its own. It declares the worklet scope's `sampleRate`,
   `AudioWorkletProcessor` and `registerProcessor` itself, since the DOM library of the TypeScript that `package.json`
   pins declares none of them, and it imports the ring's player, the transfer path's feed and the protocol's functions
   from plain modules that tests drive in Node. The page imports its URL as `./processor.ts?worker&url`, which builds
   the module and its imports into one script, and gives the URL to `audioWorklet.addModule`.
9. **The SID engine's surplus of frames shows as the machine's speed, and the drift control leaves it.** The engine
   gives about 0.02% more frames for each cycle than the nominal rate. The Worker emulates the cycles that give the
   frames the device consumes, so the machine runs about 0.02% slower than the sound card's clock and the sound is lower
   by the same part, about 0.4 of a cent (1,200 × log2(48,011 / 48,000)); nothing accumulates, and the ratio rests at 1.
   In the measurement of Context, the stand-in machine runs 125 ppm slower than the device with the ratio at 1, on the
   shared path at 50 ms and 48,000 Hz.

These sentences of the amended records give way; the rest of each stands.

- ADR-1005: in decision 3, "steered by the smoothed difference between the ring's fill and its target" reads as decision
  1 above; its closing sentence, "E4 tunes the constants by measurement", gives way to the constants of decision 1; in
  decision 4, "while the AudioContext is not running" and "When the context starts" read as the page's audio being off
  and turning on (decision 5); and its consequence that the machine's speed is "off by the card's clock error, a few
  tens of parts per million" holds with the ratio and the engine's surplus added (decision 9 and Consequences).
- ADR-1044: in decision 2, "It reads `A_READ` and `A_WAKE`" holds with `A_UNDERRUNS` and `A_RATIO_PPM` added, at the
  status tick; in decision 5, "`S_AUDIO_UNDERRUNS` and `S_AUDIO_RATIO_PPM` stay 0 until the worklet is built" gives way
  to decision 3, and "while the AudioContext runs" reads as while the page's audio is on; and its consequence "The page
  sends `audioClock` at each change of the AudioContext's state" gives way to decision 5.
- ADR-1045: its consequence that at a wait the fill "rests above the target the worklet's drift control steers to" gives
  way: the drift control steers to `rest`, which counts the slice, with the constants of decision 1.
- ADR-1046: in decision 5, "The frames the worklet's private ring holds are the worklet's to silence when its
  AudioContext starts, as the Worker silences the shared ring" gives way: the worklet lets them go at each start of the
  page's audio, by one store, which is safe where the worklet's own thread writes both words of its ring; decision 7's
  `audioStatus` also carries `ratioPpm`, which `S_AUDIO_RATIO_PPM` shows; and in decision 6 and the consequences, "while
  the AudioContext runs" and "when its AudioContext starts" read as the page's audio being on and turning on.

## Options considered

- **The error `(fill - target) / target`.** Rejected: it stays positive, so the ratio rests above 1 and the machine runs
  fast, more so at a low setting, as measured in Context.
- **The mean fill against the resting fill,** each quantum's fill, smoothed. Rejected: a device that renders in bursts
  lowers the mean by about half its burst, which reads as a ring that runs low, as measured in Context.
- **A ratio that stays 1, with no drift control.** Rejected: a machine a little slower than real time then underruns, as
  measured in Context, where decision 3 of ADR-1005 corrects speed in the audio.
- **The worklet writes the status words.** Rejected: the status block would have two writers, and the worklet of the
  transfer path cannot reach it.
- **The page sets the underrun warning from the count.** Rejected: the bit is in a word of the Worker's status block,
  and each reader of the block would count the second for itself.
- **No ratio on the transfer path, a message of its own for it, or a required `ratioPpm`.** Rejected: the panel would
  show 0 where the worklet steers; `audioStatus` reaches the Worker every fourth quantum already; and a refused
  `audioStatus` gives no buffer back, where the pacing does not need the ratio.
- **The audio on whenever the AudioContext runs,** as the consequence of ADR-1044 has it. Rejected: while the machine
  pauses, the worklet would read the ring dry and count every quantum of the pause as an underrun, and the `run` after
  it would clear nothing.
- **Suspending the AudioContext while the machine pauses.** Rejected: the context's state would follow the Sound switch
  and the machine both, where a worklet whose audio is off costs a quantum of zeros.
- **`init` after the user's gesture, or a command that hands the port over later.** Rejected: the machine starts as the
  page loads, a second `init` answers an `error` of code `state`, and a command adds a state of the Worker in which the
  transfer path has no port yet, for what a channel made at load gives.
- **No least value on the transfer path.** Rejected: at 20 ms and 48,000 Hz a device that renders eight quanta at once
  underruns 462 times in 10 s there, against 7 times at 22 ms.
- **Keeping the setting between visits.** Left to E8, which builds the page's settings.
- **The processor's URL from `new URL('./processor.ts', import.meta.url)`.** Rejected: Vite builds it into a `data:` URL
  of the TypeScript source, its types and imports as written (measured 2026-12-18 on the machine of Context, with the
  Vite that `package.json` pins), which no browser runs.
- **One file for the processor and its logic.** Rejected: it loads only in a worklet's scope, so no test in Node could
  drive the resampler or the drift control.
- **Taking the engine's surplus out,** in the engine's step or by a constant in the ratio. Rejected: D4 of the SID's
  design keeps the engine's resampler, and the worklet would need the engine's step for each clock and rate, for 0.4 of
  a cent.
- **The highest fill of two windows against the resting fill, the Worker as the writer of the status words, the page's
  audio on while the context and the machine both run, a channel made at load, and a thin processor built as a worker
  script (chosen).**

## Consequences

Each figure is of the measurement that Context describes.

- The machine's speed is the sound card's times the ratio, less the engine's 0.02%. With a device that renders one
  quantum at a time, on a card at its nominal rate, 0.3% fast and 0.3% slow, at settings from 20 to 200 ms on both
  paths, no run of 10 s has an underrun, and the ratio is within -1,047 to +1,036 ppm from 2 s after the start; in the
  last 12 s of runs of 60 s, on a card at its nominal rate, it is within -8 to +15 ppm.
- A machine that falls behind real time by less than the ratio's limit plays without a gap, lower in pitch by the same
  part, as measured at 0.3% and 0.4%; one that is 2% behind underruns with the ratio at -5,000 ppm, and the warning
  shows.
- A stall of 300 ms is silence for the stall less the ring's fill: 94 underruns and 11,906 frames at 50 ms on the shared
  path at 48,000 Hz, and 37 to 107 underruns across the settings and paths, with the ratio within -2,337 to +1,061 ppm.
- A device that renders several quanta at once needs a setting above its burst. One that renders eight at once, 1,024
  frames, has no underrun on the shared path from 20 ms at 48,000 Hz and from 24 ms at 44,100 Hz. On the transfer path
  it underruns at the least setting, 42 times in 60 s at 22 ms and 48,000 Hz and 191 times at 24 ms and 44,100 Hz, each
  short by a frame or two, and not from 30 ms. The warning says so, and the setting is the remedy.
- Each start of the audio begins with silence: the frames the Worker silenced on the shared path, then on both paths the
  time the ring takes to hold half its resting fill.
- A pause, the page's own while its tab is hidden included, turns the page's audio off, and the `run` after it turns the
  audio on, whose `audioClock` clears the audio the Worker holds.
- `processor.ts` and the module that starts the AudioContext run only in a browser: the page's browser test covers each
  of their refusal and exit paths, and the logic they call has unit tests in Node.

## References

- [ADR-1005](1005-the-audio-clock-paces-the-machine.md),
  [ADR-1044](1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md),
  [ADR-1045](1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md) and
  [ADR-1046](1046-the-transfer-path-paces-by-the-frames-the-worklet-still-holds.md), which this record amends.
- [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md) and
  [ADR-1035](1035-browser-tests-drive-chromium-through-playwright-core.md).
- [The design](../designs/emulator-design.md), sections 4.1, 4.4, 4.6, 5, 6 and 7, and
  [the SID's design](../designs/sid.md), section 5, D4 and Q1.
- The stories that build it: [#386](https://github.com/NCodeGroup/c64/issues/386),
  [#387](https://github.com/NCodeGroup/c64/issues/387) and [#388](https://github.com/NCodeGroup/c64/issues/388).
