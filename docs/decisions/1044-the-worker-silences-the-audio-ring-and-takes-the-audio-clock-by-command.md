# 1044. The Worker silences the audio ring and takes the audio clock by command

- **Status:** Accepted (amended by 1046 and 1049)
- **Date:** 2026-12-18
- **Deciders:** Marcin Polewski
- **Amends:** 1005

## Context

[ADR-1005](1005-the-audio-clock-paces-the-machine.md) says in its decision 4 that "When the context starts, the ring is
cleared and the audio clock takes over", and section 7 of [the design](../designs/emulator-design.md) gives the clear to
the Worker. The ring of the design's section 4.1 has one producer and one consumer: the Worker stores `A_WRITE`, the
AudioWorklet stores `A_READ`, and the fill is their difference. Each word has one writer, which is what makes the ring
safe without a lock. The Worker can therefore not empty the ring: emptying it stores `A_READ`, the worklet's word, or
takes `A_WRITE` back, which moves the place of the next frame under a worklet that may be reading.

The Worker can learn of the AudioContext in two places. The commands `audioClock` and `audioTarget` of the design's
section 5 carry its state, its rate and the latency setting, and the ring's header holds `A_SAMPLE_RATE`, `A_TARGET` and
`A_STATE`, which the main thread writes. A command is answered and arrives between two runs of the machine; a header
word changes at any moment and can be refused by nobody.

Only a SID fills the ring. A machine whose host gave it no SID, as on a host that blocks WebAssembly, produces no frame
([the SID's design](../designs/sid.md), section 4), so a loop that runs until the ring is full never stops there, and
ADR-1005's decision 1, "The Worker emulates while the audio ring is below its target fill and stops at it", has no end
for such a machine.

Two sentences of ADR-1005 therefore give way in part. In its decision 4, "the ring is cleared" holds as decision 1 below
reads it: the ring's frames are silenced and its fill stays. In the same sentence, "the audio clock takes over" holds
only for a machine with a SID, as decision 5 below says; the timer of that decision 4 paces every other machine. The
rest of ADR-1005 stands.

## Decision

1. **The Worker clears the ring by silencing it.** An `audioClock` with `running` true that starts the audio clock, or
   that names another rate than the last one, makes the Worker write 0 to every sample of the ring. `A_WRITE` and the
   fill stay as they are, and only the worklet moves `A_READ`. The frames the ring held play as silence.
2. **The Worker takes the audio clock from its commands alone.** It reads `A_READ` and `A_WAKE` and writes `A_WRITE` and
   the samples, and never reads `A_SAMPLE_RATE`, `A_TARGET` or `A_STATE`, which are the main thread's words for the
   worklet. `audioClock` carries `running`, a boolean, and `sampleRate`, a positive whole number of hertz, in both
   states. `audioTarget` carries `ms`, a number from 20 to 200. A field that is missing, of another kind or outside its
   range answers an `error` of code `message` and changes nothing: the Worker clamps no value.
3. **One function gives the target fill in frames.** The target of a setting is `ms × sampleRate / 1000` frames, rounded
   to a whole frame, and at most 12,288 frames, the ring's capacity of 16,384 less a headroom of 4,096. One function of
   `@ncode-c64/core/protocol` computes it: the Worker fills to it, and the page writes it to `A_TARGET`. Until the first
   `audioTarget` the setting is 50 ms.
4. **The SID follows the AudioContext's rate.** With `running` true and a rate other than the SID's, the Worker gives
   the SID that rate at the cycle boundary the machine is at and drops the frames the SID held at the old rate. A rate
   the engine refuses answers an `error` of code `message`, and the SID, the pacer and the ring stay as they are. The
   instance of the SID module that the Worker makes after a fault ([the SID's design](../designs/sid.md), section 8)
   attaches at the rate the SID last took, not at the rate of `init`.
5. **The audio clock paces only a machine with a SID,** on the shared path, while the AudioContext runs. The timer paces
   any other machine, and when the AudioContext stops, the timer counts from that moment and makes up nothing. `S_PACER`
   names the pacer in charge. `S_AUDIO_FILL` is the fill the audio clock's loop last saw, and 0 while the timer paces.
   `S_AUDIO_UNDERRUNS` and `S_AUDIO_RATIO_PPM` stay 0 until the worklet is built
   ([#341](https://github.com/NCodeGroup/c64/issues/341)).
6. **On the transfer path both commands answer `unsupported`** until its audio is built
   ([#353](https://github.com/NCodeGroup/c64/issues/353)).

## Options considered

- **The worklet empties the ring when it starts,** by storing `A_WRITE` to `A_READ`. Rejected as the clear: the first
  render quanta find an empty ring, so each start counts underruns that are no fault of the device, and the Worker
  cannot tell when the worklet has done it. The audible result is the same silence.
- **A header word of its own,** a count the Worker raises for the worklet to skip to. Rejected: it changes the ring's
  layout and gives the worklet a second protocol for the same result.
- **The Worker stores `A_READ`, or takes `A_WRITE` back.** Rejected: a word gets two writers, or frames move under the
  reader.
- **The Worker reads `A_STATE`, `A_SAMPLE_RATE` and `A_TARGET` in its loop.** Rejected: a change of rate needs a cycle
  boundary and an answer where the engine refuses it, and a header word gives neither.
- **Clamping a setting outside 20 to 200 ms.** Rejected: the page then shows one value while the Worker uses another.
- **A new instance of the SID module at the rate of `init`.** Rejected: after a fault the SID would produce at a rate
  the AudioContext does not run at until the next `audioClock`.
- **The audio clock for a machine without a SID.** Rejected: nothing fills the ring, so the loop never reaches its
  target.
- **Silencing the samples, and commands as the Worker's only source (chosen).**

## Consequences

- At a start, the frames the ring holds from before the stop play as silence before the machine's sound: at most the
  fill the loop leaves, about 57 ms at the default setting and 48,000 Hz (an estimate: the target of 50 ms, two slices
  and a block of about 128 frames). At the first start the ring is empty.
- The clear writes the ring's 131,072 bytes of samples once per start. The page lets the worklet read the ring only once
  the `audioClock` is answered, so no quantum reads samples while they are silenced.
- The page sends `audioClock` at each change of the AudioContext's state, with the rate in both states, and
  `audioTarget` at each change of the setting, and writes the header words for the worklet with the same numbers.
- A machine without a SID is silent and runs on the timer, also while the AudioContext runs.
- The pacing tests run on the shared path until the transfer path's audio is built.

## References

- [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md) and
  [ADR-1005](1005-the-audio-clock-paces-the-machine.md), which this record amends.
- [ADR-1045](1045-the-audio-loop-runs-slices-for-at-most-4-ms-and-yields-through-a-macrotask.md), the loop that fills
  the ring.
- [The design](../designs/emulator-design.md), sections 4.1, 5 and 7, and [the SID's design](../designs/sid.md),
  sections 4 and 8.
- The stories that build it: [#358](https://github.com/NCodeGroup/c64/issues/358),
  [#359](https://github.com/NCodeGroup/c64/issues/359) and [#360](https://github.com/NCodeGroup/c64/issues/360).
