# 1045. The audio loop runs slices for at most 4 ms and yields through a macrotask

- **Status:** Accepted (amended by 1048)
- **Date:** 2026-12-18
- **Deciders:** Marcin Polewski

## Context

[ADR-1005](1005-the-audio-clock-paces-the-machine.md) makes the AudioWorklet's consumption the machine's clock, and
decision 5 of [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md) says that
the Worker's loop waits at most 4 ms at a time and yields to its message queue between waits. Section 5 of [the
design](../designs/emulator-design.md) gives the loop's iteration on the shared path: slices of machine time while the
ring's fill is below its target plus a slice, then `Atomics.wait` on `A_WAKE`, then a macrotask yield. Three things are
open in it: which macrotask, what an iteration does while the ring is far below its target, as after a stall or on a
slow device, and how far ahead of the sound the machine can be.

A command reaches the Worker as a message, which is a macrotask, so only a yield that ends the current task lets one in.
Measured on 2026-12-18 on x86_64 Linux 6.18 with Node.js 26.15.0, driving the Chromium headless shell 158.0.8127.88
through the `playwright-core` that `package.json` pins:

- In a Worker of that Chromium, of twelve nested `setTimeout` calls of 0 ms, the first six fire 0 to 1.7 ms apart and
  the seventh to the twelfth 4.1 to 4.5 ms apart, in two runs.
- In the same Worker, a loop of 100 iterations that each post one message to the Worker's own `MessageChannel` and then
  wait 4 ms in `Atomics.wait` receives each message 0.04 ms after its post on average, and 0.3 ms at most, in two runs;
  a message the page posts 50 ms after the loop starts arrives in iteration 12 or 13.
- In a worker thread of that Node.js, a `MessageChannel` port with a message listener keeps the thread from exiting: 1 s
  after the thread closes its parent port it still runs, where a thread that unrefs or closes the port exits within 5
  ms.

## Decision

1. **One iteration of the audio loop** reads `A_WAKE`, then runs slices of 2 ms of machine time, each after a latch of
   the input, while the fill is below the target plus a slice and the iteration's slices have taken less than 4 ms of
   real time. It publishes what completed. Where the fill has reached the target plus a slice, it waits with
   `Atomics.wait(hdr, A_WAKE, seen, 4)`, at most 4 ms, with `seen` the value read before the slices, so a render quantum
   during the slices ends the wait at once. An iteration that ends below the target plus a slice does not wait. A yield
   ends every iteration.
2. **The yield is a macrotask:** `setImmediate` where the scope has it, as in Node.js, and elsewhere a message the
   Worker posts to itself over a `MessageChannel`.
3. **The wait and the yield are members of the `Timers` the Worker's shell runs on**
   (`packages/core/src/worker/pacer.ts`), beside its clock and its timeouts, so a test replaces them with fakes and a
   test that runs the shell on its own thread never blocks.
4. **The loop makes up nothing.** After a stall the ring has underrun, and the loop fills it to the target again from
   where the machine is, as decision 2 of ADR-1005 says.
5. **The machine is ahead of the sound that plays by less than the target, two slices and an audio block:** the slice of
   the gate, the slice that runs from just below the gate, and the block the SID holds until it is whole. That is the
   bound the pacing tests hold the loop to.

## Options considered

- **A `setTimeout` of 0 ms as the yield.** Rejected: a browser holds a nested one back by 4 ms, as measured above, so
  every iteration would cost 4 ms more.
- **A `MessageChannel` message in every scope.** Rejected: in Node.js, where the tests run the Worker's code in a worker
  thread, the listening port keeps the thread alive, as measured above, and `setImmediate` yields there with no port.
- **A microtask as the yield,** such as an awaited promise. Rejected: a message is a macrotask, so no command would
  arrive between iterations.
- **Slices until the gate, with no limit of real time.** Rejected: after an underrun at the default setting the ring is
  52 ms of machine time below its gate, and a device that runs the machine no faster than real time would take no
  command for that long.
- **Catching up the stalled time.** Rejected: decision 2 of ADR-1005.
- **A bound of one slice,** which needs a gate at the target itself and frames from a block that is not whole. Rejected:
  the gate of the target plus a slice keeps the fill from resting below the target, and the block is the unit the SID
  gives its frames in ([the SID's design](../designs/sid.md), section 4).
- **A budget of 4 ms, a wait only at the gate, and `setImmediate` or a `MessageChannel` message as the yield (chosen).**

## Consequences

- A command waits for one iteration at most: the 4 ms of the slices, the slice they end in and the 4 ms of the wait, and
  about the 4 ms of the wait alone while the ring rests at its target.
- A device too slow to fill the ring never waits and yields after every 4 ms of slices, so it still takes its commands.
- At a wait the fill is at least the target plus a slice, so it rests above the target the worklet's drift control
  steers to, whose constants [#341](https://github.com/NCodeGroup/c64/issues/341) tunes by measurement.
- An AudioContext that runs while its worklet consumes nothing stops the machine at a full ring.

## References

- [ADR-1002](1002-the-emulator-runs-in-a-worker-over-shared-memory-with-a-transfer-fallback.md),
  [ADR-1005](1005-the-audio-clock-paces-the-machine.md) and
  [ADR-1044](1044-the-worker-silences-the-audio-ring-and-takes-the-audio-clock-by-command.md).
- [The design](../designs/emulator-design.md), sections 5 and 7.
- The stories that build it: [#358](https://github.com/NCodeGroup/c64/issues/358) and
  [#360](https://github.com/NCodeGroup/c64/issues/360).
