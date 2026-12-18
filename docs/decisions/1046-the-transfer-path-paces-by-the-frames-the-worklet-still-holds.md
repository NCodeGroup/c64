# 1046. The transfer path paces by the frames the worklet still holds

- **Status:** Accepted (amended by 1049)
- **Date:** 2026-12-18
- **Deciders:** Marcin Polewski
- **Amends:** 1044

## Context

Where the page is not cross-origin isolated, the Worker and the AudioWorklet share no memory
([ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md)). Section 4.6 of [the
design](../designs/emulator-design.md) has the Worker post `audio` messages of 512 stereo frames in transferred buffers
over a `MessagePort` to the worklet, which queues them in a private ring of the shared ring's layout and answers every
fourth render quantum with an `audioStatus` that carries `consumed`, `fill`, `underruns` and the emptied `buffers`.
[ADR-1005](1005-the-audio-clock-paces-the-machine.md) makes the pacer the same code on both paths, with the fill
estimated from the worklet's reports on this one, and its default target 80 ms.
[ADR-1044](1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md) settles how the Worker
clears the shared ring and takes the audio clock by command, and leaves the transfer path on the timer, with both
commands answering `unsupported`, until its audio is built.
[ADR-1045](1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md) gives the loop's
iteration.

Four things are open on this path: the fill the loop paces by between two reports, what it waits on, what it does when
no buffer of its pool is free, and what the clear means where the worklet's ring is its own.

## Decision

1. **The fill is the frames the worklet still holds.** `consumed` counts the frames of the `audio` messages the worklet
   has taken in and no longer holds, played or not, modulo 2^32. The Worker paces by `(sent - consumed) >>> 0`, with
   `sent` the frames it has posted, modulo 2^32, and `consumed` the last report's, plus the frames it holds and has not
   posted. That counts the frames in flight, which the worklet's `fill` leaves out, so the Worker never reads `fill`.
   Between two reports the estimate only grows, so the machine is never further ahead of the sound than on the shared
   path: less than the target, two slices and an audio block.
2. **Whole messages from a pool of eight.** The Worker posts only messages of 512 frames, each in an `ArrayBuffer` of a
   pool of eight that the worklet's `audioStatus` gives back, and holds the frames short of a whole message for the next
   one.
3. **An empty pool holds the frames.** While no buffer is free, the Worker keeps every frame it is given, in order, and
   the fill it paces by counts them, so the loop runs to its gate as on any iteration and waits there. Each
   `audioStatus` that gives buffers back sends the frames held, oldest first. No frame of emulation is dropped or
   doubled.
4. **The wait is a timer that the next report ends.** An iteration runs slices of 2 ms of machine time while the fill is
   below the target and a slice and the slices have taken less than 4 ms, as on the shared path. Where it reaches that
   gate, the next iteration starts at the worklet's next `audioStatus` or after 4 ms, whichever comes first, since the
   Worker receives the report only from its message queue. Below the gate it yields.
5. **The clear drops what the Worker holds.** An `audioClock` that starts the audio clock or names another rate than the
   last one makes the Worker drop the frames it holds and has not posted. The frames the worklet's private ring holds
   are the worklet's to silence when its AudioContext starts, as the Worker silences the shared ring, and `consumed`
   counts them once it lets them go.
6. **The audio clock paces the transfer path** for a machine with a SID whose `init` carried an `audioPort`, while the
   AudioContext runs; without the port the timer paces, as it does a machine without a SID. An `audioPort` without a
   `postMessage` answers `init` with an `error` of code `message`. `audioClock` and `audioTarget` are served on both
   paths with the shapes of ADR-1044, and the setting is 80 ms here until the first `audioTarget`.
7. **The status words show the state.** `S_PACER` names the pacer, `S_AUDIO_FILL` is the estimate of decision 1 that the
   loop last saw, 0 while the timer paces, and `S_AUDIO_UNDERRUNS` copies the `underruns` of the last `audioStatus`. A
   message of the worklet that is not an `audioStatus` whose `consumed` and `underruns` are whole numbers below 2^32 and
   whose `buffers` is an array changes nothing, and a buffer the pool cannot take stays out of it; either makes the
   Worker post a `log` message of level `warn` that names why.

ADR-1044's decisions 5 and 6 give way in part: the audio clock paces the transfer path too, both commands are served
there, and on this path `S_AUDIO_UNDERRUNS` shows the worklet's count. Its decision 1 holds for the shared ring, and
decision 5 above clears on this path. The rest of ADR-1044 stands.

## Options considered

- **The worklet's `fill` at each report, and the frames sent since between reports.** Rejected: `fill` leaves out the
  messages in flight, so the estimate drops at each report and the Worker makes those frames again, running ahead of the
  sound.
- **Taking off the frames the worklet consumes at its rate since the last report.** Rejected: the estimate then rests on
  the Worker's clock between reports, where the audio clock is to be the only one, and errs low whenever the device
  stalls.
- **Dropping frames, or posting part of a message, while no buffer is free.** Rejected: a dropped frame is a frame of
  emulation lost (ADR-1005, decision 3), and a part message spends a buffer on fewer frames, so the pool empties sooner.
- **Stopping the loop as soon as a whole message waits for a buffer.** Rejected: the fill counts the frames held, so the
  gate stops the loop all the same, and a second condition adds a case with no behaviour of its own.
- **A pool that holds the whole target.** Rejected: the worklet gives a buffer back once it has copied its frames, not
  once it has played them, so eight buffers, 4,096 frames, hold the 512 frames of a report interval many times over, and
  ADR-1002 asks for small pools.
- **A message that asks the worklet to clear its ring.** Rejected: it adds a message type for what the worklet can do
  when its AudioContext starts.
- **Pacing by the frames sent less those consumed and those held, whole messages from a pool of eight that holds the
  frames while it is empty, and a timer that the next report ends (chosen).**

## Consequences

- Where the target fill is more than the pool's 4,096 frames, the first iterations after a start wait on an empty pool
  for a report or two before the fill reaches the target.
- The machine pauses while the worklet keeps its buffers, as it does while the worklet consumes nothing.
- The worklet ([#341](https://github.com/NCodeGroup/c64/issues/341)) owes the Worker an `audioStatus` every fourth
  render quantum, a `consumed` that counts every frame it lets go and the silence of its ring when its AudioContext
  starts.
- The pacing tests run on both paths, each with a simulated worklet.

## References

- [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md),
  [ADR-1005](1005-the-audio-clock-paces-the-machine.md) and
  [ADR-1045](1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md).
- [ADR-1044](1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md), which this record amends.
- [The design](../designs/emulator-design.md), sections 4.4, 4.6, 5 and 7, and [the SID's design](../designs/sid.md),
  section 4.
