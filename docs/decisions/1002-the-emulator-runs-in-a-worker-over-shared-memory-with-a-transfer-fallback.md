# 1002. The emulator runs in a Worker over shared memory, with a transfer fallback

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Marcin Polewski

## Context

The machine must produce sound without a crackle while React renders, the garbage collector runs and the user scrolls.
On the main thread it competes with all of them. A `SharedArrayBuffer` lets threads exchange audio and video without a
message per block, but a page has one only when it is cross-origin isolated, which needs two response headers
([ADR-1004](1004-the-site-is-github-pages-behind-cloudflare-which-adds-the-isolation-headers.md)). An embed is
isolated only when the page around it is, and the site itself is not when its header rule is missing.

## Decision

1. **Three threads.** The emulator, with the SID module, runs in one dedicated Worker. The main thread runs React, the
   input collector and the WebGL2 presenter. The AudioWorklet reads audio and resamples it.
2. **Shared path, when `crossOriginIsolated` is true:** three `SharedArrayBuffer`s, `ctl` (input and status), `audio`
   (a single-producer, single-consumer ring) and `video` (a triple buffer), at the offsets in
   [the design](../designs/emulator-design.md), section 4.
3. **Transfer path, when it is false:** the Worker posts audio blocks to the AudioWorklet over a `MessagePort` and
   frames to the main thread, both as transferred buffers from small pools; input and status travel as messages.
4. **One machine, one pacer, one protocol.** Only the transport differs between the paths. Every protocol and pacing
   test runs on both, and the performance panel shows which is running.
5. **Commands are messages on both paths,** with the types of the design's section 5. The Worker's loop waits at most
   4 ms at a time and yields to its message queue between waits.
6. **Chip state is private to the Worker,** in plain `ArrayBuffer`s
   ([ADR-1007](1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md)); the main thread sees
   the status block and asks for a snapshot by message.

## Options considered

- **The main thread, paced by a timer,** which the brief's "Lessons from existing emulators" reports of ty64.
  Rejected: every long task of the page becomes a gap in the sound.
- **Shared memory only, with a service worker that injects the headers.** Rejected: it reloads every first visit,
  cannot make an embed isolated, and would share a scope with the offline service worker E8 plans.
- **Messages only.** Rejected: on the site's own pages it pays an allocation and a queue hop per audio block and per
  frame for nothing.
- **Both paths, the shared one where the page is isolated (chosen).**

## Consequences

- The fallback is a first-class path with its own tests, not a degraded mode: an embed on an ordinary page uses it.
- The transfer path has more jitter, so its default audio target is 80 ms against 50 ms.
- A command takes up to about 4 ms to reach the machine; input does not, on the shared path, since the Worker reads it
  from memory.
- The Worker shell is part of `packages/core`, so the headless runner and the page drive the same `Machine`.

## References

- [The original brief](../designs/emulator-prompt.md), decision 3.
- [The design](../designs/emulator-design.md), sections 4 and 5.
